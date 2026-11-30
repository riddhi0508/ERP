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
require_once(__DIR__ . "/seal_table.php");

ensureSealPricesTable($conn);

$sql = "SELECT
            id,
            capacity,
            price
        FROM seal_prices
        ORDER BY id ASC";

$result = $conn->query($sql);

$seals = [];

if ($result) {

    while ($row = $result->fetch_assoc()) {

        $seals[] = [
            "id" => (int)$row["id"],
            "capacity" => $row["capacity"],
            "price" => (double)$row["price"]
        ];
    }
}

echo json_encode([
    "success" => true,
    "data" => $seals
], JSON_PRETTY_PRINT);

$conn->close();

?>
