<?php
/**
 * po_common.php — shared helpers for the Purchase Order endpoints
 * (save_po.php, get_pos.php, get_po.php, get_next_po_number.php, generate_po_docx.php).
 */

date_default_timezone_set('Asia/Kolkata'); // FY rollover must follow Indian time, not the server's UTC clock

/** CORS + JSON headers, OPTIONS handling, and JSON error handlers. Call first in every PO endpoint. */
function po_boot(string $methods = 'GET, POST, OPTIONS'): void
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
        po_json(["success" => false, "message" => "Server error: " . $e->getMessage()], 500);
    });
    set_error_handler(function ($severity, $message, $file, $line) {
        throw new \ErrorException($message, 0, $severity, $file, $line);
    });
}

function po_json(array $payload, int $httpCode = 200): void
{
    http_response_code($httpCode);
    echo json_encode($payload);
    exit;
}

/** Makes every mysqli failure throw (needed for transactions / duplicate-key retry). Call after including database.php. */
function po_strict_mysqli(): void
{
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
}

/** Creates the two PO tables on first use, so no manual migration is needed. (Same SQL as create_purchase_orders.sql.) */
function po_ensure_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS purchase_orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        po_number VARCHAR(30) NOT NULL,
        po_date DATE NOT NULL,
        qt_ref_no VARCHAR(100) NOT NULL DEFAULT '',
        qt_ref_date DATE NULL,
        vendor_text TEXT NOT NULL,
        payment_terms VARCHAR(255) NOT NULL DEFAULT '',
        delivery VARCHAR(255) NOT NULL DEFAULT '',
        total_basic DECIMAL(14,2) NOT NULL DEFAULT 0,
        gst_percent DECIMAL(5,2) NOT NULL DEFAULT 18,
        gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        total_with_gst DECIMAL(14,2) NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_po_number (po_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    $conn->query("CREATE TABLE IF NOT EXISTS purchase_order_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        po_id INT NOT NULL,
        sr_no INT NOT NULL,
        description TEXT NOT NULL,
        qty DECIMAL(14,3) NOT NULL DEFAULT 0,
        unit VARCHAR(30) NOT NULL DEFAULT '',
        rate DECIMAL(14,2) NOT NULL DEFAULT 0,
        amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        KEY idx_po_items_po (po_id),
        CONSTRAINT fk_po_items_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    po_ensure_company_column($conn);
}

/** Adds purchase_orders.company_id (the company_list row a PO belongs to) the first time it is needed. */
function po_ensure_company_column(mysqli $conn): void
{
    $res = $conn->query("SHOW COLUMNS FROM purchase_orders LIKE 'company_id'");
    if ($res && $res->num_rows === 0) {
        $conn->query("ALTER TABLE purchase_orders ADD COLUMN company_id INT NULL AFTER vendor_text, ADD KEY idx_po_company (company_id)");
    }
}

/** company_list as [ id => name ] ; empty when the table does not exist yet. */
function po_company_names(mysqli $conn): array
{
    try {
        $out = [];
        $res = $conn->query("SELECT company_id, company_name FROM company_list");
        while ($res && ($r = $res->fetch_assoc())) $out[(int) $r['company_id']] = (string) $r['company_name'];
        return $out;
    } catch (\Throwable $e) {
        return [];
    }
}

/** First line of the M/s. block = the company name. */
function po_vendor_name(string $vendorText): string
{
    $lines = preg_split('/\R/', trim($vendorText));
    return trim($lines[0] ?? '');
}

/**
 * Which company_list row does this PO belong to? The id sent by the wizard if it exists,
 * otherwise the company whose name equals the first line of the M/s. text (case-insensitive). 0 = none.
 */
function po_resolve_company(array $companies, int $givenId, string $vendorText): int
{
    if ($givenId > 0 && isset($companies[$givenId])) return $givenId;
    $name = mb_strtolower(po_vendor_name($vendorText));
    if ($name === '') return 0;
    foreach ($companies as $id => $n) {
        if (mb_strtolower(trim($n)) === $name) return (int) $id;
    }
    return 0;
}

/** Indian financial year (1 Apr – 31 Mar) as "26-27". 31 Mar 2027 -> "26-27", 1 Apr 2027 -> "27-28". */
function po_fy_short(?int $timestamp = null): string
{
    $timestamp = $timestamp ?? time();
    $month = (int) date('n', $timestamp);
    $year = (int) date('Y', $timestamp);
    $start = $month >= 4 ? $year : $year - 1;
    return substr((string) $start, -2) . '-' . substr((string) ($start + 1), -2);
}

/** Next free PO number for the current FY, e.g. "RAJ/26-27/001". The sequence restarts at 001 each 1 April. */
function po_next_number(mysqli $conn): string
{
    $prefix = 'RAJ/' . po_fy_short() . '/';
    $like = $prefix . '%';
    $stmt = $conn->prepare("SELECT po_number FROM purchase_orders WHERE po_number LIKE ?");
    $stmt->bind_param("s", $like);
    $stmt->execute();
    $res = $stmt->get_result();
    $pattern = '/^' . preg_quote($prefix, '/') . '(\d+)$/';
    $max = 0;
    while ($row = $res->fetch_assoc()) {
        if (preg_match($pattern, trim((string) $row['po_number']), $m)) {
            $max = max($max, (int) $m[1]);
        }
    }
    $stmt->close();
    return $prefix . str_pad((string) ($max + 1), 3, '0', STR_PAD_LEFT);
}

/** "YYYY-MM-DD" validated, or null. */
function po_clean_date($value): ?string
{
    $value = trim((string) $value);
    if ($value === '') return null;
    $d = \DateTime::createFromFormat('Y-m-d', substr($value, 0, 10));
    return ($d && $d->format('Y-m-d') === substr($value, 0, 10)) ? $d->format('Y-m-d') : null;
}

/** 1234567 -> "12,34,567" (Indian grouping); keeps up to 2 decimals only when the value has paise. */
function po_indian_number(float $num): string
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

/** Quantity as typed: 2 -> "2", 2.5 -> "2.5". */
function po_qty_text(float $qty): string
{
    return rtrim(rtrim(number_format($qty, 3, '.', ''), '0'), '.');
}
