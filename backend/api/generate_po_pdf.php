<?php
// GET generate_po_pdf.php?id=5
// Fills templates/po_template.docx with the saved purchase order (same as generate_po_docx.php),
// converts it to a real PDF with LibreOffice (headless) and streams it back — so the PDF is
// identical to the Word file's layout.
//
// REQUIRES LibreOffice on the server (already needed by generate_quotation_pdf.php).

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

function findSofficeBinary(): string
{
    $isWindows = stripos(PHP_OS, 'WIN') === 0;
    $candidates = $isWindows
        ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe']
        : ['/usr/bin/soffice', '/usr/bin/libreoffice', '/opt/libreoffice/program/soffice'];
    foreach ($candidates as $path) {
        if (file_exists($path)) return $path;
    }
    return $isWindows ? 'soffice.exe' : 'soffice'; // fall back to PATH
}

$outDir = sys_get_temp_dir();
$cmd = escapeshellarg(findSofficeBinary()) . ' --headless --norestore --convert-to pdf --outdir '
    . escapeshellarg($outDir) . ' ' . escapeshellarg($docxPath) . ' 2>&1';
exec($cmd, $outputLines, $exitCode);

$pdfPath = preg_replace('/\.docx$/i', '.pdf', $docxPath);
if ($exitCode !== 0 || !file_exists($pdfPath)) {
    @unlink($docxPath);
    respond_error(
        "PDF conversion failed. Make sure LibreOffice is installed on this server and that soffice is at one of "
        . "the expected install paths or on the system PATH. Command output: " . implode(' | ', $outputLines)
    );
}

$stmt = $conn->prepare("SELECT po_number FROM purchase_orders WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$poNumber = $stmt->get_result()->fetch_assoc()['po_number'] ?? "po_{$id}";
$filename = "PO_" . preg_replace('/[^A-Za-z0-9_-]/', '_', $poNumber) . ".pdf";

while (ob_get_level() > 0) { ob_end_clean(); }
header('Content-Description: File Transfer');
header('Content-Type: application/pdf');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($pdfPath));
readfile($pdfPath);

@unlink($docxPath);
@unlink($pdfPath);
exit;
