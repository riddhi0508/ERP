<?php
/**
 * pi_common.php — Proforma Invoice module: schema, GST rules, totals and numbering.
 * Used by save_pi.php, get_pis.php, get_pi.php, delete_pi.php, get_next_pi_number.php,
 * generate_pi_docx.php / generate_pi_pdf.php and the ledger endpoints.
 */
require_once __DIR__ . '/doc_common.php';

const PI_GST_PERCENT = 18;           // IGST 18 %  ==  CGST 9 % + SGST 9 %
const PI_GUJARAT_STATE_CODE = '24';  // first two digits of a Gujarat GSTIN
const PI_ALLOWED_PBG = [0, 5, 10];   // performance bank guarantee, % of the material value

/** Creates the PI + ledger tables on first use (same SQL as sql/create_pi_tables.sql). */
function pi_ensure_schema(mysqli $conn): void
{
    doc_ensure_company_gst($conn);

    $conn->query("CREATE TABLE IF NOT EXISTS proforma_invoices (
        id INT AUTO_INCREMENT PRIMARY KEY,
        pi_fy CHAR(7) NOT NULL,
        pi_seq INT NOT NULL,
        pi_number VARCHAR(30) NOT NULL,
        pi_date DATE NOT NULL,
        po_number VARCHAR(100) NOT NULL DEFAULT '',
        po_date DATE NULL,
        company_id INT NOT NULL,
        company_name VARCHAR(255) NOT NULL,
        company_address TEXT NOT NULL,
        gst_number VARCHAR(15) NOT NULL DEFAULT '',
        gst_mode VARCHAR(10) NOT NULL,
        material_value DECIMAL(14,2) NOT NULL DEFAULT 0,
        igst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        cgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        sgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        invoice_value DECIMAL(14,2) NOT NULL DEFAULT 0,
        advance DECIMAL(14,2) NOT NULL DEFAULT 0,
        balance_due DECIMAL(14,2) NOT NULL DEFAULT 0,
        pbg_percent DECIMAL(4,1) NOT NULL DEFAULT 0,
        pbg_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        net_payable DECIMAL(14,2) NOT NULL DEFAULT 0,
        payment_terms VARCHAR(255) NOT NULL DEFAULT '',
        delivery_terms VARCHAR(255) NOT NULL DEFAULT '',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_pi_fy_seq (pi_fy, pi_seq),
        KEY idx_pi_company (company_id, pi_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    $conn->query("CREATE TABLE IF NOT EXISTS proforma_invoice_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        pi_id INT NOT NULL,
        sr_no INT NOT NULL,
        description TEXT NOT NULL,
        qty DECIMAL(14,3) NOT NULL DEFAULT 0,
        unit VARCHAR(30) NOT NULL DEFAULT '',
        rate DECIMAL(14,2) NOT NULL DEFAULT 0,
        amount DECIMAL(14,2) NOT NULL DEFAULT 0,
        KEY idx_pi_items_pi (pi_id),
        CONSTRAINT fk_pi_items_pi FOREIGN KEY (pi_id) REFERENCES proforma_invoices(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    // Money received from / adjustments to a company that are not part of a PI (invoices and their advances are read from the PIs).
    $conn->query("CREATE TABLE IF NOT EXISTS ledger_entries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        company_id INT NOT NULL,
        entry_date DATE NOT NULL,
        direction VARCHAR(6) NOT NULL,
        amount DECIMAL(14,2) NOT NULL,
        reference VARCHAR(100) NOT NULL DEFAULT '',
        narration VARCHAR(255) NOT NULL DEFAULT '',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_ledger_company (company_id, entry_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/**
 * Inside or outside Gujarat. Order of evidence:
 *   1. the state code of the company's GST number (24 = Gujarat)
 *   2. "Gujarat" / "Gujrat" written in the address or location
 * @return string|null 'CGST_SGST' (inside), 'IGST' (outside) or null when it cannot be told
 */
function pi_detect_gst_mode(array $company): ?string
{
    $gst = strtoupper(trim((string) ($company['gst_number'] ?? '')));
    if (doc_valid_gstin($gst)) {
        return doc_gst_state_code($gst) === PI_GUJARAT_STATE_CODE ? 'CGST_SGST' : 'IGST';
    }
    $text = strtolower(($company['company_address'] ?? '') . ' ' . ($company['location'] ?? ''));
    return preg_match('/\bguj(a)?rat\b/', $text) ? 'CGST_SGST' : null;
}

/**
 * Every figure on a PI, from the items. Used by save_pi.php so stored totals never depend on the browser.
 *
 * @param array $items [ ['qty'=>, 'rate'=>], ... ]
 * @return array material_value, igst/cgst/sgst/gst_amount, invoice_value, advance, balance_due, pbg_percent, pbg_amount, net_payable, line_amounts
 */
function pi_compute(array $items, string $gstMode, float $advance, float $pbgPercent): array
{
    $lineAmounts = [];
    $material = 0.0;
    foreach ($items as $it) {
        $amount = round(max(0.0, (float) $it['qty']) * max(0.0, (float) $it['rate']), 2);
        $lineAmounts[] = $amount;
        $material += $amount;
    }
    $material = round($material, 2);

    $igst = $cgst = $sgst = 0.0;
    if ($gstMode === 'IGST') {
        $igst = round($material * PI_GST_PERCENT / 100, 2);
    } else {
        $cgst = round($material * (PI_GST_PERCENT / 2) / 100, 2);
        $sgst = round($material * (PI_GST_PERCENT / 2) / 100, 2);
    }
    $gst = round($igst + $cgst + $sgst, 2);
    $invoice = round($material + $gst, 2);

    $advance = round(min(max(0.0, $advance), $invoice), 2);   // an advance can never exceed the invoice
    $balance = round($invoice - $advance, 2);
    $pbgAmount = round($material * $pbgPercent / 100, 2);     // PBG is a % of the MATERIAL value
    $net = round($balance - $pbgAmount, 2);

    return [
        'material_value' => $material, 'igst_amount' => $igst, 'cgst_amount' => $cgst, 'sgst_amount' => $sgst,
        'gst_amount' => $gst, 'invoice_value' => $invoice, 'advance' => $advance, 'balance_due' => $balance,
        'pbg_percent' => $pbgPercent, 'pbg_amount' => $pbgAmount, 'net_payable' => $net, 'line_amounts' => $lineAmounts,
    ];
}

/** Next free number in the current financial year: ["fy" => "2026-27", "seq" => 23, "number" => "023 / 2026-27"]. */
function pi_next_number(mysqli $conn): array
{
    $fy = doc_fy_label(doc_fy_start_year());
    $stmt = $conn->prepare("SELECT COALESCE(MAX(pi_seq), 0) + 1 AS next_seq FROM proforma_invoices WHERE pi_fy = ?");
    $stmt->bind_param("s", $fy);
    $stmt->execute();
    $seq = (int) $stmt->get_result()->fetch_assoc()['next_seq'];
    $stmt->close();
    return ["fy" => $fy, "seq" => $seq, "number" => sprintf('%03d / %s', $seq, $fy)];
}

/** The saved company row (with GST) or null. */
function pi_load_company(mysqli $conn, int $companyId): ?array
{
    $stmt = $conn->prepare("SELECT * FROM company_list WHERE company_id = ?");
    $stmt->bind_param("i", $companyId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $row ?: null;
}

/** Address block printed under "M/s.": stored address, then "location - pincode" unless already inside it. */
function pi_company_address(array $company): string
{
    $address = trim((string) ($company['company_address'] ?? ''));
    $tail = array_filter([trim((string) ($company['location'] ?? '')), trim((string) ($company['pincode'] ?? ''))], 'strlen');
    $extra = [];
    foreach ($tail as $t) {
        if (stripos($address, $t) === false) $extra[] = $t;
    }
    return trim($address . (count($extra) ? "\n" . implode(' - ', $extra) : ''));
}
