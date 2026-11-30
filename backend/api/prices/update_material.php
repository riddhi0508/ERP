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
    !isset($data["material"]) ||
    !isset($data["price"])
) {

    echo json_encode([

        "success" => false,

        "message" => "Missing Parameters"

    ]);

    exit;
}

$material = trim($data["material"]);

$price = (float)$data["price"];

$stmt = $conn->prepare(

    "UPDATE material_rates

     SET price = ?

     WHERE material = ?"

);

$stmt->bind_param("ds", $price, $material);

if ($stmt->execute()) {

    if ($stmt->affected_rows > 0) {

        echo json_encode([

            "success" => true,

            "message" => "Material price updated successfully"

        ]);
    } else {

        echo json_encode([

            "success" => false,

            "message" => "Material not found"

        ]);
    }
} else {

    echo json_encode([

        "success" => false,

        "message" => "Update failed"

    ]);
}

$stmt->close();

$conn->close();
