<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

require_once("../../config/database.php");

$sql = "SELECT
            id,
            gearbox,
            price
        FROM gearbox_prices
        ORDER BY id ASC";

$result = $conn->query($sql);

$gearboxes = [];

if ($result) {

    while ($row = $result->fetch_assoc()) {

        $gearboxes[] = [
            "id" => (int)$row["id"],
            "gearbox" => $row["gearbox"],
            "price" => (double)$row["price"]
        ];
    }
}

echo json_encode([
    "success" => true,
    "data" => $gearboxes
], JSON_PRETTY_PRINT);

$conn->close();

?>