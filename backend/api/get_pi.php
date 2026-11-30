<?php
// GET get_pi.php?id=5 -> { success, data: { ...proforma_invoices row, items: [ ... ] } }
require_once __DIR__ . '/pi_common.php';
doc_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
if ($id <= 0) doc_json(["success" => false, "message" => "Missing or invalid id"], 400);

$stmt = $conn->prepare("SELECT * FROM proforma_invoices WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$pi = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$pi) doc_json(["success" => false, "message" => "Proforma invoice not found"], 404);

$stmt = $conn->prepare("SELECT sr_no, description, qty, unit, rate, amount FROM proforma_invoice_items WHERE pi_id = ? ORDER BY sr_no ASC, id ASC");
$stmt->bind_param("i", $id);
$stmt->execute();
$res = $stmt->get_result();
$items = [];
while ($r = $res->fetch_assoc()) {
    $items[] = ["sr_no" => (int) $r['sr_no'], "description" => $r['description'], "qty" => (float) $r['qty'],
                "unit" => $r['unit'], "rate" => (float) $r['rate'], "amount" => (float) $r['amount']];
}
$stmt->close();

$pi['id'] = (int) $pi['id'];
$pi['company_id'] = (int) $pi['company_id'];
foreach (['material_value', 'igst_amount', 'cgst_amount', 'sgst_amount', 'gst_amount', 'invoice_value', 'advance', 'balance_due', 'pbg_percent', 'pbg_amount', 'net_payable'] as $k) {
    $pi[$k] = (float) $pi[$k];
}
$pi['items'] = $items;
doc_json(["success" => true, "data" => $pi]);
