<?php
// GET get_po.php?id=5  ->  { success: true, data: { ...purchase_orders row, items: [ ... ] } }
require_once __DIR__ . '/po_common.php';
po_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
po_strict_mysqli();
po_ensure_tables($conn);

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
if ($id <= 0) po_json(["success" => false, "message" => "Missing or invalid id"], 400);

$stmt = $conn->prepare("SELECT * FROM purchase_orders WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$po = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$po) po_json(["success" => false, "message" => "Purchase order not found"], 404);

$stmt = $conn->prepare("SELECT sr_no, description, qty, unit, rate, amount FROM purchase_order_items WHERE po_id = ? ORDER BY sr_no ASC, id ASC");
$stmt->bind_param("i", $id);
$stmt->execute();
$res = $stmt->get_result();
$items = [];
while ($r = $res->fetch_assoc()) {
    $items[] = [
        "sr_no" => (int) $r['sr_no'], "description" => $r['description'],
        "qty" => (float) $r['qty'], "unit" => $r['unit'],
        "rate" => (float) $r['rate'], "amount" => (float) $r['amount'],
    ];
}
$stmt->close();

$po['id'] = (int) $po['id'];
foreach (['total_basic', 'gst_percent', 'gst_amount', 'total_with_gst'] as $k) $po[$k] = (float) $po[$k];
$po['items'] = $items;
po_json(["success" => true, "data" => $po]);
