<?php
// POST save_pi.php (JSON)
//   { id?, company_id, po_number, po_date: "YYYY-MM-DD"|"", gst_mode?: "IGST"|"CGST_SGST",
//     advance, pbg_percent: 0|5|10, payment_terms, delivery_terms, items: [ { description, qty, unit, rate } ] }
// -> { success, id, pi_number }
//
//  * No id  => new PI. Its number (023 / 2026-27 …) is taken HERE, per financial year, and its date is today.
//  * With id => updates that PI and keeps its number and date.
//  * Company name / address / GST number are copied onto the PI (a snapshot), so later edits to the company
//    never change an invoice that was already issued.
//  * GST: outside Gujarat IGST 18 %, inside Gujarat CGST 9 % + SGST 9 %. Every amount is recalculated here.
require_once __DIR__ . '/pi_common.php';
doc_boot('POST, OPTIONS');
include __DIR__ . '/../config/database.php';
require_once __DIR__ . '/erp_v2_common.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) doc_json(["success" => false, "message" => "No data received"], 400);

$companyId = (int) ($data['company_id'] ?? 0);
$company = $companyId > 0 ? pi_load_company($conn, $companyId) : null;
if (!$company) doc_json(["success" => false, "message" => "Select a company from the list first"], 400);

$gstMode = (string) ($data['gst_mode'] ?? '');
if (!in_array($gstMode, ['IGST', 'CGST_SGST'], true)) {
    $gstMode = pi_detect_gst_mode($company) ?? '';
}
if ($gstMode === '') doc_json(["success" => false, "message" => "Could not tell whether the company is inside Gujarat — choose it on the first page"], 400);

$pbg = (float) ($data['pbg_percent'] ?? 0);
if (!in_array((int) $pbg, PI_ALLOWED_PBG, true) || (float) (int) $pbg !== $pbg) doc_json(["success" => false, "message" => "PBG must be 5 % or 10 %"], 400);

$items = [];
foreach ((array) ($data['items'] ?? []) as $row) {
    $desc = trim((string) ($row['description'] ?? ''));
    if ($desc === '') continue;
    $items[] = ['description' => $desc, 'qty' => max(0.0, (float) ($row['qty'] ?? 0)), 'unit' => trim((string) ($row['unit'] ?? '')), 'rate' => max(0.0, (float) ($row['rate'] ?? 0))];
}
if (count($items) === 0) doc_json(["success" => false, "message" => "Add at least one item with a description"], 400);

$t = pi_compute($items, $gstMode, (float) ($data['advance'] ?? 0), $pbg);
foreach ($items as $i => &$it) { $it['amount'] = $t['line_amounts'][$i]; }
unset($it);

$poNumber = trim((string) ($data['po_number'] ?? ''));
$poDate = doc_clean_date($data['po_date'] ?? '');
$paymentTerms = trim((string) ($data['payment_terms'] ?? ''));
$deliveryTerms = trim((string) ($data['delivery_terms'] ?? ''));
$companyName = trim((string) $company['company_name']);
$companyAddress = pi_company_address($company);
$gstNumber = strtoupper(trim((string) ($company['gst_number'] ?? '')));

function pi_insert_items(mysqli $conn, int $piId, array $items): void
{
    $stmt = $conn->prepare("INSERT INTO proforma_invoice_items (pi_id, sr_no, description, qty, unit, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?)");
    foreach ($items as $i => $it) {
        $sr = $i + 1;
        $stmt->bind_param("iisdsdd", $piId, $sr, $it['description'], $it['qty'], $it['unit'], $it['rate'], $it['amount']);
        $stmt->execute();
    }
    $stmt->close();
}

$id = isset($data['id']) ? (int) $data['id'] : 0;

try {
    $conn->begin_transaction();

    if ($id > 0) {
        $stmt = $conn->prepare("SELECT pi_number FROM proforma_invoices WHERE id = ?");
        $stmt->bind_param("i", $id);
        $stmt->execute();
        $existing = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$existing) { $conn->rollback(); doc_json(["success" => false, "message" => "Proforma invoice not found"], 404); }
        $piNumber = $existing['pi_number'];

        $stmt = $conn->prepare("UPDATE proforma_invoices SET po_number=?, po_date=?, company_id=?, company_name=?, company_address=?, gst_number=?, gst_mode=?,
            material_value=?, igst_amount=?, cgst_amount=?, sgst_amount=?, gst_amount=?, invoice_value=?, advance=?, balance_due=?, pbg_percent=?, pbg_amount=?, net_payable=?,
            payment_terms=?, delivery_terms=? WHERE id=?");
        $stmt->bind_param("ssissssdddddddddddssi", $poNumber, $poDate, $companyId, $companyName, $companyAddress, $gstNumber, $gstMode,
            $t['material_value'], $t['igst_amount'], $t['cgst_amount'], $t['sgst_amount'], $t['gst_amount'], $t['invoice_value'], $t['advance'], $t['balance_due'],
            $t['pbg_percent'], $t['pbg_amount'], $t['net_payable'], $paymentTerms, $deliveryTerms, $id);
        $stmt->execute();
        $stmt->close();

        $stmt = $conn->prepare("DELETE FROM proforma_invoice_items WHERE pi_id = ?");
        $stmt->bind_param("i", $id);
        $stmt->execute();
        $stmt->close();
        pi_insert_items($conn, $id, $items);
    } else {
        $piDate = date('Y-m-d');
        $newId = 0;
        $piNumber = '';
        for ($attempt = 0; $attempt < 8; $attempt++) {
            $next = pi_next_number($conn);
            $piNumber = $next['number'];
            try {
                $stmt = $conn->prepare("INSERT INTO proforma_invoices (pi_fy, pi_seq, pi_number, pi_date, po_number, po_date, company_id, company_name, company_address, gst_number, gst_mode,
                    material_value, igst_amount, cgst_amount, sgst_amount, gst_amount, invoice_value, advance, balance_due, pbg_percent, pbg_amount, net_payable, payment_terms, delivery_terms)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $stmt->bind_param("sissssissssdddddddddddss", $next['fy'], $next['seq'], $piNumber, $piDate, $poNumber, $poDate, $companyId, $companyName, $companyAddress, $gstNumber, $gstMode,
                    $t['material_value'], $t['igst_amount'], $t['cgst_amount'], $t['sgst_amount'], $t['gst_amount'], $t['invoice_value'], $t['advance'], $t['balance_due'],
                    $t['pbg_percent'], $t['pbg_amount'], $t['net_payable'], $paymentTerms, $deliveryTerms);
                $stmt->execute();
                $newId = (int) $conn->insert_id;
                $stmt->close();
                break;
            } catch (\mysqli_sql_exception $e) {
                if ((int) $e->getCode() !== 1062) throw $e; // duplicate number -> ask for the next free one
            }
        }
        if ($newId <= 0) throw new \RuntimeException("Could not allocate a PI number, please try again");
        $id = $newId;
        pi_insert_items($conn, $id, $items);
    }

    $conn->commit();
} catch (\Throwable $e) {
    try { $conn->rollback(); } catch (\Throwable $ignored) {}
    throw $e;
}

erp_log_activity($conn, $id > 0 && isset($data['id']) && (int)$data['id'] > 0 ? 'updated' : 'created', 'pi', (int)$id, "Proforma Invoice $piNumber");
doc_json(["success" => true, "id" => $id, "pi_number" => $piNumber]);
