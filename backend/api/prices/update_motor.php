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

$data = json_decode(file_get_contents("php://input"), true);

if (
    !isset($data["motor_name"]) ||
    !isset($data["price"])
) {

    echo json_encode([
        "success" => false,
        "message" => "Missing Parameters"
    ]);

    exit;
}

$motorName = trim($data["motor_name"]);
$price = (double)$data["price"];

$stmt = $conn->prepare(
    "UPDATE motor_prices
     SET price = ?
     WHERE motor_name = ?"
);

$stmt->bind_param("ds", $price, $motorName);

if ($stmt->execute()) {

    if ($stmt->affected_rows > 0) {

        echo json_encode([
            "success" => true,
            "message" => "Motor price updated successfully"
        ]);

    } else {

        echo json_encode([
            "success" => false,
            "message" => "Motor not found"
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