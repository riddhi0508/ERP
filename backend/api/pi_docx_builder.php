<?php
/**
 * pi_docx_builder.php
 *
 * Fills templates/pi_template.docx (the Proforma Invoice layout) with a saved PI —
 * PhpWord's TemplateProcessor, like the quotation and PO builders.
 *
 * Template placeholders:
 *   ${po_number} ${po_date} ${pi_number} ${pi_date} ${vendor} ${gst_no}
 *   ${item_sr} ${item_desc} ${item_qty} ${item_unit} ${item_rate} ${item_amount}     (one row, cloned per item)
 *   ${total_basic} ${tax_label_1} ${tax_value_1} ${tax_label_2} ${tax_value_2} ${total_with_gst}
 *   ${sum_label_1..4} ${sum_value_1..4}      Less: Advance / Balance Due / Less: PBG @ x % / Net Payable
 *   ${payment_terms} ${delivery_terms}
 */

require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/pi_common.php';

use PhpOffice\PhpWord\TemplateProcessor;

class PiNotFoundException extends \RuntimeException {}

/** Item rows the sheet shows (blank rows are padded up to this). */
const PI_MIN_ITEM_ROWS = 7;

/*
 * Keeping the PI on ONE page. When the items would not fit with the template's minimum row height,
 * that height is reduced as little as needed. Measured on templates/pi_template.docx (A4);
 * re-measure PI_ITEM_BUDGET_PT if you change the fixed parts of the template.
 */
const PI_ITEM_BUDGET_PT = 235.0;        // height available to all item rows (page − fixed parts − safety margin)
const PI_LINE_PT = 13.4;                // one line of 11 pt Calibri
const PI_ROW_MIN_PT = 28.0;             // template: minimum item-row height
const PI_DESC_CHARS_PER_LINE = 44;      // cautious estimate of characters per line in the Description column

function pi_estimate_lines(string $text): int
{
    $lines = 0;
    foreach (preg_split('/\R/', $text) as $line) {
        $lines += max(1, (int) ceil(mb_strlen($line, 'UTF-8') / PI_DESC_CHARS_PER_LINE));
    }
    return max(1, $lines);
}

/** @return int|null null when the template's own row height fits; otherwise the reduced minimum row height in twips */
function pi_fit_row_height(array $items, int $rowCount): ?int
{
    $lines = [];
    foreach ($items as $it) $lines[] = pi_estimate_lines((string) $it['description']);
    $blankRows = max(0, $rowCount - count($lines));
    for ($step = 20; $step >= 0; $step--) {
        $min = PI_ROW_MIN_PT * $step / 20;
        $total = $blankRows * $min;
        foreach ($lines as $n) $total += max($n * PI_LINE_PT, $min);
        if ($total <= PI_ITEM_BUDGET_PT || $step === 0) return $step === 20 ? null : (int) round($min * 20);
    }
    return null;
}

/** Rewrites the minimum height of the item rows (between the column headings and "TOTAL BASIC") in the finished .docx. */
function pi_apply_row_height(string $docxPath, int $minRowTwips): void
{
    $zip = new \ZipArchive();
    if ($zip->open($docxPath) !== true) return;
    $xml = $zip->getFromName('word/document.xml');
    $headPos = $xml === false ? false : strpos($xml, 'Description of Good');
    $totalPos = $xml === false ? false : strpos($xml, 'TOTAL BASIC');
    if ($headPos === false || $totalPos === false || $totalPos < $headPos) { $zip->close(); return; }
    $from = strpos($xml, '</w:tr>', $headPos);
    $before = substr($xml, 0, $totalPos);
    $to = max((int) strrpos($before, '<w:tr>'), (int) strrpos($before, '<w:tr '));
    if ($from === false || $to <= $from) { $zip->close(); return; }
    $segment = preg_replace('/(<w:trHeight\b[^>]*w:val=")\d+(")/', '${1}' . $minRowTwips . '$2', substr($xml, $from, $to - $from));
    $zip->addFromString('word/document.xml', substr($xml, 0, $from) . $segment . substr($xml, $to));
    $zip->close();
}

function pi_percent_text(float $p): string
{
    return rtrim(rtrim(number_format($p, 1, '.', ''), '0'), '.');
}

/**
 * Builds the filled .docx for proforma invoice $id and returns the temp file path.
 * @throws PiNotFoundException
 */
function buildPiDocx(int $id, \mysqli $conn, string $templatePath): string
{
    $stmt = $conn->prepare("SELECT * FROM proforma_invoices WHERE id = ?");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    $pi = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$pi) throw new PiNotFoundException("Proforma invoice not found");
    if (!file_exists($templatePath)) throw new \RuntimeException("Template missing: " . $templatePath);

    $stmt = $conn->prepare("SELECT description, qty, unit, rate, amount FROM proforma_invoice_items WHERE pi_id = ? ORDER BY sr_no ASC, id ASC");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    $res = $stmt->get_result();
    $items = [];
    while ($r = $res->fetch_assoc()) $items[] = $r;
    $stmt->close();

    $processor = new TemplateProcessor($templatePath);

    $rowCount = max(PI_MIN_ITEM_ROWS, count($items));
    $processor->cloneRow('item_sr', $rowCount);
    for ($i = 1; $i <= $rowCount; $i++) {
        $it = $items[$i - 1] ?? null;
        $processor->setValue("item_sr#$i", $it ? (string) $i : '');
        $processor->setValue("item_desc#$i", $it ? doc_xml_text((string) $it['description']) : '');
        $processor->setValue("item_qty#$i", $it ? doc_qty_text((float) $it['qty']) : '');
        $processor->setValue("item_unit#$i", $it ? doc_xml_text((string) $it['unit']) : '');
        $processor->setValue("item_rate#$i", $it ? doc_money_text((float) $it['rate']) : '');
        $processor->setValue("item_amount#$i", $it ? doc_money_text((float) $it['amount']) : '');
    }

    // M/s. block: company name, then its address lines indented under the name (like the sheet)
    $vendor = trim((string) $pi['company_name']);
    foreach (preg_split('/\R/', trim((string) $pi['company_address'])) as $line) {
        if (trim($line) !== '') $vendor .= "\n         " . trim($line);
    }

    // Tax rows: outside Gujarat one IGST row; inside Gujarat CGST + SGST
    if ($pi['gst_mode'] === 'IGST') {
        $tax = [['IGST VAT @ ' . PI_GST_PERCENT . ' % ', (float) $pi['igst_amount']], ['', null]];
    } else {
        $half = PI_GST_PERCENT / 2;
        $tax = [['CGST VAT @ ' . $half . ' % ', (float) $pi['cgst_amount']], ['SGST VAT @ ' . $half . ' % ', (float) $pi['sgst_amount']]];
    }

    // Four fixed slots under TOTAL WITH GST; a slot that does not apply stays empty
    $advance = (float) $pi['advance'];
    $pbgPct = (float) $pi['pbg_percent'];
    $hasDeductions = $advance > 0 || $pbgPct > 0;
    $slots = [
        $advance > 0 ? ['Less: Advance', $advance] : ['', null],
        $advance > 0 ? ['Balance Due', (float) $pi['balance_due']] : ['', null],
        $pbgPct > 0 ? ['Less: PBG @ ' . pi_percent_text($pbgPct) . ' %', (float) $pi['pbg_amount']] : ['', null],
        $hasDeductions ? ['Net Payable', (float) $pi['net_payable']] : ['', null],
    ];

    $values = [
        'po_number' => doc_xml_text((string) $pi['po_number']),
        'po_date' => doc_date_dmy($pi['po_date']),
        'pi_number' => doc_xml_text((string) $pi['pi_number']),
        'pi_date' => doc_date_dmy($pi['pi_date']),
        'vendor' => doc_xml_text($vendor),
        'gst_no' => doc_xml_text((string) $pi['gst_number']),
        'total_basic' => doc_money_text((float) $pi['material_value']),
        'tax_label_1' => doc_xml_text($tax[0][0]), 'tax_value_1' => $tax[0][1] === null ? '' : doc_money_text($tax[0][1]),
        'tax_label_2' => doc_xml_text($tax[1][0]), 'tax_value_2' => $tax[1][1] === null ? '' : doc_money_text($tax[1][1]),
        'total_with_gst' => doc_money_text((float) $pi['invoice_value']),
        'payment_terms' => doc_xml_text((string) $pi['payment_terms']),
        'delivery_terms' => doc_xml_text((string) $pi['delivery_terms']),
    ];
    foreach ($slots as $n => $slot) {
        $values['sum_label_' . ($n + 1)] = doc_xml_text($slot[0]);
        $values['sum_value_' . ($n + 1)] = $slot[1] === null ? '' : doc_money_text($slot[1]);
    }
    foreach ($values as $key => $value) {
        $processor->setValue($key, $value, -1);
    }

    $safe = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) $pi['pi_number']);
    $tmpFile = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'pi_' . $safe . '_' . uniqid() . '.docx';
    $processor->saveAs($tmpFile);

    // Many items? Shrink the minimum row height so the invoice still fits on one page.
    try {
        $fit = pi_fit_row_height($items, $rowCount);
        if ($fit !== null) pi_apply_row_height($tmpFile, $fit);
    } catch (\Throwable $e) {
        // never block the download over spacing
    }
    // Shared look of Quotation / PI / PO (fonts, colours, see-through tables, logo watermark) — see docx_theme.php
    try {
        require_once __DIR__ . '/docx_theme.php';
        erp_docx_apply_theme($tmpFile, 'pi');
    } catch (\Throwable $e) {
        // never block the download over styling
    }

    return $tmpFile;
}
