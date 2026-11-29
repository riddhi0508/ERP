<?php
// ONE database for the whole ERP (Quotation, Purchase Order, Proforma Invoice, users ...).
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

// PHP 8.1+ makes mysqli throw exceptions on error by default. Without this,
// a connection failure below throws an uncaught mysqli_sql_exception (a raw
// PHP stack trace) instead of reaching the connect_error check right after
// it, which is meant to return a clean JSON error response.
mysqli_report(MYSQLI_REPORT_OFF);

$host = "localhost";
$username = "root";
$password = "";
$database = "quotation_db";

$conn = new mysqli($host, $username, $password, $database);

if ($conn->connect_error) {
    http_response_code(500);

    echo json_encode([
        "success" => false,
        "message" => "Database Connection Failed",
        "debug_error" => $conn->connect_error,
        "debug_errno" => $conn->connect_errno
    ]);

    exit;
}

$conn->set_charset("utf8");

// Login + permission check for EVERY endpoint (rules live in api/auth_common.php).
require_once __DIR__ . '/../api/auth_common.php';
erp_guard($conn);
?>
