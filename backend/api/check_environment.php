<?php
// One-off diagnostic — open this file directly in a browser
// (http://localhost/quotation_api/api/check_environment.php) to see
// exactly what's missing before generate_quotation_docx.php (or anything
// else under vendor/) will run. Safe to delete once everything passes.

header('Content-Type: text/plain');

echo "PHP version: " . PHP_VERSION . "\n";
echo "PHPWord requires PHP >= 8.0.30 (or ^7.1). ";
echo (version_compare(PHP_VERSION, '8.0.30', '>=') || version_compare(PHP_VERSION, '8.0.0', '<'))
    ? "OK\n" : "*** TOO OLD — switch PHP version in XAMPP's Config > PHP, or via xampp-control ***\n";

echo "\nRequired extensions:\n";
foreach (['dom', 'gd', 'xml', 'zip', 'mbstring', 'zlib', 'mysqli'] as $ext) {
    echo "  $ext: " . (extension_loaded($ext) ? "loaded" : "*** MISSING — enable in php.ini and restart Apache ***") . "\n";
}

echo "\nvendor/autoload.php: ";
$autoload = __DIR__ . '/vendor/autoload.php';
echo file_exists($autoload) ? "found at $autoload\n" : "*** NOT FOUND at $autoload ***\n";

if (file_exists($autoload)) {
    try {
        require_once $autoload;
        echo "Autoload: loaded OK\n";
        echo "PhpOffice\\PhpWord\\TemplateProcessor class: ";
        echo class_exists('PhpOffice\\PhpWord\\TemplateProcessor') ? "found\n" : "*** NOT FOUND ***\n";
    } catch (\Throwable $e) {
        echo "Autoload: *** THREW AN ERROR ***\n" . $e->getMessage() . "\n";
    }
}

echo "\ntemplates/quotation_template.docx: ";
$tpl = __DIR__ . '/../templates/quotation_template.docx';
echo file_exists($tpl) ? "found\n" : "*** NOT FOUND at $tpl ***\n";

echo "\nconfig/database.php: ";
$db = __DIR__ . '/../config/database.php';
echo file_exists($db) ? "found\n" : "*** NOT FOUND at $db ***\n";
