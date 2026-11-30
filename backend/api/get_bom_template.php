<?php
/**
 * get_bom_template.php
 *
 * Generic replacement for get_anfd_3kl.php / get_anfd_bom.php. Resolves
 * whichever BOM table matches the requested product + design type +
 * variation + capacity, using the exact same naming rules
 * upload_anfd_capacity.php uses to create those tables (see
 * bom_table_naming.php) — so upload and fetch can never drift apart again.
 *
 * GET ?product=ANFD&type=Monoblock&variation=GMP&capacity=3kl
 *   -> table `anfd_3kl` (legacy flat naming, unchanged existing data)
 * GET ?product=ANFD&type=Detachable&variation=Non%20GMP&capacity=5kl
 *   -> table `anfd_detachable_non_gmp_5kl`
 * GET ?product=RCVD&variation=GMP&capacity=2kl
 *   -> table `rcvd_gmp_2kl`  (type omitted — RCVD has no design type)
 */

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

require_once __DIR__ . '/bom_table_naming.php';
include(__DIR__ . "/../config/database.php");

$product    = $_GET['product'] ?? '';
$designType = $_GET['type'] ?? '';       // e.g. "Monoblock" / "Detachable" — blank for equipment without one
$variation  = $_GET['variation'] ?? '';  // "GMP" / "Non GMP"
$capacity   = $_GET['capacity'] ?? '';

if (bom_slug($product) === '') {
    respond(["success" => false, "message" => "product not specified"]);
}
if (bom_slug($variation) === '') {
    respond(["success" => false, "message" => "variation not specified"]);
}
if (preg_replace('/[^a-z0-9_]/', '', strtolower(trim($capacity))) === '') {
    respond(["success" => false, "message" => "capacity not specified"]);
}

$names = resolveBomTableNames($product, $designType, $variation, $capacity);
$table = $names['target'];

// Make sure the table actually exists before querying it, so a missing
// table produces a clear message instead of a fatal error on fetch_assoc().
$tableCheck = $conn->query("SHOW TABLES LIKE '$table'");
if (!$tableCheck || $tableCheck->num_rows === 0) {
    respond([
        "success" => false,
        "message" => "No BOM template uploaded yet for product='$product', type='$designType', "
            . "variation='$variation', capacity='$capacity' (expected table '$table').",
    ]);
}

$result = $conn->query("SELECT * FROM `$table`");
if (!$result) {
    respond(["success" => false, "message" => "Query failed: " . $conn->error]);
}

$data = [];
while ($row = $result->fetch_assoc()) {
    $data[] = $row;
}

respond(["success" => true, "data" => $data, "table" => $table]);
