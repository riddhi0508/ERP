<?php
// GET get_company_ledger.php?company_id=3[&fy=2026-27]
//
// The company's account for ONE financial year. The ledger "renews" every 1 April by itself:
//   opening balance of a year = closing balance of everything before 1 April of that year
// so nothing has to be closed or copied at year end — pick the new year and it is already there.
//
//   Debit  = invoice value of each PI (what the company owes us)
//   Credit = the advance recorded on the PI, plus every receipt you add in the ledger
//   Balance = debit − credit (positive = the company still owes us)
//   (PBG is a retention held by the customer, not a payment, so it does not enter the ledger.)
//
// -> { success, data: { company, fy, fy_start, fy_end, years: [..], opening_balance, total_debit, total_credit, closing_balance, rows: [..] } }
require_once __DIR__ . '/pi_common.php';
doc_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
pi_ensure_schema($conn);

$companyId = (int) ($_GET['company_id'] ?? 0);
$company = $companyId > 0 ? pi_load_company($conn, $companyId) : null;
if (!$company) doc_json(["success" => false, "message" => "Company not found"], 404);

$currentFyStart = doc_fy_start_year();
$fyStart = !empty($_GET['fy']) ? doc_fy_parse((string) $_GET['fy']) : $currentFyStart;
if ($fyStart === null) doc_json(["success" => false, "message" => "Invalid financial year"], 400);
$from = sprintf('%d-04-01', $fyStart);
$to = sprintf('%d-03-31', $fyStart + 1);

// every posting for the company, all years
$postings = [];
$stmt = $conn->prepare("SELECT id, pi_number, pi_date, po_number, invoice_value, advance, pbg_percent, pbg_amount FROM proforma_invoices WHERE company_id = ?");
$stmt->bind_param("i", $companyId);
$stmt->execute();
$res = $stmt->get_result();
while ($r = $res->fetch_assoc()) {
    $postings[] = ['date' => $r['pi_date'], 'order' => 0, 'kind' => 'invoice', 'ref_id' => (int) $r['id'],
        'reference' => $r['pi_number'], 'particulars' => 'Proforma Invoice' . ($r['po_number'] !== '' ? ' (PO ' . $r['po_number'] . ')' : '')
            . ((float) $r['pbg_percent'] > 0 ? ' — PBG ' . rtrim(rtrim(number_format((float) $r['pbg_percent'], 1), '0'), '.') . '% held' : ''),
        'debit' => (float) $r['invoice_value'], 'credit' => 0.0];
    if ((float) $r['advance'] > 0) {
        $postings[] = ['date' => $r['pi_date'], 'order' => 1, 'kind' => 'advance', 'ref_id' => (int) $r['id'],
            'reference' => $r['pi_number'], 'particulars' => 'Advance received against PI', 'debit' => 0.0, 'credit' => (float) $r['advance']];
    }
}
$stmt->close();

$stmt = $conn->prepare("SELECT id, entry_date, direction, amount, reference, narration FROM ledger_entries WHERE company_id = ?");
$stmt->bind_param("i", $companyId);
$stmt->execute();
$res = $stmt->get_result();
while ($r = $res->fetch_assoc()) {
    $isCredit = $r['direction'] === 'credit';
    $postings[] = ['date' => $r['entry_date'], 'order' => 2, 'kind' => $isCredit ? 'receipt' : 'debit_adjustment', 'ref_id' => (int) $r['id'],
        'reference' => $r['reference'], 'particulars' => $r['narration'] !== '' ? $r['narration'] : ($isCredit ? 'Payment received' : 'Debit adjustment'),
        'debit' => $isCredit ? 0.0 : (float) $r['amount'], 'credit' => $isCredit ? (float) $r['amount'] : 0.0];
}
$stmt->close();

usort($postings, function ($a, $b) {
    return [$a['date'], $a['order'], $a['ref_id']] <=> [$b['date'], $b['order'], $b['ref_id']];
});

$opening = 0.0;
$years = [$currentFyStart => true, $fyStart => true];
$rows = [];
$totalDebit = $totalCredit = 0.0;
foreach ($postings as $p) {
    $years[doc_fy_start_year(strtotime($p['date']))] = true;
    if ($p['date'] < $from) {
        $opening += $p['debit'] - $p['credit'];
    }
}
$balance = round($opening, 2);
foreach ($postings as $p) {
    if ($p['date'] < $from || $p['date'] > $to) continue;
    $balance = round($balance + $p['debit'] - $p['credit'], 2);
    $totalDebit += $p['debit'];
    $totalCredit += $p['credit'];
    $rows[] = $p + ['balance' => $balance];
}

krsort($years);
doc_json(["success" => true, "data" => [
    "company" => ["company_id" => (int) $company['company_id'], "company_name" => $company['company_name'], "gst_number" => $company['gst_number'] ?? ''],
    "fy" => doc_fy_label($fyStart), "fy_start" => $from, "fy_end" => $to,
    "years" => array_map('doc_fy_label', array_keys($years)),
    "opening_balance" => round($opening, 2), "total_debit" => round($totalDebit, 2), "total_credit" => round($totalCredit, 2),
    "closing_balance" => $balance, "rows" => $rows,
]]);
