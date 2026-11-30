<?php
// GET get_pis.php[?company_id=3][&fy=2026-27]
// -> { success, data: [ { id, pi_number, pi_fy, pi_date, po_number, company_id, company_name, material_value, gst_amount, invoice_value, advance, net_payable } ] }
// Newest first. The folder view groups these by company and then by financial year.
require_once __DIR__ . '/pi_common.php';
doc_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$where = [];
$types = '';
$args = [];
if (isset($_GET['company_id']) && (int) $_GET['company_id'] > 0) { $where[] = 'company_id = ?'; $types .= 'i'; $args[] = (int) $_GET['company_id']; }
if (!empty($_GET['fy']) && doc_fy_parse((string) $_GET['fy']) !== null) { $where[] = 'pi_fy = ?'; $types .= 's'; $args[] = (string) $_GET['fy']; }

$sql = "SELECT id, pi_number, pi_fy, pi_seq, pi_date, po_number, company_id, company_name, material_value, gst_amount, invoice_value, advance, net_payable
        FROM proforma_invoices" . (count($where) ? ' WHERE ' . implode(' AND ', $where) : '') . " ORDER BY pi_date DESC, id DESC";
$stmt = $conn->prepare($sql);
if (count($args)) $stmt->bind_param($types, ...$args);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) {
    $rows[] = [
        "id" => (int) $r['id'], "pi_number" => $r['pi_number'], "pi_fy" => $r['pi_fy'], "pi_date" => $r['pi_date'],
        "po_number" => $r['po_number'], "company_id" => (int) $r['company_id'], "company_name" => $r['company_name'],
        "material_value" => (float) $r['material_value'], "gst_amount" => (float) $r['gst_amount'],
        "invoice_value" => (float) $r['invoice_value'], "advance" => (float) $r['advance'], "net_payable" => (float) $r['net_payable'],
    ];
}
$stmt->close();
doc_json(["success" => true, "data" => $rows]);
