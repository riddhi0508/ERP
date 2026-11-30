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
            material,
            price
        FROM material_rates
        ORDER BY id ASC";

$result = $conn->query($sql);

$materials = [];

while($row = $result->fetch_assoc()){

    $materials[] = [

        "id" => (int)$row["id"],

        "material" => $row["material"],

        "price" => (double)$row["price"]

    ];

}

echo json_encode([

    "success" => true,

    "data" => $materials

], JSON_PRETTY_PRINT);

$conn->close();

?>