<?php
// Fills templates/quotation_template.docx with a saved quotation's data and
// streams the result back as a .docx download. The actual field-filling
// logic lives in quotation_docx_builder.php so it can be shared with
// generate_quotation_pdf.php (same filled document, converted to PDF).

ini_set('display_errors', '0');
error_reporting(E_ALL);
ob_start();

function respond_error(string $message, int $httpCode = 500): void
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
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

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once __DIR__ . '/quotation_docx_builder.php';
include __DIR__ . '/../config/database.php';

$id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
if ($id <= 0) {
    respond_error("Missing or invalid ?id=", 400);
}

$templatePath = __DIR__ . '/../templates/quotation_template.docx';

try {
    $docxPath = buildQuotationDocx($id, $conn, $templatePath);
} catch (QuotationNotFoundException $e) {
    respond_error("Quotation not found", 404);
}

// Re-derive a friendly filename from the quotation_no for the download.
$stmt = $conn->prepare("SELECT quotation_no FROM quotation_anfd WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$quotationNo = $stmt->get_result()->fetch_assoc()['quotation_no'] ?? "quotation_{$id}";
$safeQuotationNo = preg_replace('/[^A-Za-z0-9_-]/', '_', $quotationNo);
$filename = "Quotation_{$safeQuotationNo}.docx";

while (ob_get_level() > 0) {
    ob_end_clean();
}

header('Content-Description: File Transfer');
header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($docxPath));
readfile($docxPath);
unlink($docxPath);
exit;
