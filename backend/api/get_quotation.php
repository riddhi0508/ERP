<?php
// GET get_quotation.php?id=123
// Fetches one saved quotation (header + line items) for the PDF preview /
// "view saved quotation" screens.
//
// Response: { success: true, data: { ...quotation_anfd row, items: [...] } }

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

require_once(__DIR__ . "/../config/database.php");
require_once __DIR__ . '/erp_v2_common.php';
quotation_ensure_po_date($conn);

$id = isset($_GET['id']) ? (int)$_GET['id'] : 0;

if ($id <= 0) {
    echo json_encode(["success" => false, "message" => "Missing or invalid id"]);
    exit;
}

$stmt = $conn->prepare("SELECT * FROM quotation_anfd WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$result = $stmt->get_result();
$quotation = $result->fetch_assoc();
$stmt->close();

if (!$quotation) {
    echo json_encode(["success" => false, "message" => "Quotation not found"]);
    exit;
}

$itemStmt = $conn->prepare(
    "SELECT description, moc, material_type, thickness, weight, qty, rate, amount, item_group AS `group`
     FROM quotation_anfd_items
     WHERE quotation_id = ?
     ORDER BY id ASC"
);
$itemStmt->bind_param("i", $id);
$itemStmt->execute();
$itemResult = $itemStmt->get_result();

$items = [];
while ($row = $itemResult->fetch_assoc()) {
    $items[] = $row;
}
$itemStmt->close();

$quotation['items'] = $items;

echo json_encode([
    "success" => true,
    "data" => $quotation
]);

$conn->close();
?>
