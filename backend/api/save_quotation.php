<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");
$data = json_decode(file_get_contents("php://input"), true);

if (!$data) {
    echo json_encode([
        "success" => false,
        "message" => "No data received"
    ]);
    exit;
}

file_put_contents(
    "save_log.txt",
    date('Y-m-d H:i:s') . " Save called\n",
    FILE_APPEND
);
include("../config/database.php");
require_once __DIR__ . '/erp_v2_common.php';
quotation_ensure_po_date($conn);

// --------------------------------------------------------------------
// Quotation No. / PI No. — computed HERE, authoritatively, from the
// database itself, instead of trusting whatever number the browser sent.
//
// The frontend still shows a live preview number while you fill the form
// (so the field isn't blank), but that preview can go stale — a browser
// cache serving an old JS bundle, or an in-progress draft stashed in
// sessionStorage from before a numbering fix was deployed — and none of
// that can be fully ruled out from the client side. Recomputing fresh
// against the real rows at the moment of INSERT means the number that
// actually gets saved is always correct regardless of what the browser
// happened to send.
//
// Indian FY: 1 April – 31 March. Formats:
//   Quotation No. "RAJ/26-27/144"        (short FY, sequence at the end)
//   PI No.        "PI-003/2026-2027"     (sequence right after "PI-", long FY)
// --------------------------------------------------------------------

function financialYearStartYear(): int {
    $month = (int) date('n'); // 1 (Jan) .. 12 (Dec)
    $year = (int) date('Y');
    return $month >= 4 ? $year : $year - 1; // April = start of FY
}

function financialYearShort(): string {
    $start = financialYearStartYear();
    return substr((string)$start, -2) . '-' . substr((string)($start + 1), -2);
}

function financialYearLong(): string {
    $start = financialYearStartYear();
    return "$start-" . ($start + 1);
}

function nextQuotationNo(mysqli $conn): string {
    $short = financialYearShort();
    $prefix = "RAJ/$short/";
    $stmt = $conn->prepare("SELECT quotation_no FROM quotation_anfd WHERE quotation_no LIKE ?");
    $likeParam = $prefix . '%';
    $stmt->bind_param("s", $likeParam);
    $stmt->execute();
    $result = $stmt->get_result();

    $max = 0;
    $pattern = '/^' . preg_quote($prefix, '/') . '(\d+)$/';
    while ($row = $result->fetch_assoc()) {
        if (preg_match($pattern, trim((string)$row['quotation_no']), $m)) {
            $max = max($max, (int)$m[1]);
        }
    }
    return $prefix . ($max + 1);
}

// `id` present + a real positive int => update that existing quotation
// (the "Save Quotation" button while editing). Absent/0 => insert a new
// row (a brand-new quotation, or "Save as New Quotation" from edit mode).
$id = isset($data["id"]) ? (int)$data["id"] : 0;
$isUpdate = $id > 0;

if ($isUpdate) {
    // Editing an existing quotation keeps its already-assigned numbers.
    $quotationNoToSave = $data["quotation_no"] ?? '';
} else {
    // New quotation (including "Save as New Quotation") — always assign
    // fresh numbers from the database, ignoring whatever the browser sent.
    $quotationNoToSave = nextQuotationNo($conn);
    // Quotations no longer carry a PI number (the Proforma Invoice module numbers its own). The old column is kept
    // so previously saved quotations keep their value, and new rows simply store ''.
}

// meta is a free-form JSON blob (manhole bolt spec, seal price, labour
// override, profit %, fixed items, etc.) — see models.ts QuotationPayload.meta.
$metaJson = isset($data["meta"]) ? json_encode($data["meta"]) : null;
$poNumber = $data["po_number"] ?? '';
// PO date: when the client's PO was received. Optional; "" / invalid => stored as NULL.
$poDateRaw = trim((string)($data["po_date"] ?? ''));
$poDate = (preg_match('/^\d{4}-\d{2}-\d{2}$/', $poDateRaw) && strtotime($poDateRaw) !== false) ? $poDateRaw : null;

// Each header column paired with its bind type ('s'/'d'/'i') and value,
// IN THE SAME ORDER the SQL lists them. Building the type string from this
// array (instead of hand-typing e.g. "ssssssssssssdsdsddddddddsi") is the
// whole fix here: a previous hand-counted version of this file had the
// wrong number/order of type letters, which either silently coerced string
// columns to numbers (motor_name "5 HP" was saved as "5", gearbox_name
// "G1" was saved as "0") or — on UPDATE, where the mismatch also changed
// the total placeholder count — threw a fatal
// "ArgumentCountError: The number of elements in the type definition
// string must match the number of bind variables" and silently discarded
// the whole save. Confirmed against a live test DB before shipping this.
$headerFields = [
    ['s', $quotationNoToSave],
    ['s', $poNumber],
    ['s', $poDate],
    ['s', $data["quotation_date"]],
    ['s', $data["product"]],
    ['s', $data["design_type"]],
    ['s', $data["variation"]],
    ['s', $data["capacity"]],

    ['s', $data["client_name"]],
    ['s', $data["client_location"]],
    ['s', $data["client_phone"]],
    ['s', $data["client_email"]],

    ['s', $data["motor_name"]],
    ['d', $data["motor_price"]],

    ['s', $data["gearbox_name"]],
    ['d', $data["gearbox_price"]],

    ['d', $data["stool_price"]],

    ['d', $data["ss316_rate"]],
    ['d', $data["ss304_rate"]],
    ['d', $data["is2062_rate"]],

    ['d', $data["dv_total"]],
    ['d', $data["manhole_total"]],
    ['d', $data["leg_total"]],
    ['d', $data["shell_total"]],
    ['d', $data["grand_total"]],

    ['s', $metaJson],
];

function bindAll(mysqli_stmt $stmt, array $fields): void {
    $types = '';
    $values = [];
    foreach ($fields as [$type, $value]) {
        $types .= $type;
        $values[] = $value;
    }
    $stmt->bind_param($types, ...$values);
}

$conn->begin_transaction();

try {
    if ($isUpdate) {
        $sql = "UPDATE quotation_anfd SET
            quotation_no=?, po_number=?, po_date=?, quotation_date=?, product=?, design_type=?, variation=?, capacity=?,
            client_name=?, client_location=?, client_phone=?, client_email=?,
            motor_name=?, motor_price=?,
            gearbox_name=?, gearbox_price=?,
            stool_price=?,
            ss316_rate=?, ss304_rate=?, is2062_rate=?,
            dv_total=?, manhole_total=?, leg_total=?, shell_total=?, grand_total=?,
            meta=?
        WHERE id=?";

        $stmt = $conn->prepare($sql);
        bindAll($stmt, [...$headerFields, ['i', $id]]);
        $stmt->execute();
        $quotation_id = $id;

        // Replace the line items wholesale rather than diffing — simpler
        // and matches how the frontend always sends the full current set.
        $del = $conn->prepare("DELETE FROM quotation_anfd_items WHERE quotation_id = ?");
        $del->bind_param("i", $quotation_id);
        $del->execute();
        $del->close();
    } else {
        $sql = "INSERT INTO quotation_anfd
(
quotation_no, pi_number, po_number, po_date, quotation_date, product, design_type, variation, capacity,
client_name, client_location, client_phone, client_email,
motor_name, motor_price,
gearbox_name, gearbox_price,
stool_price,
ss316_rate, ss304_rate, is2062_rate,
dv_total, manhole_total, leg_total, shell_total, grand_total,
meta
)
VALUES (?,'',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";

        $stmt = $conn->prepare($sql);
        bindAll($stmt, $headerFields);
        $stmt->execute();
        $quotation_id = $conn->insert_id;
    }

    $itemSql = "INSERT INTO quotation_anfd_items
(
quotation_id, description, moc, material_type, thickness, weight, qty, rate, amount, item_group
)
VALUES (?,?,?,?,?,?,?,?,?,?)";

    $itemStmt = $conn->prepare($itemSql);

    foreach ($data["items"] as $item) {
        $group = $item["group"] ?? "BOM";
        bindAll($itemStmt, [
            ['i', $quotation_id],
            ['s', $item["description"]],
            ['s', $item["moc"]],
            ['s', $item["material_type"]],
            ['d', $item["thickness"]],
            ['d', $item["weight"]],
            ['d', $item["qty"]],
            ['d', $item["rate"]],
            ['d', $item["amount"]],
            ['s', $group],
        ]);
        $itemStmt->execute();
    }

    $conn->commit();

    echo json_encode([
        "success" => true,
        "quotation_id" => $quotation_id,
        "quotation_no" => $quotationNoToSave,
        "pi_number" => "",
    ]);
    erp_log_activity($conn, $isUpdate ? 'updated' : 'created', 'quotation', (int)$quotation_id, "Quotation $quotationNoToSave — " . ($data["client_name"] ?? ''));
} catch (Exception $e) {
    $conn->rollback();
    echo json_encode([
        "success" => false,
        "message" => $e->getMessage()
    ]);
}