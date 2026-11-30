<?php
/**
 * po_docx_builder.php
 *
 * Fills templates/po_template.docx (the Purchase Order layout) with a saved
 * purchase order. Same approach as quotation_docx_builder.php — PhpWord's
 * TemplateProcessor, so the letterhead, borders, logo and signature of the
 * template are kept exactly as designed.
 *
 * Template placeholders:
 *   ${po_number} ${po_date} ${qt_ref_no} ${qt_ref_date} ${vendor}
 *   ${item_sr} ${item_desc} ${item_qty} ${item_unit} ${item_rate} ${item_amount}   (one row, cloned per item)
 *   ${total_basic} ${gst_amount} ${total_with_gst} ${payment_terms} ${delivery}
 */

require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/po_common.php';

use PhpOffice\PhpWord\TemplateProcessor;

class PoNotFoundException extends \RuntimeException {}

/** Template rows that exist in the sheet for items (blank rows are padded up to this). */
const PO_MIN_ITEM_ROWS = 6;

/*
 * Keeping the PO on ONE page when there are many items.
 * The item rows have a designed look (min. row height + a small gap after each description).
 * When the items would not fit on the page like that, both are reduced — gradually, as little
 * as needed — instead of letting the bill spill onto a second page.
 * The numbers below were measured on templates/po_template.docx (A4); if you redesign the
 * template's top/bottom parts, re-measure PO_ITEM_BUDGET_PT.
 */
const PO_ITEM_BUDGET_PT = 259.0;        // height available to all item rows (page − fixed parts − safety margin)
const PO_LINE_PT = 13.4;                // one line of 11 pt Calibri
const PO_ROW_MIN_PT = 40.0;             // template: minimum item-row height
const PO_ROW_GAP_PT = 3.0;              // template: space after each description
const PO_GAP_TWIPS_IN_TEMPLATE = 60;    // the same gap as stored in the template (w:after="60")
const PO_DESC_CHARS_PER_LINE = 44;      // cautious estimate of characters per line in the Description column

/** Escapes text for the template and turns line breaks into Word line breaks (spaces after a break are kept). */
function po_xml_text(string $text): string
{
    $text = htmlspecialchars(str_replace(["\r\n", "\r"], "\n", $text), ENT_QUOTES | ENT_XML1, 'UTF-8');
    return str_replace("\n", '</w:t><w:br/><w:t xml:space="preserve">', $text);
}

/** Estimated number of printed lines for an item description (explicit line breaks + wrapping). */
function po_estimate_lines(string $text): int
{
    $lines = 0;
    foreach (preg_split('/\R/', $text) as $line) {
        $lines += max(1, (int) ceil(mb_strlen($line, 'UTF-8') / PO_DESC_CHARS_PER_LINE));
    }
    return max(1, $lines);
}

/**
 * Chooses how much to tighten the item rows so everything stays on one page.
 *
 * @return array|null  null when the template's own spacing already fits, otherwise
 *                     [minimum row height, gap after description] in twips (1/20 pt)
 */
function po_fit_item_rows(array $items, int $rowCount): ?array
{
    $lines = [];
    foreach ($items as $it) {
        $lines[] = po_estimate_lines((string) $it['description']);
    }
    $blankRows = max(0, $rowCount - count($lines));

    // Try the designed spacing first (step 20 = 100 %), then shrink it in 5 % steps down to none.
    for ($step = 20; $step >= 0; $step--) {
        $scale = $step / 20;
        $min = PO_ROW_MIN_PT * $scale;
        $gap = PO_ROW_GAP_PT * $scale;
        $total = $blankRows * $min;
        foreach ($lines as $n) {
            $total += max($n * PO_LINE_PT + $gap, $min);
        }
        if ($total <= PO_ITEM_BUDGET_PT || $step === 0) {
            return $step === 20 ? null : [(int) round($min * 20), (int) round($gap * 20)];
        }
    }
    return null;
}

/**
 * Rewrites the item rows of the finished .docx: minimum row height and the gap after each
 * description. Only the part of the table between the column headings and "TOTAL BASIC" is touched.
 */
function po_apply_item_spacing(string $docxPath, int $minRowTwips, int $gapTwips): void
{
    $zip = new \ZipArchive();
    if ($zip->open($docxPath) !== true) return;
    $xml = $zip->getFromName('word/document.xml');
    $headPos = $xml === false ? false : strpos($xml, 'Description of Good');
    $totalPos = $xml === false ? false : strpos($xml, 'TOTAL BASIC');
    if ($headPos === false || $totalPos === false || $totalPos < $headPos) { $zip->close(); return; }

    $from = strpos($xml, '</w:tr>', $headPos);                       // end of the headings row
    $before = substr($xml, 0, $totalPos);
    $to = max((int) strrpos($before, '<w:tr>'), (int) strrpos($before, '<w:tr '));   // start of the TOTAL BASIC row
    if ($from === false || $to <= $from) { $zip->close(); return; }

    $segment = substr($xml, $from, $to - $from);
    $segment = preg_replace('/(<w:trHeight\b[^>]*w:val=")\d+(")/', '${1}' . $minRowTwips . '$2', $segment);
    $segment = str_replace('w:after="' . PO_GAP_TWIPS_IN_TEMPLATE . '"', 'w:after="' . $gapTwips . '"', $segment);

    $zip->addFromString('word/document.xml', substr($xml, 0, $from) . $segment . substr($xml, $to));
    $zip->close();
}

function po_money_text(float $value): string
{
    return 'Rs. ' . po_indian_number($value);
}

function po_date_text(?string $ymd): string
{
    if (!$ymd) return '';
    $ts = strtotime($ymd);
    return $ts ? date('d/m/Y', $ts) : '';
}

/**
 * Builds the filled .docx for purchase order $id and returns the temp file path.
 *
 * @throws PoNotFoundException when no such purchase order exists
 */
function buildPoDocx(int $id, \mysqli $conn, string $templatePath): string
{
    $stmt = $conn->prepare("SELECT * FROM purchase_orders WHERE id = ?");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    $po = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$po) throw new PoNotFoundException("Purchase order not found");
    if (!file_exists($templatePath)) throw new \RuntimeException("Template missing: " . $templatePath);

    $stmt = $conn->prepare("SELECT description, qty, unit, rate, amount FROM purchase_order_items WHERE po_id = ? ORDER BY sr_no ASC, id ASC");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    $res = $stmt->get_result();
    $items = [];
    while ($r = $res->fetch_assoc()) $items[] = $r;
    $stmt->close();

    $processor = new TemplateProcessor($templatePath);

    // One template row per item; short lists are padded with empty rows so the table keeps the sheet's 6 rows.
    $rowCount = max(PO_MIN_ITEM_ROWS, count($items));
    $processor->cloneRow('item_sr', $rowCount);
    for ($i = 1; $i <= $rowCount; $i++) {
        $it = $items[$i - 1] ?? null;
        $processor->setValue("item_sr#$i", $it ? (string) $i : '');
        $processor->setValue("item_desc#$i", $it ? po_xml_text((string) $it['description']) : '');
        $processor->setValue("item_qty#$i", $it ? po_qty_text((float) $it['qty']) : '');
        $processor->setValue("item_unit#$i", $it ? po_xml_text((string) $it['unit']) : '');
        $processor->setValue("item_rate#$i", $it ? po_money_text((float) $it['rate']) : '');
        $processor->setValue("item_amount#$i", $it ? po_money_text((float) $it['amount']) : '');
    }

    // M/s. block: first line sits after "M/s. "; the following lines are indented under the name, like the sheet.
    $vendorLines = preg_split('/\R/', trim((string) $po['vendor_text']));
    $vendorText = array_shift($vendorLines) ?? '';
    foreach ($vendorLines as $line) {
        $vendorText .= "\n         " . trim($line);
    }

    $values = [
        'po_number' => po_xml_text((string) $po['po_number']),
        'po_date' => po_date_text($po['po_date']),
        'qt_ref_no' => po_xml_text((string) $po['qt_ref_no']),
        'qt_ref_date' => po_date_text($po['qt_ref_date']),
        'vendor' => po_xml_text($vendorText),
        'total_basic' => po_money_text((float) $po['total_basic']),
        'gst_amount' => po_money_text((float) $po['gst_amount']),
        'total_with_gst' => po_money_text((float) $po['total_with_gst']),
        'payment_terms' => po_xml_text((string) $po['payment_terms']),
        'delivery' => po_xml_text((string) $po['delivery']),
    ];
    foreach ($values as $key => $value) {
        $processor->setValue($key, $value, -1);
    }

    $safe = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) $po['po_number']);
    $tmpFile = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'po_' . $safe . '_' . uniqid() . '.docx';
    $processor->saveAs($tmpFile);

    // Many items? Tighten the spacing between them so the bill still fits on one page.
    try {
        $fit = po_fit_item_rows($items, $rowCount);
        if ($fit !== null) po_apply_item_spacing($tmpFile, $fit[0], $fit[1]);
    } catch (\Throwable $e) {
        // never block the download over spacing — the document is still complete
    }
    // Shared look of Quotation / PI / PO (fonts, colours, see-through tables, logo watermark) — see docx_theme.php
    try {
        require_once __DIR__ . '/docx_theme.php';
        erp_docx_apply_theme($tmpFile, 'po');
    } catch (\Throwable $e) {
        // never block the download over styling
    }

    return $tmpFile;
} 