<?php
// POST save_ledger_entry.php { company_id, entry_date, direction: "credit"|"debit", amount, reference?, narration? } -> { success, id }
// "credit" = money received from the company (a receipt); "debit" = a charge / adjustment against the company.
require_once __DIR__ . '/pi_common.php';
doc_boot('POST, OPTIONS');
include __DIR__ . '/../config/database.php';
require_once __DIR__ . '/erp_v2_common.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) doc_json(["success" => false, "message" => "No data received"], 400);

$companyId = (int) ($data['company_id'] ?? 0);
if ($companyId <= 0 || !pi_load_company($conn, $companyId)) doc_json(["success" => false, "message" => "Company not found"], 404);
$date = doc_clean_date($data['entry_date'] ?? '');
if ($date === null) doc_json(["success" => false, "message" => "Enter a valid date"], 400);
$direction = (string) ($data['direction'] ?? '');
if (!in_array($direction, ['credit', 'debit'], true)) doc_json(["success" => false, "message" => "Direction must be credit or debit"], 400);
$amount = round((float) ($data['amount'] ?? 0), 2);
if ($amount <= 0) doc_json(["success" => false, "message" => "Enter an amount greater than zero"], 400);
$reference = mb_substr(trim((string) ($data['reference'] ?? '')), 0, 100);
$narration = mb_substr(trim((string) ($data['narration'] ?? '')), 0, 255);

$stmt = $conn->prepare("INSERT INTO ledger_entries (company_id, entry_date, direction, amount, reference, narration) VALUES (?, ?, ?, ?, ?, ?)");
$stmt->bind_param("issdss", $companyId, $date, $direction, $amount, $reference, $narration);
$stmt->execute();
$id = (int) $conn->insert_id;
$stmt->close();
erp_log_activity($conn, 'created', 'ledger', $id, "Ledger entry ($direction) ₹" . number_format($amount, 2) . ($reference !== '' ? " — $reference" : ''));
doc_json(["success" => true, "id" => $id]);
