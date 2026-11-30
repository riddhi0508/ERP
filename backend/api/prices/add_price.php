<?php
// add_price.php — ADMIN ONLY (not listed in erp_rule(), so it is admin-only by default).
// Adds a new row under one price component. POST { component, name, price }
//   component: motors | gearboxes | stools | seals | materials
// Every price table is (id, <name column>, price); the name column differs per component.
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }
header("Content-Type: application/json");

require_once("../../config/database.php");

const PRICE_TABLES = [
    'motors'    => ['table' => 'motor_prices',    'column' => 'motor_name', 'label' => 'motor'],
    'gearboxes' => ['table' => 'gearbox_prices',  'column' => 'gearbox',    'label' => 'gearbox'],
    'stools'    => ['table' => 'stool_prices',    'column' => 'capacity',   'label' => 'stool capacity'],
    'seals'     => ['table' => 'seal_prices',     'column' => 'capacity',   'label' => 'seal capacity'],
    'materials' => ['table' => 'material_rates',  'column' => 'material',   'label' => 'MOC'],
];

function fail(string $m, int $code = 200): void { http_response_code($code); echo json_encode(["success" => false, "message" => $m]); exit; }

$data = json_decode(file_get_contents("php://input"), true) ?: [];
$cfg = PRICE_TABLES[(string)($data['component'] ?? '')] ?? null;
if (!$cfg) fail("Unknown price list.", 400);

$name = trim((string)($data['name'] ?? ''));
$name = preg_replace('/\s+/', ' ', $name);
if ($name === '' || mb_strlen($name) > 100) fail("Enter a name (up to 100 characters).");
if (!is_numeric($data['price'] ?? null) || (float)$data['price'] < 0) fail("Enter a price of zero or more.");
$price = (float)$data['price'];

$table = $cfg['table'];
$col = $cfg['column'];

// Same name (ignoring case and spacing) is not allowed twice: prices are updated "by name", so duplicates would clash.
$stmt = $conn->prepare("SELECT 1 FROM `$table` WHERE LOWER(TRIM(`$col`)) = LOWER(?) LIMIT 1");
$stmt->bind_param("s", $name);
$stmt->execute();
$exists = (bool)$stmt->get_result()->fetch_row();
$stmt->close();
if ($exists) fail("A {$cfg['label']} named “{$name}” already exists. Edit its price instead.");

$stmt = $conn->prepare("INSERT INTO `$table` (`$col`, price) VALUES (?, ?)");
$stmt->bind_param("sd", $name, $price);
if (!$stmt->execute()) fail("Could not add it: " . $conn->error, 500);
$id = (int)$conn->insert_id;
$stmt->close();

echo json_encode(["success" => true, "message" => "Added", "id" => $id]);
