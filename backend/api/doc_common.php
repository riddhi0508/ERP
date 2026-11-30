<?php
/**
 * doc_common.php — helpers shared by the document modules (Proforma Invoice, ledger, company API).
 * Nothing in here knows about quotations or purchase orders, so each module stays independent:
 *
 * Quotation, Purchase Order and Proforma Invoice are three separate apps. They all read and write the SAME
 * database (config/database.php) and share only the `company_list` table (customers) and these generic helpers.
 */

date_default_timezone_set('Asia/Kolkata'); // the financial year must roll over on Indian time, not the server's UTC clock

/** CORS + JSON headers, OPTIONS handling and JSON error handlers. Call first in every JSON endpoint. */
function doc_boot(string $methods = 'GET, POST, OPTIONS'): void
{
    header("Access-Control-Allow-Origin: *");
    header("Access-Control-Allow-Methods: $methods");
    header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(200);
        exit();
    }
    header("Content-Type: application/json");
    ini_set('display_errors', '0');
    error_reporting(E_ALL);
    set_exception_handler(function (\Throwable $e) {
        while (ob_get_level() > 0) { ob_end_clean(); }
        doc_json(["success" => false, "message" => "Server error: " . $e->getMessage()], 500);
    });
    set_error_handler(function ($severity, $message, $file, $line) {
        throw new \ErrorException($message, 0, $severity, $file, $line);
    });
}

function doc_json(array $payload, int $httpCode = 200): void
{
    http_response_code($httpCode);
    echo json_encode($payload);
    exit;
}

/** Makes every mysqli failure throw (needed for transactions / duplicate-key retry). Call after including database.php. */
function doc_strict_mysqli(): void
{
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
}

/** "YYYY-MM-DD" validated, or null. */
function doc_clean_date($value): ?string
{
    $value = trim((string) $value);
    if ($value === '') return null;
    $d = \DateTime::createFromFormat('Y-m-d', substr($value, 0, 10));
    return ($d && $d->format('Y-m-d') === substr($value, 0, 10)) ? $d->format('Y-m-d') : null;
}

// ---- Financial year (1 April – 31 March) -------------------------------------------------------

/** Start year of the financial year containing $timestamp (31 Mar 2027 -> 2026, 1 Apr 2027 -> 2027). */
function doc_fy_start_year(?int $timestamp = null): int
{
    $timestamp = $timestamp ?? time();
    $year = (int) date('Y', $timestamp);
    return ((int) date('n', $timestamp)) >= 4 ? $year : $year - 1;
}

/** 2026 -> "2026-27" */
function doc_fy_label(int $startYear): string
{
    return $startYear . '-' . substr((string) ($startYear + 1), -2);
}

/** "2026-27" -> 2026, or null when malformed. */
function doc_fy_parse(string $label): ?int
{
    if (!preg_match('/^(\d{4})-(\d{2})$/', trim($label), $m)) return null;
    $start = (int) $m[1];
    return ((int) $m[2]) === (($start + 1) % 100) ? $start : null;
}

/** Financial-year label of a "YYYY-MM-DD" date. */
function doc_fy_of_date(string $ymd): string
{
    return doc_fy_label(doc_fy_start_year(strtotime($ymd)));
}

// ---- Formatting ------------------------------------------------------------------------------------

/** 1234567 -> "12,34,567" (Indian grouping); decimals only when the value has paise. */
function doc_indian_number(float $num): string
{
    $negative = $num < 0;
    $num = round(abs($num), 2);
    $hasPaise = abs($num - round($num)) > 0.000001;
    $formatted = number_format($num, $hasPaise ? 2 : 0, '.', '');
    $parts = explode('.', $formatted, 2);
    $int = $parts[0];
    if (strlen($int) > 3) {
        $int = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', substr($int, 0, -3)) . ',' . substr($int, -3);
    }
    return ($negative ? '-' : '') . $int . (isset($parts[1]) ? '.' . $parts[1] : '');
}

function doc_money_text(float $value): string
{
    return 'Rs. ' . doc_indian_number($value);
}

/** Quantity as typed: 2 -> "2", 2.5 -> "2.5". */
function doc_qty_text(float $qty): string
{
    return rtrim(rtrim(number_format($qty, 3, '.', ''), '0'), '.');
}

/** Escapes text for a .docx template value and turns line breaks into Word line breaks (spaces after a break are kept). */
function doc_xml_text(string $text): string
{
    $text = htmlspecialchars(str_replace(["\r\n", "\r"], "\n", $text), ENT_QUOTES | ENT_XML1, 'UTF-8');
    return str_replace("\n", '</w:t><w:br/><w:t xml:space="preserve">', $text);
}

function doc_date_dmy(?string $ymd): string
{
    if (!$ymd) return '';
    $ts = strtotime($ymd);
    return $ts ? date('d-m-Y', $ts) : '';
}

// ---- GST number (GSTIN) ---------------------------------------------------------------------------

/** 15 characters: 2-digit state code, 10-character PAN, entity digit, 'Z', check character. */
function doc_valid_gstin(string $gstin): bool
{
    return (bool) preg_match('/^(0[1-9]|[1-2][0-9]|3[0-8]|9[79])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/', $gstin);
}

/** "24AOHPP7393E1ZO" -> "24" (24 = Gujarat) */
function doc_gst_state_code(string $gstin): string
{
    return substr(trim($gstin), 0, 2);
}

/** Adds company_list.gst_number the first time any module needs it, so no manual migration is required. */
function doc_ensure_company_gst(mysqli $conn): void
{
    $res = $conn->query("SHOW COLUMNS FROM company_list LIKE 'gst_number'");
    if ($res && $res->num_rows === 0) {
        $conn->query("ALTER TABLE company_list ADD COLUMN gst_number VARCHAR(15) NOT NULL DEFAULT '' AFTER company_phone");
    }
}
