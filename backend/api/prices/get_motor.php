<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

// header("Content-Type: application/json");

require_once("../../config/database.php");

$sql = "SELECT
            id,
            motor_name,
            price
        FROM motor_prices
        ORDER BY id ASC";

$result = $conn->query($sql);

$motors = [];

if ($result) {

    while ($row = $result->fetch_assoc()) {

        $motors[] = [
            "id" => (int)$row["id"],
            "motor_name" => $row["motor_name"],
            "price" => (double)$row["price"]
        ];
    }
}

echo json_encode([
    "success" => true,
    "data" => $motors
], JSON_PRETTY_PRINT);

$conn->close();

?>