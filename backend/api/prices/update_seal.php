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

$data = json_decode(file_get_contents("php://input"), true);

if (
    !isset($data["capacity"]) ||
    !isset($data["price"])
) {

    echo json_encode([
        "success" => false,
        "message" => "Missing Parameters"
    ]);

    exit;
}

$capacity = trim($data["capacity"]);
$price = (double)$data["price"];

$stmt = $conn->prepare(
    "UPDATE seal_prices
     SET price = ?
     WHERE capacity = ?"
);

$stmt->bind_param("ds", $price, $capacity);

if ($stmt->execute()) {

    if ($stmt->affected_rows > 0) {

        echo json_encode([
            "success" => true,
            "message" => "Mechanical seal price updated successfully"
        ]);

    } else {

        echo json_encode([
            "success" => false,
            "message" => "Capacity not found"
        ]);

    }

} else {

    echo json_encode([
        "success" => false,
        "message" => "Database update failed"
    ]);

}

$stmt->close();
$conn->close();

?>
