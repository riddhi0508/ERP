<?php
// GET get_quotations.php
// Lists saved quotations from quotation_anfd, newest first.
//
// Optional query params:
//   limit   -> defaults to 50, max 200
//   search  -> matches quotation_no or client_name (LIKE)
//
// Response: { success: true, data: [ { id, quotation_no, quotation_date,
//            product, design_type, variation, capacity, client_name,
//            client_location, grand_total, created_at }, ... ] }
//
// This does NOT change save_quotation.php or the table schema — it only
// reads from the table that already exists.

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

$limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 50;
if ($limit <= 0 || $limit > 200) {
    $limit = 50;
}

$search = isset($_GET['search']) ? trim($_GET['search']) : '';

if ($search !== '') {
    $stmt = $conn->prepare(
        "SELECT id, quotation_no, po_number, po_date, quotation_date, product, design_type,
                variation, capacity, client_name, client_location,
                client_phone, client_email, grand_total
         FROM quotation_anfd
         WHERE quotation_no LIKE CONCAT('%', ?, '%')
            OR client_name LIKE CONCAT('%', ?, '%')
         ORDER BY id DESC
         LIMIT ?"
    );
    $stmt->bind_param("ssi", $search, $search, $limit);
} else {
    $stmt = $conn->prepare(
        "SELECT id, quotation_no, po_number, po_date, quotation_date, product, design_type,
                variation, capacity, client_name, client_location,
                client_phone, client_email, grand_total
         FROM quotation_anfd
         ORDER BY id DESC
         LIMIT ?"
    );
    $stmt->bind_param("i", $limit);
}

$stmt->execute();
$result = $stmt->get_result();

$quotations = [];
while ($row = $result->fetch_assoc()) {
    $row['id'] = (int)$row['id'];
    $row['grand_total'] = (double)$row['grand_total'];
    $quotations[] = $row;
}

echo json_encode([
    "success" => true,
    "data" => $quotations
]);

$stmt->close();
$conn->close();
?>
