<?php
/**
 * get_uploaded_capacities.php
 *
 * Tells the BOM Upload page which capacities already have a BOM uploaded for a
 * given equipment configuration, so those buttons can be shown green and locked.
 *
 * GET ?product=ANFD&type=Monoblock&variation=GMP&capacities=1kl,1.5kl,2kl,...
 *   -> { "success": true, "data": ["5kl"] }   (only capacities whose table exists AND has rows)
 *
 * Uses resolveBomTableNames() from bom_table_naming.php — the same naming rules
 * upload_anfd_capacity.php writes with, so the two can never disagree.
 */

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

ini_set('display_errors', '0');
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
$designType = $_GET['type'] ?? '';
$variation  = $_GET['variation'] ?? '';
$capacities = array_filter(array_map('trim', explode(',', $_GET['capacities'] ?? '')), 'strlen');

if (bom_slug($product) === '' || bom_slug($variation) === '') {
    respond(["success" => false, "message" => "product and variation are required"]);
}

$uploaded = [];
foreach ($capacities as $capacity) {
    $table = resolveBomTableNames($product, $designType, $variation, $capacity)['target'];
    // $table only ever contains [a-z0-9_] (bom_slug / the capacity filter), so it is safe to inline.
    try {
        $exists = $conn->query("SHOW TABLES LIKE '$table'");
        if (!$exists || $exists->num_rows === 0) {
            continue;
        }
        $hasRows = $conn->query("SELECT 1 FROM `$table` LIMIT 1");
        if ($hasRows && $hasRows->num_rows > 0) {
            $uploaded[] = $capacity;
        }
    } catch (\Throwable $e) {
        // A table that can't be queried simply counts as "not uploaded".
        continue;
    }
}

respond(["success" => true, "data" => $uploaded]);
