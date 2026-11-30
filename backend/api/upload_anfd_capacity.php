<?php
/**
 * upload_anfd_capacity.php
 *
 * Uploads an Excel BOM sheet for a given ANFD capacity (e.g. "5kl") and
 * copies over ONLY the rows whose DESCRIPTION already exists in the
 * reference table `anfd_3kl` (allowing for known spelling variants and
 * trailing "(...)" id/size differences), inserting the matched rows into
 * a new (or existing) table `anfd_<capacity>` (e.g. `anfd_5kl`).
 *
 * BOUGHT-OUT ITEMS: rows that are NOT fabricated items (i.e. not in the
 * reference table) but carry a price in the sheet's "BOUGHT PRICE / TOTAL
 * PRICE" column are stored too, in the same table, with that price in the
 * `bought_price` column (NULL for every fabricated row — only bought-out
 * items ever get a bought_price). Their name is the full text from the
 * DESCRIPTION column up to (not including) the QTY column, and QTY is kept.
 * Gear box / main motor / hydraulic motor / stool / mechanical seal and the
 * I-bolt rows are NOT saved (see BOUGHT_EXCLUDED_PATTERNS) — those are
 * priced from their own capacity tables / counted inside Manhole & Discharge
 * Valve.
 *
 * Re-uploading a capacity REPLACES that capacity's rows (it used to append,
 * which duplicated every row on a second upload). Uploading to the 3kl
 * reference table itself is allowed: only its bought-out rows are replaced,
 * the fabricated reference rows are never touched.
 *
 * This file always responds with JSON, even on fatal PHP errors, so the
 * frontend never gets a raw HTML warning/stack-trace instead of a
 * response.
 *
 * Place this file inside: C:\xampp\htdocs\quotation_api\api\
 * (same folder as vendor\, and one level below config\)
 */

// ---------------------------------------------------------------------
// 0. Make sure ANY error becomes clean JSON instead of raw HTML output
// ---------------------------------------------------------------------
ini_set('display_errors', '0');   // never let PHP print raw HTML warnings
error_reporting(E_ALL);
ob_start();                       // catch any stray output (BOM, notices, etc.)

function respond(array $payload, int $httpCode = 200): void
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($httpCode);
    header("Content-Type: application/json");
    echo json_encode($payload);
    exit;
}

set_exception_handler(function (\Throwable $e) {
    respond([
        "success" => false,
        "message" => "Server error: " . $e->getMessage(),
    ], 500);
});

set_error_handler(function ($severity, $message, $file, $line) {
    throw new \ErrorException($message, 0, $severity, $file, $line);
});

register_shutdown_function(function () {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        respond([
            "success" => false,
            "message" => "Fatal error: " . $err['message'],
        ], 500);
    }
});

// ---------------------------------------------------------------------
// 1. CORS / preflight
// ---------------------------------------------------------------------
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// ---------------------------------------------------------------------
// 2. Load dependencies (this file lives in .../api/, vendor is directly
//    inside .../api/vendor/ — so NO "/.." here)
// ---------------------------------------------------------------------
$autoload = __DIR__ . "/vendor/autoload.php";
if (!file_exists($autoload)) {
    respond([
        "success" => false,
        "message" => "vendor/autoload.php not found at $autoload. Run 'composer require \"phpoffice/phpspreadsheet:^1.29\"' inside the api folder.",
    ], 500);
}
require_once $autoload;

$dbConfig = __DIR__ . "/../config/database.php";
if (!file_exists($dbConfig)) {
    respond([
        "success" => false,
        "message" => "config/database.php not found at $dbConfig",
    ], 500);
}
include $dbConfig;

if (!isset($conn) || !($conn instanceof \mysqli)) {
    respond([
        "success" => false,
        "message" => "Database connection (\$conn) was not set up correctly by config/database.php",
    ], 500);
}

use PhpOffice\PhpSpreadsheet\IOFactory;

// ---------------------------------------------------------------------
// 3. Validate inputs
// ---------------------------------------------------------------------
if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
    respond(["success" => false, "message" => "No file uploaded"]);
}

require_once __DIR__ . '/bom_table_naming.php';

$product    = $_POST['product'] ?? '';
$designType = $_POST['design_type'] ?? '';
$variation  = $_POST['variation'] ?? '';
$capacity   = $_POST['capacity'] ?? '';

if (bom_slug($product) === '') {
    respond(["success" => false, "message" => "Equipment (product) not specified"]);
}
if (bom_slug($variation) === '') {
    respond(["success" => false, "message" => "Variation not specified"]);
}
if (preg_replace('/[^a-z0-9_]/', '', strtolower(trim($capacity))) === '') {
    respond(["success" => false, "message" => "Capacity not specified"]);
}

$names = resolveBomTableNames($product, $designType, $variation, $capacity);
$referenceTable = $names['reference'];
$targetTable    = $names['target'];

// Uploading the reference (3kl) sheet itself: its fabricated rows ARE the
// reference, so they are left alone — only its bought-out rows get written.
$boughtOnlyMode = ($targetTable === $referenceTable);

// ---------------------------------------------------------------------
// 4. Matching helpers
// ---------------------------------------------------------------------

/**
 * Known typo / naming variants seen across BOM sheets.
 * Left side  = the variant that may show up in an uploaded sheet.
 * Right side = the canonical form (however it's written in anfd_3kl).
 * Add more pairs here as you discover them — no other code changes needed.
 */
const DESCRIPTION_ALIASES = [
    'CLOTH FIXING PATTA'          => 'CLOTH FIXING PATTI',
    'BOTTOM HEADER VERTIVAL PIPE' => 'BOTTOM HEADER VERTICAL PIPE',
    'BOTTOM SHELL LINING'         => 'BOTTOM SHELL LINNING',
];

/**
 * Bought-out items that must NOT be saved from the sheet. Each is matched
 * against the item's full (long) name, uppercased with whitespace
 * collapsed. Add more patterns here if other rows should be ignored.
 *
 *  - Gear box, main motor, hydraulic motor, stool and double mechanical
 *    seal already have their own price tables keyed by capacity.
 *  - "I bolt for manhole" is already counted inside the Manhole group
 *    (and the discharge-valve I-bolt / hose pipe inside Discharge Valve),
 *    so saving them again would double count.
 *  - TOTAL / LABOUR / PROFIT / GST lines are sheet summary rows, not items.
 *
 * Patterns are anchored on the START of the name on purpose:
 * "POWERPACK [... WITHOUT MOTOR ...]" and "HYDRAULIC POWERPACK OIL" contain
 * the words MOTOR / HYDRAULIC but are real bought-out items and must stay.
 */
const BOUGHT_EXCLUDED_PATTERNS = [
    '/^GEAR\s*BOX\b/',
    '/^(MAIN\s+)?MOTOR\b(?!\s+(MOUNT|STAND|BASE|COVER|SUPPORT))/',
    '/^HYDRAULIC\s+MOTOR\b/',
    '/^STOOL\b(?!\s+(ASSEMBLY|COVER|PAD|SEAL))/',
    '/^(DOUBLE\s+)?(MECHANICAL|MECH\.?)\s+SEAL\b/',
    '/^I[\s\-]*BOLT\b.*\bMANHOLE\b/',
    '/^I[\s\-]*BOLT\b.*\bDISCHARGE\s*VALVE\b/',
    '/^DV\s+HOSE\s+PIPE\b/',
    '/^((SUB|GRAND|NET|FABRICATION)\s*)?TOTAL\b/',
    '/^(LABOU?R|PROFIT|GST|TAX)\b/',
];

/**
 * Normalizes a description for MATCHING purposes only (the original text
 * is still what gets inserted into the database — this is just used to
 * decide whether two descriptions refer to the same item).
 *  - collapses all whitespace (incl. newlines/tabs) to single spaces
 *  - trims and uppercases
 *  - strips a trailing "(...)" block, e.g. "(2250 ID)" / "(2750 ID)",
 *    so items that only differ by a dimension in parentheses still match
 *  - applies the alias table above for known spelling variants
 */
function normalizeForMatch(?string $s): string
{
    $s = (string) $s;
    $s = preg_replace('/\s+/', ' ', $s);
    $s = strtoupper(trim($s));

    // Strip one or more trailing "(...)" blocks, e.g. "FOO (2250 ID)" -> "FOO"
    while (preg_match('/\s*\([^)]*\)\s*$/', $s)) {
        $s = preg_replace('/\s*\([^)]*\)\s*$/', '', $s);
        $s = trim($s);
    }

    if (isset(DESCRIPTION_ALIASES[$s])) {
        $s = DESCRIPTION_ALIASES[$s];
    }

    return $s;
}

function isExcludedBoughtItem(string $longName): bool
{
    $name = strtoupper(trim(preg_replace('/\s+/', ' ', $longName)));
    foreach (BOUGHT_EXCLUDED_PATTERNS as $pattern) {
        if (preg_match($pattern, $name)) {
            return true;
        }
    }
    return false;
}

/** A sheet heading such as "BOUGHT OUT ITEMS" / "BOUGHT ITEM LIST" that starts the bought-out block. */
function isBoughtSectionHeading(string $text): bool
{
    $name = strtoupper(trim(preg_replace('/\s+/', ' ', $text)));
    return $name !== '' && (bool) preg_match('/^BOUGHT\b[A-Z \-:]*$/', $name);
}

/**
 * Parses a money cell. Cells arrive already formatted (e.g. "24,000",
 * "₹ 1,25,000.00", "Rs. 24,000/-"), so is_numeric() alone would miss them
 * and a naive "first digits" regex would turn "24,000" into 24.
 * Returns null when the cell holds no number at all.
 */
function parseMoney($value): ?float
{
    if ($value === null || $value === '') {
        return null;
    }
    if (is_int($value) || is_float($value)) {
        return (float) $value;
    }
    if (is_string($value) && preg_match('/-?\d[\d,]*(?:\.\d+)?/', $value, $m)) {
        return (float) str_replace(',', '', $m[0]);
    }
    return null;
}

/**
 * A bought-out item's name runs across several cells (it is long, so it
 * overflows / merges to the right). Take everything from the DESCRIPTION
 * column up to — but not including — the QTY column.
 */
function boughtLongName(array $row, int $descCol, ?int $qtyCol): string
{
    $end = ($qtyCol !== null && $qtyCol > $descCol) ? $qtyCol - 1 : $descCol;
    $parts = [];
    for ($c = $descCol; $c <= $end; $c++) {
        $cell = $row[$c] ?? null;
        if ($cell === null) {
            continue;
        }
        $text = trim((string) $cell);
        if ($text === '' || (is_numeric($text) && (float) $text === 0.0)) {
            continue; // blank, or a stray 0 from an unused column
        }
        if (!empty($parts) && end($parts) === $text) {
            continue; // same text repeated by a merged range
        }
        $parts[] = $text;
    }
    return trim(preg_replace('/\s+/', ' ', implode(' ', $parts)));
}

// ---------------------------------------------------------------------
// 5. Load reference descriptions (fabricated items only) from anfd_3kl
// ---------------------------------------------------------------------
function tableExists(mysqli $conn, string $table): bool
{
    $res = $conn->query("SHOW TABLES LIKE '" . $conn->real_escape_string($table) . "'");
    return $res && $res->num_rows > 0;
}

function ensureWeightColumn(mysqli $conn, string $table): void
{
    $check = $conn->query("SHOW COLUMNS FROM `$table` LIKE 'weight'");
    if ($check && $check->num_rows === 0) {
        $conn->query("ALTER TABLE `$table` ADD COLUMN weight DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER description");
    }
}

/**
 * `bought_price` is NULL for every fabricated row and holds the sheet's
 * BOUGHT PRICE only for bought-out rows — so "bought_price IS NOT NULL"
 * is what identifies a bought-out item. (A bought-out item with a blank
 * price is saved as 0, still not NULL.)
 */
function ensureBoughtPriceColumn(mysqli $conn, string $table): void
{
    $check = $conn->query("SHOW COLUMNS FROM `$table` LIKE 'bought_price'");
    if ($check && $check->num_rows === 0) {
        if (!$conn->query("ALTER TABLE `$table` ADD COLUMN bought_price DECIMAL(14,2) NULL DEFAULT NULL")) {
            throw new \RuntimeException("Could not add bought_price column to '$table': " . $conn->error);
        }
    }
}

/** Bought-out names are long — make sure the description column can hold them. */
function ensureDescriptionLength(mysqli $conn, string $table, int $minLength = 500): void
{
    $check = $conn->query("SHOW COLUMNS FROM `$table` LIKE 'description'");
    $col = $check ? $check->fetch_assoc() : null;
    if (!$col) {
        return;
    }
    if (preg_match('/^varchar\((\d+)\)/i', (string) $col['Type'], $m) && (int) $m[1] < $minLength) {
        $nullSql = (strtoupper((string) $col['Null']) === 'YES') ? 'NULL' : 'NOT NULL';
        $conn->query("ALTER TABLE `$table` MODIFY description VARCHAR($minLength) $nullSql");
    }
}

if (!tableExists($conn, $referenceTable)) {
    respond([
        "success" => false,
        "message" => "Reference table '$referenceTable' doesn't exist yet. For a new "
            . "equipment/design/variation combination, first create and populate that "
            . "3kl reference table (same structure as anfd_3kl) before uploading other "
            . "capacities for it.",
    ]);
}

ensureWeightColumn($conn, $referenceTable);
ensureBoughtPriceColumn($conn, $referenceTable);
ensureDescriptionLength($conn, $referenceTable);

// Fabricated reference items only — bought-out rows previously saved into
// the reference table must not count as "known fabricated items", or the
// same bought-out name in another capacity's sheet would be filed as
// fabricated instead of bought-out.
$refResult = $conn->query("SELECT description FROM `$referenceTable` WHERE bought_price IS NULL");
if (!$refResult) {
    respond(["success" => false, "message" => "Could not read reference table '$referenceTable': " . $conn->error]);
}

$referenceNames = [];
while ($row = $refResult->fetch_assoc()) {
    $key = normalizeForMatch($row['description']);
    if ($key !== '') {
        $referenceNames[$key] = true;
    }
}

if (empty($referenceNames)) {
    respond(["success" => false, "message" => "Reference table '$referenceTable' has no items to match against"]);
}

// ---------------------------------------------------------------------
// 6. Read the uploaded Excel file
// ---------------------------------------------------------------------
try {
    $spreadsheet = IOFactory::load($_FILES['file']['tmp_name']);
} catch (\Throwable $e) {
    respond(["success" => false, "message" => "Could not read Excel file: " . $e->getMessage()]);
}

// If the item data is not on the first sheet in your files, change the index below.
$sheet = $spreadsheet->getSheet(0);
$rows  = $sheet->toArray(null, true, true, false);

// ---------------------------------------------------------------------
// 7. Find the header row dynamically (row containing a Description cell)
// ---------------------------------------------------------------------
$headerRowIndex = null;

foreach ($rows as $i => $row) {
    foreach ($row as $cell) {
        $norm = normalizeForMatch((string) $cell);
        if ($norm === "DESCRIPTION" || $norm === "DISCRIPTION") {
            $headerRowIndex = $i;
            break 2;
        }
    }
}

if ($headerRowIndex === null) {
    respond(["success" => false, "message" => "Could not find a header row with a Description column"]);
}

// ---------------------------------------------------------------------
// 8. Map header labels (normalized) -> column index in this file
// ---------------------------------------------------------------------
$headerRow  = $rows[$headerRowIndex];
$colMap     = [];
$thkDiaSeen = 0; // some sheets list "THK/ DIA" twice: 1st = material type, 2nd = numeric thickness

// Strips EVERYTHING except letters/digits, for matching the three WT
// columns regardless of spacing/newline/parenthesis differences between
// sheets — "SS316 WT (Kg)", "SS316\nWT (Kg)", "SS 316 WT(KG)" all become
// the same "SS316WTKG" key.
function compactKey(string $s): string
{
    return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $s));
}

function numericCell($value, float $default = 0.0): float
{
    if (is_numeric($value)) {
        return (float) $value;
    }
    if (is_string($value) && preg_match('/-?\d+(?:\.\d+)?/', $value, $matches)) {
        return (float) $matches[0];
    }
    return $default;
}

foreach ($headerRow as $colIndex => $cell) {
    $norm = normalizeForMatch((string) $cell);
    $compact = compactKey((string) $cell);

    if ($compact === 'SS316WTKG') {
        $colMap['wt_ss316'] = $colIndex;
        continue;
    }
    if ($compact === 'SS304WTKG') {
        $colMap['wt_ss304'] = $colIndex;
        continue;
    }
    if ($compact === 'IS2062WTKG') {
        $colMap['wt_is2062'] = $colIndex;
        continue;
    }

    // "BOUGHT PRICE/ TOTAL PRICE" (any spacing / line-break variant).
    if (!isset($colMap['bought_price']) && (strpos($compact, 'BOUGHT') !== false || $compact === 'TOTALPRICE')) {
        $colMap['bought_price'] = $colIndex;
        continue;
    }

    switch ($norm) {
        case "DESCRIPTION":
        case "DISCRIPTION":
            $colMap['description'] = $colIndex;
            break;
        case "MOC":
            $colMap['moc'] = $colIndex;
            break;
        case "THK/ DIA":
        case "THK/DIA":
            $thkDiaSeen++;
            if ($thkDiaSeen === 1) {
                $colMap['material_type'] = $colIndex;
            } else {
                $colMap['thickness'] = $colIndex;
            }
            break;
        case "MATERIAL_TYPE":
        case "MATERIAL TYPE":
            $colMap['material_type'] = $colIndex;
            break;
        case "THICKNESS":
            $colMap['thickness'] = $colIndex;
            break;
        case "WIDTH/ ID":
        case "WIDTH/ID":
        case "WIDTH / ID":
            $colMap['width_id'] = $colIndex;
            break;
        case "LENGTH (C.F.)":
        case "LENGTH/ (C.F.)":
        case "LENGTH / CF":
        case "LENGTH":
        case "LENGTH CF":
        case "LENGTH C.F.":
        case "LENGTH (CF)":
        case "LENGTH/CF":
            $colMap['length_cf'] = $colIndex;
            break;
        case "QTY.":
        case "QTY":
            $colMap['qty'] = $colIndex;
            break;
        case "SIZE":
            $colMap['size'] = $colIndex;
            break;
        case "SCHEDULE":
            $colMap['schedule'] = $colIndex;
            break;
    }
}

if (!isset($colMap['description'])) {
    respond(["success" => false, "message" => "Description column not found in uploaded file"]);
}

$warnings = [];
$canReadBought = isset($colMap['bought_price']);
if (!$canReadBought) {
    $warnings[] = "No 'BOUGHT PRICE / TOTAL PRICE' column found in the sheet — bought-out items were not saved.";
}
if ($canReadBought && !isset($colMap['qty'])) {
    $warnings[] = "No QTY column found — bought-out items were saved with qty 1 and their name was taken from the Description cell only.";
}

// ---------------------------------------------------------------------
// 9. Ensure the target table exists (same structure as anfd_3kl), and
//    that it has the `weight` + `bought_price` columns.
// ---------------------------------------------------------------------
if (!$boughtOnlyMode) {
    $conn->query("CREATE TABLE IF NOT EXISTS `$targetTable` LIKE `$referenceTable`");
    ensureWeightColumn($conn, $targetTable);
    ensureBoughtPriceColumn($conn, $targetTable);
    ensureDescriptionLength($conn, $targetTable);
}

// ---------------------------------------------------------------------
// 10. Filter + insert rows
// ---------------------------------------------------------------------
$stmt = $conn->prepare(
    "INSERT INTO `$targetTable`
        (description, moc, material_type, thickness, width_id, length_cf, qty, size, schedule, weight)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
if (!$stmt) {
    respond(["success" => false, "message" => "Prepare failed: " . $conn->error]);
}

$boughtStmt = $conn->prepare(
    "INSERT INTO `$targetTable`
        (description, moc, material_type, thickness, width_id, length_cf, qty, size, schedule, weight, bought_price)
     VALUES (?, '', '', 0, 0, 0, ?, '', '', 0, ?)"
);
if (!$boughtStmt) {
    respond(["success" => false, "message" => "Prepare failed (bought-out): " . $conn->error]);
}

$inserted        = 0;
$boughtInserted  = 0;
$skipped         = 0;
$excluded        = 0;
$referenceKept   = 0;
$skippedSamples  = [];
$excludedSamples = [];
$boughtSamples   = [];
$weightSamples   = []; // diagnostic: shows which MOC/column produced each item's weight
$inBoughtSection = false;

$descCol = $colMap['description'];
$qtyCol  = $colMap['qty'] ?? null;

// Replace, don't append: wipe this capacity's old rows right before the new
// ones go in (rolled back if anything throws). In bought-only mode only the
// previously saved bought-out rows are wiped.
$conn->begin_transaction();
try {
    $clearSql = $boughtOnlyMode
        ? "DELETE FROM `$targetTable` WHERE bought_price IS NOT NULL"
        : "DELETE FROM `$targetTable`";
    if (!$conn->query($clearSql)) {
        throw new \RuntimeException("Could not clear old rows from '$targetTable': " . $conn->error);
    }

    for ($i = $headerRowIndex + 1; $i < count($rows); $i++) {
        $row = $rows[$i];

        $descriptionRaw = isset($row[$descCol]) ? (string) $row[$descCol] : "";
        $description    = trim($descriptionRaw);
        if ($description === "") {
            continue; // blank row
        }

        // A "BOUGHT OUT ITEMS" style heading switches on the bought-out block.
        if (isBoughtSectionHeading($description)) {
            $inBoughtSection = true;
            continue;
        }

        $key = normalizeForMatch($description);

        // -------- Fabricated item (known from the reference table) --------
        if (isset($referenceNames[$key])) {
            if ($boughtOnlyMode) {
                $referenceKept++; // the reference rows already exist — leave them alone
                continue;
            }

            $moc              = isset($colMap['moc']) ? trim((string) ($row[$colMap['moc']] ?? '')) : null;
            $materialTypeRaw  = isset($colMap['material_type']) ? trim((string) ($row[$colMap['material_type']] ?? '')) : '';

            // Raw cell values for the thickness / width-id columns, as given
            $thicknessCell = isset($colMap['thickness']) ? ($row[$colMap['thickness']] ?? null) : null;
            $widthIdCell   = isset($colMap['width_id']) ? ($row[$colMap['width_id']] ?? null) : null;
            $sizeCell      = isset($colMap['size']) ? trim((string) ($row[$colMap['size']] ?? '')) : '';
            $scheduleCell  = isset($colMap['schedule']) ? trim((string) ($row[$colMap['schedule']] ?? '')) : '';

            $isPipe = (stripos($materialTypeRaw, 'PIPE') !== false);

            if ($isPipe) {
                // Determine the correct material_type text
                if (stripos($description, 'LEG PIPE') !== false) {
                    $materialType = 'PIPE ERW';
                } elseif (stripos($materialTypeRaw, 'SEAMLESS') !== false) {
                    $materialType = 'PIPE SEAMLESS';
                } elseif (stripos($materialTypeRaw, 'ERW') !== false) {
                    $materialType = 'PIPE ERW';
                } else {
                    $materialType = 'PIPE SEAMLESS'; // default for a generic "PIPE" entry
                }

                // For pipe rows: THK/DIA column's value -> schedule, WIDTH/ID column's value -> size
                $schedule  = trim((string) $thicknessCell);
                $size      = trim((string) $widthIdCell);
                $thickness = 0;
                $widthId   = 0;
            } else {
                $materialType = $materialTypeRaw;
                $thickness    = is_numeric($thicknessCell) ? (float) $thicknessCell : 0;
                $widthId      = is_numeric($widthIdCell) ? (float) $widthIdCell : 0;
                $size         = $sizeCell;
                $schedule     = $scheduleCell;
            }

            $lengthCf = isset($colMap['length_cf']) ? numericCell($row[$colMap['length_cf']] ?? null) : 0;
            $qty      = isset($colMap['qty']) ? (int) numericCell($row[$colMap['qty']] ?? null, 1) : 1;

            // Weight: pull directly from whichever of the SS316/SS304/IS2062
            // "WT (Kg)" columns matches this row's own MOC — the estimator has
            // already worked out the real weight for this specific item at this
            // specific capacity, which is far more reliable than re-deriving it
            // from a guessed dimensional formula.
            $mocCompact = compactKey((string) $moc);
            $weight = 0.0;
            $weightSource = 'none (MOC did not match a WT column, or cell was blank)';
            if ($mocCompact === 'SS316' && isset($colMap['wt_ss316'])) {
                $cell = $row[$colMap['wt_ss316']] ?? null;
                if (is_numeric($cell)) { $weight = (float) $cell; $weightSource = 'SS316 WT (Kg) column'; }
            } elseif ($mocCompact === 'SS304' && isset($colMap['wt_ss304'])) {
                $cell = $row[$colMap['wt_ss304']] ?? null;
                if (is_numeric($cell)) { $weight = (float) $cell; $weightSource = 'SS304 WT (Kg) column'; }
            } elseif ($mocCompact === 'IS2062' && isset($colMap['wt_is2062'])) {
                $cell = $row[$colMap['wt_is2062']] ?? null;
                if (is_numeric($cell)) { $weight = (float) $cell; $weightSource = 'IS2062 WT (Kg) column'; }
            }
            if (count($weightSamples) < 15) {
                $weightSamples[] = "$description ($moc) -> $weight kg [$weightSource]";
            }

            $stmt->bind_param(
                "sssdddissd",
                $description, $moc, $materialType, $thickness, $widthId, $lengthCf, $qty, $size, $schedule, $weight
            );

            if ($stmt->execute()) {
                $inserted++;
            } else {
                $skipped++;
                if (count($skippedSamples) < 15) {
                    $skippedSamples[] = $description . " (insert failed: " . $stmt->error . ")";
                }
            }
            continue;
        }

        // -------- Not a fabricated item: is it a bought-out item? --------
        $longName = $canReadBought ? boughtLongName($row, $descCol, $qtyCol) : $description;
        if ($longName === '') {
            $longName = $description;
        }

        if (isExcludedBoughtItem($longName)) {
            $excluded++;
            if (count($excludedSamples) < 15) {
                $excludedSamples[] = $longName;
            }
            continue;
        }

        $price    = $canReadBought ? parseMoney($row[$colMap['bought_price']] ?? null) : null;
        $hasPrice = ($price !== null && $price > 0);

        // A row carrying a fabrication MOC (SS316 / SS304 / IS2062) is a
        // fabricated line the reference doesn't know — not a bought-out item,
        // unless it sits under an explicit "BOUGHT OUT" heading.
        $mocText    = isset($colMap['moc']) ? compactKey((string) ($row[$colMap['moc']] ?? '')) : '';
        $hasFabMoc  = in_array($mocText, ['SS316', 'SS304', 'IS2062'], true);

        $isBought = $canReadBought && ($inBoughtSection || ($hasPrice && !$hasFabMoc));
        if (!$isBought) {
            $skipped++;
            if (count($skippedSamples) < 15) {
                $skippedSamples[] = $description;
            }
            continue; // neither a known fabricated item nor a bought-out item -> skip silently
        }

        $boughtQty   = $qtyCol !== null ? (int) numericCell($row[$qtyCol] ?? null, 1) : 1;
        if ($boughtQty < 1) {
            $boughtQty = 1;
        }
        $boughtPrice = $hasPrice ? $price : 0.0;

        $boughtStmt->bind_param("sid", $longName, $boughtQty, $boughtPrice);
        if ($boughtStmt->execute()) {
            $boughtInserted++;
            if (count($boughtSamples) < 30) {
                $boughtSamples[] = "$longName | qty $boughtQty | price $boughtPrice";
            }
        } else {
            $skipped++;
            if (count($skippedSamples) < 15) {
                $skippedSamples[] = $longName . " (bought-out insert failed: " . $boughtStmt->error . ")";
            }
        }
    }

    $conn->commit();
} catch (\Throwable $e) {
    $conn->rollback();
    respond(["success" => false, "message" => "Upload failed, nothing was changed: " . $e->getMessage()], 500);
}

if ($canReadBought && $boughtInserted === 0) {
    $warnings[] = "No bought-out items were found in the sheet. A row is treated as bought-out when it is not a known "
        . "fabricated item, has a number in the BOUGHT PRICE / TOTAL PRICE column and no SS316/SS304/IS2062 MOC "
        . "(or it sits under a 'BOUGHT OUT ITEMS' heading row).";
}

respond([
    "success"          => true,
    "table"            => $targetTable,
    "mode"             => $boughtOnlyMode ? "bought_only" : "full",
    "inserted"         => $inserted,
    "bought_inserted"  => $boughtInserted,
    "excluded"         => $excluded,
    "reference_rows_ignored" => $referenceKept,
    "skipped"          => $skipped,
    "warnings"         => $warnings,
    "bought_samples"   => $boughtSamples,   // what was saved as bought-out (name | qty | price)
    "excluded_samples" => $excludedSamples, // bought-out rows deliberately not saved
    "skipped_samples"  => $skippedSamples,  // remove this key later once you trust the matching
    "weight_samples"   => $weightSamples,   // shows which WT column supplied each item's weight — remove once trusted
]);
