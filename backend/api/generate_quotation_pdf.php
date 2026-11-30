<?php
// Fills quotation_template.docx (via the shared builder) then converts the
// result to a real PDF and streams it back — so "Download PDF" produces an
// actual PDF matching the Word document's layout, instead of relying on
// the browser's print-to-PDF rendering of the on-screen HTML preview.
//
// REQUIRES LibreOffice to be installed on this machine (used headless, as
// a document converter — no UI involved). PHPWord's own built-in PDF
// writer was NOT used here because this template uses absolutely-
// positioned text boxes for layout, which PHPWord's PDF renderers
// (mPDF/TCPDF/DomPDF) do not reliably reproduce; LibreOffice's converter
// renders it the same way Word itself would.
//
// Install LibreOffice (free): https://www.libreoffice.org/download/download/
// Default Windows install path is auto-detected below; if you installed
// it elsewhere, add that path to $possiblePaths.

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

// --- Locate soffice (LibreOffice) ---
function findSofficeBinary(): ?string
{
    $isWindows = stripos(PHP_OS, 'WIN') === 0;
    $candidates = $isWindows
        ? [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
        ]
        : [
            '/usr/bin/soffice',
            '/usr/bin/libreoffice',
            '/opt/libreoffice/program/soffice',
        ];
    foreach ($candidates as $path) {
        if (file_exists($path)) {
            return $path;
        }
    }
    // Fall back to whatever is on PATH.
    return $isWindows ? 'soffice.exe' : 'soffice';
}

$soffice = findSofficeBinary();
$outDir = sys_get_temp_dir();

$cmd = escapeshellarg($soffice) . ' --headless --norestore --convert-to pdf --outdir '
    . escapeshellarg($outDir) . ' ' . escapeshellarg($docxPath) . ' 2>&1';

exec($cmd, $outputLines, $exitCode);

$pdfPath = preg_replace('/\.docx$/i', '.pdf', $docxPath);

if ($exitCode !== 0 || !file_exists($pdfPath)) {
    unlink($docxPath);
    respond_error(
        "PDF conversion failed. Make sure LibreOffice is installed on this server "
        . "(https://www.libreoffice.org/download/download/) and that 'soffice.exe' "
        . "is at one of the expected install paths or on the system PATH. "
        . "Command output: " . implode(' | ', $outputLines)
    );
}

// Re-derive a friendly filename.
$stmt = $conn->prepare("SELECT quotation_no FROM quotation_anfd WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$quotationNo = $stmt->get_result()->fetch_assoc()['quotation_no'] ?? "quotation_{$id}";
$safeQuotationNo = preg_replace('/[^A-Za-z0-9_-]/', '_', $quotationNo);
$filename = "Quotation_{$safeQuotationNo}.pdf";

while (ob_get_level() > 0) {
    ob_end_clean();
}

header('Content-Description: File Transfer');
header('Content-Type: application/pdf');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($pdfPath));
readfile($pdfPath);

unlink($docxPath);
unlink($pdfPath);
exit;
