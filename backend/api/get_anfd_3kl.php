<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

ini_set('display_errors', '0'); // never let a raw PHP warning/fatal leak into the JSON response
error_reporting(E_ALL);

function respond(array $payload, int $httpCode = 200): void
{
    http_response_code($httpCode);
    echo json_encode($payload);
    exit;
}

set_exception_handler(function (\Throwable $e) {
    respond(["success" => false, "message" => "Server error: " . $e->getMessage()], 500);
});
set_error_handler(function ($severity, $message, $file, $line) {
    throw new \ErrorException($message, 0, $severity, $file, $line);
});

include(__DIR__ . "/../config/database.php");

$product  = $_GET['product'] ?? '';
$type     = $_GET['type'] ?? '';
$capacity = $_GET['capacity'] ?? '';

$table = "";

if (
    strtolower($product) === "anfd" &&
    strtolower($type) === "monoblock" &&
    strtolower($capacity) === "3kl"
) {
    $table = "anfd_3kl";
}

if ($table === "") {
    respond([
        "success" => false,
        "message" => "No BOM template configured for product='$product', type='$type', capacity='$capacity'",
    ]);
}

// Make sure the table actually exists before querying it, so a missing
// table produces a clear message instead of a fatal error on fetch_assoc().
$tableCheck = $conn->query("SHOW TABLES LIKE '$table'");
if (!$tableCheck || $tableCheck->num_rows === 0) {
    respond([
        "success" => false,
        "message" => "Table '$table' does not exist in the database yet. Import its SQL file first.",
    ]);
}

// Bought-out rows (bought_price set) live in the same table now; this legacy
// endpoint only ever returned the fabricated BOM, so keep it that way.
$hasBoughtCol = $conn->query("SHOW COLUMNS FROM `$table` LIKE 'bought_price'");
$where = ($hasBoughtCol && $hasBoughtCol->num_rows > 0) ? " WHERE bought_price IS NULL" : "";

$result = $conn->query("SELECT * FROM `$table`" . $where);
if (!$result) {
    respond(["success" => false, "message" => "Query failed: " . $conn->error]);
}

$data = [];
while ($row = $result->fetch_assoc()) {
    $data[] = $row;
}

respond(["success" => true, "data" => $data]);