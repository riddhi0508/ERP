<?php
/**
 * quotation_docx_builder.php
 *
 * Shared logic for filling templates/quotation_template.docx with a saved
 * quotation's data. Extracted out of generate_quotation_docx.php so
 * generate_quotation_pdf.php can reuse the exact same filled document
 * instead of re-implementing (and risking drifting out of sync with) the
 * same field-mapping logic.
 *
 * Requires: composer require "phpoffice/phpword:^1.2"
 */

require_once __DIR__ . '/vendor/autoload.php';

use PhpOffice\PhpWord\TemplateProcessor;

class QuotationNotFoundException extends \RuntimeException {}

// ---------------------------------------------------------------------
// Capacity-based defaults — ported 1:1 from
// anfdCalculations.ts / componentDefaults.ts so the Word/PDF doc matches
// the PDF preview exactly for every capacity.
// ---------------------------------------------------------------------
function anfd_baseDiameter(?string $capacity): int
{
    switch (trim((string)$capacity)) {
        case '1 KL': return 1250;
        case '1.5 KL': return 1500;
        case '2 KL': return 1600;
        case '3 KL': return 2000;
        case '5 KL': return 2500;
        case '6 KL': return 2700;
        case '7 KL': return 3000;
        case '10 KL': return 3500;
        default: return 1250;
    }
}

function anfd_defaultManholeId(?string $capacity): string
{
    switch (trim((string)$capacity)) {
        case '1 KL':
        case '1.5 KL':
        case '2 KL': return '400';
        case '3 KL': return '450';
        case '5 KL':
        case '6 KL':
        case '7 KL':
        case '10 KL': return '500';
        default: return '400';
    }
}

function anfd_defaultMotorHp(?string $capacity): string
{
    switch (trim((string)$capacity)) {
        case '1 KL': return '5';
        case '1.5 KL': return '7.5';
        case '2 KL':
        case '3 KL': return '10';
        case '3.5 KL':
        case '5 KL': return '15';
        case '6 KL':
        case '7 KL': return '20';
        case '10 KL': return '25';
        default: return '5';
    }
}

function anfd_defaultGearboxModel(?string $capacity): string
{
    switch (trim((string)$capacity)) {
        case '1 KL':
        case '1.5 KL': return 'VF49';
        case '2 KL':
        case '2.5 KL':
        case '3 KL':
        case '3.5 KL': return 'VF86';
        case '4 KL':
        case '5 KL':
        case '6 KL':
        case '7 KL': return 'W63';
        case '8 KL':
        case '10 KL': return 'W75';
        default: return 'VF49';
    }
}

// motor_name in the DB is a full descriptive string, e.g. "10 HP X 1440 RPM".
// Pull just the leading HP number out of it; fall back to the capacity default.
function anfd_extractMotorHp(?string $motorName, ?string $capacity): string
{
    if ($motorName && preg_match('/([\d.]+)\s*HP/i', $motorName, $m)) {
        return $m[1];
    }
    return anfd_defaultMotorHp($capacity);
}

/**
 * Formats a number with Indian digit grouping (last 3 digits, then pairs):
 * 1234567 -> "12,34,567", 123456.5 (2 decimals) -> "1,23,456.50".
 * PHP's number_format() can only group in thousands, so it is done by hand.
 */
function indian_number_format(float $num, int $decimals = 0): string
{
    $negative = $num < 0;
    $formatted = number_format(abs($num), $decimals, '.', '');
    $parts = explode('.', $formatted, 2);
    $int = $parts[0];
    if (strlen($int) > 3) {
        $last3 = substr($int, -3);
        $rest = substr($int, 0, -3);
        $int = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest) . ',' . $last3;
    }
    return ($negative ? '-' : '') . $int . (isset($parts[1]) ? '.' . $parts[1] : '');
}

function anfd_thicknessOrDash(array $map, string $key): string
{
    $val = $map[$key] ?? null;
    if ($val === null || (float) $val <= 0) {
        return '— (see BOM)';
    }
    $num = (float) $val;
    return (floor($num) == $num) ? (string) (int) $num : rtrim(rtrim(number_format($num, 3, '.', ''), '0'), '.');
}

/**
 * Fills quotation_template.docx for the given quotation id and saves the
 * result to a fresh temp file. Returns the temp file path.
 *
 * @throws QuotationNotFoundException if no quotation_anfd row matches $id
 * @throws \Throwable on any other failure (missing template, DB error, etc.)
 */
function buildQuotationDocx(int $id, \mysqli $conn, string $templatePath): string
{
    require_once __DIR__ . '/erp_v2_common.php';
    quotation_ensure_po_date($conn);   // so SELECT * below includes po_date
    $stmt = $conn->prepare("SELECT * FROM quotation_anfd WHERE id = ?");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();

    if (!$row) {
        throw new QuotationNotFoundException("Quotation not found");
    }

    // The document now follows the Preview page layout (see quotation_layout.php); the old fill-in template is no longer used.
    $thicknessByDescription = [];
    $itemStmt = $conn->prepare("SELECT description, thickness FROM quotation_anfd_items WHERE quotation_id = ?");
    $itemStmt->bind_param("i", $id);
    $itemStmt->execute();
    $itemResult = $itemStmt->get_result();
    while ($item = $itemResult->fetch_assoc()) {
        $thicknessByDescription[strtoupper(trim((string) $item['description']))] = $item['thickness'];
    }

    require_once __DIR__ . '/quotation_layout.php';
    require_once __DIR__ . '/docx_theme.php';

    // Preferred route: fill the Word template (templates/quotation_template.docx) — whatever design is in that file is what gets printed.
    if (is_file($templatePath)) {
        try {
            return quotation_fill_template($row, $thicknessByDescription, $templatePath);
        } catch (\Throwable $e) {
            error_log('Quotation template could not be filled, using the built-in layout: ' . $e->getMessage());
        }
    }
    // Safety net: the built-in layout (same design) if the template is missing or broken.
    return quotation_build_layout_docx($row, $thicknessByDescription);
}
