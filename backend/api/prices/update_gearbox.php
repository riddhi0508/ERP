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

$data = json_decode(file_get_contents("php://input"), true);

if (
    !isset($data["gearbox"]) ||
    !isset($data["price"])
) {
    echo json_encode([
        "success" => false,
        "message" => "Missing Parameters"
    ]);
    exit;
}

$gearbox = trim($data["gearbox"]);
$price = (double)$data["price"];

$stmt = $conn->prepare(
    "UPDATE gearbox_prices
     SET price = ?
     WHERE gearbox = ?"
);

$stmt->bind_param("ds", $price, $gearbox);

if ($stmt->execute()) {

    if ($stmt->affected_rows > 0) {

        echo json_encode([
            "success" => true,
            "message" => "Gearbox price updated successfully"
        ]);

    } else {

        echo json_encode([
            "success" => false,
            "message" => "Gearbox not found"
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