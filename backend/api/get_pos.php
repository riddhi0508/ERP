<?php
// GET get_pos.php[?search=text]  ->  { success: true, data: [ { id, po_number, po_date, vendor_name, company_id (0 = not in company list), company_name, total_with_gst, ... } ] }
require_once __DIR__ . '/po_common.php';
po_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
po_strict_mysqli();
po_ensure_tables($conn);

$search = trim((string) ($_GET['search'] ?? ''));
if ($search !== '') {
    $like = '%' . $search . '%';
    $stmt = $conn->prepare("SELECT * FROM purchase_orders WHERE po_number LIKE ? OR vendor_text LIKE ? OR qt_ref_no LIKE ? ORDER BY id DESC");
    $stmt->bind_param("sss", $like, $like, $like);
} else {
    $stmt = $conn->prepare("SELECT * FROM purchase_orders ORDER BY id DESC");
}
$stmt->execute();
$res = $stmt->get_result();
$companies = po_company_names($conn);
$rows = [];
while ($r = $res->fetch_assoc()) {
    // company the PO is filed under: the saved company_id, else the company named on the M/s. line (older POs), else none (0)
    $companyId = po_resolve_company($companies, (int) ($r['company_id'] ?? 0), (string) $r['vendor_text']);
    $vendorName = po_vendor_name((string) $r['vendor_text']);
    $rows[] = [
        "id" => (int) $r['id'],
        "po_number" => $r['po_number'],
        "po_date" => $r['po_date'],
        "qt_ref_no" => $r['qt_ref_no'],
        "qt_ref_date" => $r['qt_ref_date'],
        "vendor_name" => $vendorName,
        "company_id" => $companyId,
        "company_name" => $companyId > 0 ? $companies[$companyId] : $vendorName,
        "total_basic" => (float) $r['total_basic'],
        "gst_amount" => (float) $r['gst_amount'],
        "total_with_gst" => (float) $r['total_with_gst'],
    ];
}
po_json(["success" => true, "data" => $rows]);
