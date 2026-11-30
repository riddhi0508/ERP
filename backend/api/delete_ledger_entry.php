<?php
// POST delete_ledger_entry.php { id } -> { success }   (only manual entries; invoices/advances come from the PIs)
require_once __DIR__ . '/pi_common.php';
doc_boot('POST, OPTIONS');
include __DIR__ . '/../config/database.php';
require_once __DIR__ . '/erp_v2_common.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$data = json_decode(file_get_contents('php://input'), true);
$id = (int) ($data['id'] ?? 0);
if ($id <= 0) doc_json(["success" => false, "message" => "Missing or invalid id"], 400);
$stmt = $conn->prepare("DELETE FROM ledger_entries WHERE id = ?");
$stmt->bind_param("i", $id);
$stmt->execute();
$deleted = $stmt->affected_rows;
$stmt->close();
if ($deleted === 0) doc_json(["success" => false, "message" => "Entry not found"], 404);
erp_log_activity($conn, 'deleted', 'ledger', $id, "Ledger entry #$id deleted");
doc_json(["success" => true]);
