<?php
// GET generate_pi_docx.php?id=5 — fills templates/pi_template.docx with the saved PI and streams the .docx.
ini_set('display_errors', '0');
error_reporting(E_ALL);
ob_start();

function respond_error(string $message, int $httpCode = 500): void
{
    while (ob_get_level() > 0) { ob_end_clean(); }
    http_response_code($httpCode);
    header('Content-Type: application/json');
    echo json_encode(["success" => false, "message" => $message]);
    exit;
}
set_exception_handler(function (\Throwable $e) { respond_error("Server error: " . $e->getMessage()); });
set_error_handler(function ($severity, $message, $file, $line) { throw new \ErrorException($message, 0, $severity, $file, $line); });

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/pi_docx_builder.php';
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
if ($id <= 0) respond_error("Missing or invalid ?id=", 400);

try {
    $docxPath = buildPiDocx($id, $conn, __DIR__ . '/../templates/pi_template.docx');
} catch (PiNotFoundException $e) {
    respond_error("Proforma invoice not found", 404);
}

$stmt = $conn->prepare("SELECT pi_number FROM proforma_invoices WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$piNumber = $stmt->get_result()->fetch_assoc()['pi_number'] ?? "pi_{$id}";
$filename = "PI_" . preg_replace('/[^A-Za-z0-9_-]/', '_', $piNumber) . ".docx";

while (ob_get_level() > 0) { ob_end_clean(); }
header('Content-Description: File Transfer');
header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($docxPath));
readfile($docxPath);
unlink($docxPath);
exit;
