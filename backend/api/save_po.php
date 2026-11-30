<?php
// POST save_po.php   (JSON body)
//   { id?, company_id? (company_list row; found by name when omitted), po_date: "YYYY-MM-DD", qt_ref_no, qt_ref_date: "YYYY-MM-DD"|"", vendor_text,
//     payment_terms, delivery, items: [ { description, qty, unit, rate } ] }
// -> { success: true, id, po_number }
//
// * No id  => new PO; the PO number (RAJ/26-27/001 …) is assigned HERE, from the database.
// * With id => updates that PO and keeps its number.
// Amounts, Total Basic, GST @ 18 % and Total with GST are always recalculated here,
// so what is stored never depends on the browser's arithmetic.
require_once __DIR__ . '/po_common.php';
po_boot('POST, OPTIONS');
include __DIR__ . '/../config/database.php';
require_once __DIR__ . '/erp_v2_common.php';
po_strict_mysqli();
po_ensure_tables($conn);

const PO_GST_PERCENT = 18;

$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) po_json(["success" => false, "message" => "No data received"], 400);

$poDate = po_clean_date($data['po_date'] ?? '') ?? date('Y-m-d');
$qtRefDate = po_clean_date($data['qt_ref_date'] ?? '');
$qtRefNo = trim((string) ($data['qt_ref_no'] ?? ''));
$vendor = trim((string) ($data['vendor_text'] ?? ''));
$paymentTerms = trim((string) ($data['payment_terms'] ?? ''));
$delivery = trim((string) ($data['delivery'] ?? ''));

$companyId = po_resolve_company(po_company_names($conn), (int) ($data['company_id'] ?? 0), $vendor);
$companyIdOrNull = $companyId > 0 ? $companyId : null;

if ($vendor === '') po_json(["success" => false, "message" => "Enter the company name and address (M/s.)"], 400);

// Keep only real rows (a description is required); Sr. No. is simply the row order.
$items = [];
$totalBasic = 0.0;
foreach ((array) ($data['items'] ?? []) as $row) {
    $desc = trim((string) ($row['description'] ?? ''));
    if ($desc === '') continue;
    $qty = max(0.0, (float) ($row['qty'] ?? 0));
    $rate = max(0.0, (float) ($row['rate'] ?? 0));
    $amount = round($qty * $rate, 2);
    $totalBasic += $amount;
    $items[] = ['description' => $desc, 'qty' => $qty, 'unit' => trim((string) ($row['unit'] ?? '')), 'rate' => $rate, 'amount' => $amount];
}
if (count($items) === 0) po_json(["success" => false, "message" => "Add at least one item with a description"], 400);

$totalBasic = round($totalBasic, 2);
$gstAmount = round($totalBasic * PO_GST_PERCENT / 100, 2);
$totalWithGst = round($totalBasic + $gstAmount, 2);

function po_insert_items(mysqli $conn, int $poId, array $items): void
{
    $stmt = $conn->prepare("INSERT INTO purchase_order_items (po_id, sr_no, description, qty, unit, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?)");
    foreach ($items as $i => $it) {
        $sr = $i + 1;
        $stmt->bind_param("iisdsdd", $poId, $sr, $it['description'], $it['qty'], $it['unit'], $it['rate'], $it['amount']);
        $stmt->execute();
    }
    $stmt->close();
}

$id = isset($data['id']) ? (int) $data['id'] : 0;
$gstPct = (float) PO_GST_PERCENT;

try {
    $conn->begin_transaction();

    if ($id > 0) {
        $stmt = $conn->prepare("SELECT po_number FROM purchase_orders WHERE id = ?");
        $stmt->bind_param("i", $id);
        $stmt->execute();
        $existing = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$existing) { $conn->rollback(); po_json(["success" => false, "message" => "Purchase order not found"], 404); }
        $poNumber = $existing['po_number'];

        $stmt = $conn->prepare("UPDATE purchase_orders SET po_date=?, qt_ref_no=?, qt_ref_date=?, vendor_text=?, company_id=?, payment_terms=?, delivery=?,
                                total_basic=?, gst_percent=?, gst_amount=?, total_with_gst=? WHERE id=?");
        $stmt->bind_param("ssssissddddi", $poDate, $qtRefNo, $qtRefDate, $vendor, $companyIdOrNull, $paymentTerms, $delivery, $totalBasic, $gstPct, $gstAmount, $totalWithGst, $id);
        $stmt->execute();
        $stmt->close();

        $stmt = $conn->prepare("DELETE FROM purchase_order_items WHERE po_id = ?");
        $stmt->bind_param("i", $id);
        $stmt->execute();
        $stmt->close();
        po_insert_items($conn, $id, $items);
    } else {
        // New PO: take the next number; if someone else grabbed it a moment ago the UNIQUE key
        // rejects the insert (errno 1062) and we simply ask for the next free one again.
        $poNumber = '';
        $newId = 0;
        for ($attempt = 0; $attempt < 8; $attempt++) {
            $poNumber = po_next_number($conn);
            try {
                $stmt = $conn->prepare("INSERT INTO purchase_orders (po_number, po_date, qt_ref_no, qt_ref_date, vendor_text, company_id, payment_terms, delivery,
                                        total_basic, gst_percent, gst_amount, total_with_gst) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $stmt->bind_param("sssssissdddd", $poNumber, $poDate, $qtRefNo, $qtRefDate, $vendor, $companyIdOrNull, $paymentTerms, $delivery, $totalBasic, $gstPct, $gstAmount, $totalWithGst);
                $stmt->execute();
                $newId = (int) $conn->insert_id;
                $stmt->close();
                break;
            } catch (\mysqli_sql_exception $e) {
                if ((int) $e->getCode() !== 1062) throw $e;
                // duplicate PO number -> loop and recompute
            }
        }
        if ($newId <= 0) throw new \RuntimeException("Could not allocate a PO number, please try again");
        $id = $newId;
        po_insert_items($conn, $id, $items);
    }

    $conn->commit();
} catch (\Throwable $e) {
    try { $conn->rollback(); } catch (\Throwable $ignored) {}
    throw $e;
}

erp_log_activity($conn, !empty($data['id']) ? 'updated' : 'created', 'po', (int)$id, "Purchase Order $poNumber");
po_json(["success" => true, "id" => $id, "po_number" => $poNumber]);
