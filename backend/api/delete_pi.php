<?php
// POST delete_pi.php  { id }  -> { success }
// Removes the PI and its items (ON DELETE CASCADE). The company ledger is computed from the PIs, so it updates by itself.
// Note: the number stays unused, so there is a gap in the sequence — keep that in mind for your records.
require_once __DIR__ . '/pi_common.php';
doc_boot('POST, OPTIONS');
include __DIR__ . '/../config/database.php';
require_once __DIR__ . '/erp_v2_common.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$data = json_decode(file_get_contents('php://input'), true);
$id = (int) ($data['id'] ?? 0);
if ($id <= 0) doc_json(["success" => false, "message" => "Missing or invalid id"], 400);

$stmt = $conn->prepare("DELETE FROM proforma_invoices WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$deleted = $stmt->affected_rows;
$stmt->close();
if ($deleted === 0) doc_json(["success" => false, "message" => "Proforma invoice not found"], 404);
erp_log_activity($conn, 'deleted', 'pi', $id, "Proforma Invoice #$id deleted");
doc_json(["success" => true]);
