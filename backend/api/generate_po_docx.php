<?php
// GET generate_po_docx.php?id=5
// Fills templates/po_template.docx with the saved purchase order and streams it back as a .docx download.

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

set_exception_handler(function (\Throwable $e) {
    respond_error("Server error: " . $e->getMessage());
});
set_error_handler(function ($severity, $message, $file, $line) {
    throw new \ErrorException($message, 0, $severity, $file, $line);
});

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once __DIR__ . '/po_docx_builder.php';
include __DIR__ . '/../config/database.php';
po_strict_mysqli();
po_ensure_tables($conn);

$id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
if ($id <= 0) respond_error("Missing or invalid ?id=", 400);

try {
    $docxPath = buildPoDocx($id, $conn, __DIR__ . '/../templates/po_template.docx');
} catch (PoNotFoundException $e) {
    respond_error("Purchase order not found", 404);
}

$stmt = $conn->prepare("SELECT po_number FROM purchase_orders WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$poNumber = $stmt->get_result()->fetch_assoc()['po_number'] ?? "po_{$id}";
$filename = "PO_" . preg_replace('/[^A-Za-z0-9_-]/', '_', $poNumber) . ".docx";

while (ob_get_level() > 0) { ob_end_clean(); }
header('Content-Description: File Transfer');
header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($docxPath));
readfile($docxPath);
unlink($docxPath);
exit;
