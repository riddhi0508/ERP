<?php
// dashboard_api.php — ADMIN ONLY (not listed in erp_rule(), so admin-only by default).
//
//   GET ?action=overview  ->
//     kpis:      this financial year's quotations / POs / PIs, running jobs, low stock, overdue follow-ups
//     months:    the last 12 months, one row each: quotations (count, value), po_value, pi_value
//     pipeline:  sent quotations by status (pending / won / lost / on_hold) + conversion %
//     products:  quotations per product this FY
//     jobs:      running jobs per status
//     stock:     items ok / low / out, and stock movements in the last 30 days
//     activity:  the newest things staff AND admins did, merged from every module (with who did it)
//
// Each block is built on its own: a module whose table does not exist yet (nobody has used it) just shows zeros.
require_once __DIR__ . '/erp_v2_common.php';
require_once __DIR__ . '/mail_common.php';
doc_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();

if ((string) ($_GET['action'] ?? 'overview') !== 'overview') doc_json(['success' => false, 'message' => 'Invalid action.'], 400);

/** Runs a block and returns its fallback if anything in it fails (missing table etc.). */
function dash_try(callable $fn, $fallback)
{
    try { return $fn(); } catch (Throwable $e) { return $fallback; }
}

function dash_exists(mysqli $conn, string $table): bool
{
    $r = $conn->query("SHOW TABLES LIKE '" . $conn->real_escape_string($table) . "'");
    return $r && $r->num_rows > 0;
}

quotation_ensure_po_date($conn);

$fyStart = doc_fy_start_year();
$fyFrom = $fyStart . '-04-01';
$fyTo = ($fyStart + 1) . '-03-31';

// ---- 12 month skeleton (oldest first)
$months = [];
for ($i = 11; $i >= 0; $i--) {
    $ts = strtotime(date('Y-m-01') . " -$i months");
    $months[date('Y-m', $ts)] = ['month' => date('Y-m', $ts), 'label' => date('M', $ts), 'quotations' => 0, 'quotation_value' => 0.0, 'po_received' => 0, 'po_received_value' => 0.0, 'po_value' => 0.0, 'pi_value' => 0.0];
}
$first = array_key_first($months) . '-01';

$QDATE = "STR_TO_DATE(LEFT(quotation_date, 10), '%Y-%m-%d')";
dash_try(function () use ($conn, &$months, $first, $QDATE) {
    $stmt = $conn->prepare("SELECT DATE_FORMAT($QDATE, '%Y-%m') ym, COUNT(*) c, COALESCE(SUM(grand_total),0) v FROM quotation_anfd WHERE $QDATE >= ? GROUP BY ym");
    $stmt->bind_param('s', $first);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) if (isset($months[$r['ym']])) { $months[$r['ym']]['quotations'] = (int) $r['c']; $months[$r['ym']]['quotation_value'] = (float) $r['v']; }
}, null);
// PO RECEIVED = a quotation that carries the client's PO number. It is placed in the month of its PO date; an older quotation that
// has a PO number but no PO date is placed in the month it was quoted (and counted in $poUndated so the screen can say so).
$poUndated = 0;
dash_try(function () use ($conn, &$months, &$poUndated, $first, $QDATE) {
    $eff = "COALESCE(po_date, $QDATE)";
    $stmt = $conn->prepare("SELECT DATE_FORMAT($eff, '%Y-%m') ym, COUNT(*) c, COALESCE(SUM(grand_total),0) v
                              FROM quotation_anfd WHERE TRIM(COALESCE(po_number,'')) <> '' AND $eff >= ? GROUP BY ym");
    $stmt->bind_param('s', $first);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) if (isset($months[$r['ym']])) { $months[$r['ym']]['po_received'] = (int) $r['c']; $months[$r['ym']]['po_received_value'] = (float) $r['v']; }
    $u = $conn->query("SELECT COUNT(*) c FROM quotation_anfd WHERE TRIM(COALESCE(po_number,'')) <> '' AND po_date IS NULL")->fetch_assoc();
    $poUndated = (int) $u['c'];
}, null);
dash_try(function () use ($conn, &$months, $first) {
    if (!dash_exists($conn, 'purchase_orders')) return;
    $stmt = $conn->prepare("SELECT DATE_FORMAT(po_date, '%Y-%m') ym, COALESCE(SUM(total_with_gst),0) v FROM purchase_orders WHERE po_date >= ? GROUP BY ym");
    $stmt->bind_param('s', $first);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) if (isset($months[$r['ym']])) $months[$r['ym']]['po_value'] = (float) $r['v'];
}, null);
dash_try(function () use ($conn, &$months, $first) {
    if (!dash_exists($conn, 'proforma_invoices')) return;
    $stmt = $conn->prepare("SELECT DATE_FORMAT(pi_date, '%Y-%m') ym, COALESCE(SUM(invoice_value),0) v FROM proforma_invoices WHERE pi_date >= ? GROUP BY ym");
    $stmt->bind_param('s', $first);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) if (isset($months[$r['ym']])) $months[$r['ym']]['pi_value'] = (float) $r['v'];
}, null);

// ---- this FY KPIs + products
$kpis = ['po_received' => 0, 'po_received_value' => 0.0, 'quotations' => 0, 'quotation_value' => 0.0, 'po_count' => 0, 'po_value' => 0.0, 'pi_count' => 0, 'pi_value' => 0.0,
         'jobs_running' => 0, 'jobs_overdue' => 0, 'low_stock' => 0, 'follow_ups_overdue' => 0];
$products = [];
dash_try(function () use ($conn, &$kpis, &$products, $fyFrom, $fyTo, $QDATE) {
    $stmt = $conn->prepare("SELECT product, COUNT(*) c, COALESCE(SUM(grand_total),0) v FROM quotation_anfd WHERE $QDATE BETWEEN ? AND ? GROUP BY product ORDER BY c DESC");
    $stmt->bind_param('ss', $fyFrom, $fyTo);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) {
        $kpis['quotations'] += (int) $r['c'];
        $kpis['quotation_value'] += (float) $r['v'];
        $products[] = ['product' => $r['product'], 'count' => (int) $r['c'], 'value' => (float) $r['v']];
    }
}, null);
dash_try(function () use ($conn, &$kpis, $fyFrom, $fyTo, $QDATE) {
    $eff = "COALESCE(po_date, $QDATE)";
    $stmt = $conn->prepare("SELECT COUNT(*) c, COALESCE(SUM(grand_total),0) v FROM quotation_anfd WHERE TRIM(COALESCE(po_number,'')) <> '' AND $eff BETWEEN ? AND ?");
    $stmt->bind_param('ss', $fyFrom, $fyTo);
    $stmt->execute();
    $r = $stmt->get_result()->fetch_assoc();
    $kpis['po_received'] = (int) $r['c']; $kpis['po_received_value'] = (float) $r['v'];
}, null);
dash_try(function () use ($conn, &$kpis, $fyFrom, $fyTo) {
    if (!dash_exists($conn, 'purchase_orders')) return;
    $stmt = $conn->prepare("SELECT COUNT(*) c, COALESCE(SUM(total_with_gst),0) v FROM purchase_orders WHERE po_date BETWEEN ? AND ?");
    $stmt->bind_param('ss', $fyFrom, $fyTo);
    $stmt->execute();
    $r = $stmt->get_result()->fetch_assoc();
    $kpis['po_count'] = (int) $r['c']; $kpis['po_value'] = (float) $r['v'];
}, null);
dash_try(function () use ($conn, &$kpis, $fyFrom, $fyTo) {
    if (!dash_exists($conn, 'proforma_invoices')) return;
    $stmt = $conn->prepare("SELECT COUNT(*) c, COALESCE(SUM(invoice_value),0) v FROM proforma_invoices WHERE pi_date BETWEEN ? AND ?");
    $stmt->bind_param('ss', $fyFrom, $fyTo);
    $stmt->execute();
    $r = $stmt->get_result()->fetch_assoc();
    $kpis['pi_count'] = (int) $r['c']; $kpis['pi_value'] = (float) $r['v'];
}, null);

// ---- quotation pipeline (this FY, quotations that count as "sent")
$pipeline = ['pending' => 0, 'won' => 0, 'lost' => 0, 'on_hold' => 0, 'conversion' => null, 'total' => 0];
dash_try(function () use ($conn, &$pipeline, &$kpis, $fyFrom, $fyTo, $QDATE) {
    followup_ensure_tables($conn);
    erp_ensure_email_tables($conn);
    $stmt = $conn->prepare("SELECT status, COUNT(*) c FROM (
        SELECT CASE WHEN TRIM(COALESCE(q.po_number,'')) <> '' AND q.po_date IS NOT NULL THEN 'won' ELSE COALESCE(f.status,'pending') END status,
               (SELECT MAX(e.created_at) FROM erp_email_log e WHERE e.doc_type='quotation' AND e.doc_id=q.id AND e.status='sent') emailed_at,
               f.sent_on, (SELECT COUNT(*) FROM quotation_followup_log l WHERE l.quotation_id=q.id) contacts
          FROM quotation_anfd q LEFT JOIN quotation_followups f ON f.quotation_id=q.id
         WHERE $QDATE BETWEEN ? AND ?) t
        WHERE emailed_at IS NOT NULL OR sent_on IS NOT NULL OR contacts > 0 OR status <> 'pending'
        GROUP BY status");
    $stmt->bind_param('ss', $fyFrom, $fyTo);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) { $pipeline[$r['status']] = (int) $r['c']; $pipeline['total'] += (int) $r['c']; }
    $closed = $pipeline['won'] + $pipeline['lost'];
    $pipeline['conversion'] = $closed > 0 ? round($pipeline['won'] * 100 / $closed, 1) : null;
    $o = $conn->query("SELECT COUNT(*) c FROM quotation_followups WHERE status IN ('pending','on_hold') AND next_follow_up < CURDATE()")->fetch_assoc();
    $kpis['follow_ups_overdue'] = (int) $o['c'];
}, null);

// ---- jobs
$jobs = ['new' => 0, 'in_production' => 0, 'quality_check' => 0, 'ready' => 0, 'on_hold' => 0];
dash_try(function () use ($conn, &$jobs, &$kpis) {
    jobs_ensure_tables($conn);
    $res = $conn->query("SELECT status, COUNT(*) c FROM production_jobs WHERE status <> 'dispatched' GROUP BY status");
    while ($r = $res->fetch_assoc()) if (isset($jobs[$r['status']])) { $jobs[$r['status']] = (int) $r['c']; $kpis['jobs_running'] += (int) $r['c']; }
    $o = $conn->query("SELECT COUNT(*) c FROM production_jobs WHERE status <> 'dispatched' AND dispatch_date < CURDATE()")->fetch_assoc();
    $kpis['jobs_overdue'] = (int) $o['c'];
}, null);

// ---- stock
$stock = ['ok' => 0, 'low' => 0, 'out' => 0, 'moves_in' => 0, 'moves_out' => 0];
dash_try(function () use ($conn, &$stock, &$kpis) {
    inv_ensure_tables($conn);
    $r = $conn->query("SELECT SUM(current_stock > min_stock) ok, SUM(current_stock > 0 AND current_stock <= min_stock) low, SUM(current_stock <= 0) out_
                         FROM inventory_items WHERE is_active = 1")->fetch_assoc();
    $stock['ok'] = (int) $r['ok']; $stock['low'] = (int) $r['low']; $stock['out'] = (int) $r['out_'];
    $kpis['low_stock'] = $stock['low'] + $stock['out'];
    $m = $conn->query("SELECT move_type, COUNT(*) c FROM inventory_movements WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) AND move_type IN ('in','out') GROUP BY move_type");
    while ($x = $m->fetch_assoc()) $stock['moves_' . $x['move_type']] = (int) $x['c'];
}, null);

// ---- activity feed: everyone (staff and admin) — newest first
$feed = [];
$add = function (string $at, ?string $who, ?string $role, string $action, string $entity, string $label) use (&$feed) {
    $feed[] = ['at' => $at, 'user' => $who ?: 'Someone', 'role' => $role ?: '', 'action' => $action, 'entity' => $entity, 'label' => $label];
};
dash_try(function () use ($conn, $add) {
    activity_ensure_table($conn);
    $res = $conn->query("SELECT a.created_at, u.full_name, u.role, a.action, a.entity, a.label FROM erp_activity a LEFT JOIN erp_users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 25");
    while ($r = $res->fetch_assoc()) $add($r['created_at'], $r['full_name'], $r['role'], $r['action'], $r['entity'], $r['label']);
}, null);
dash_try(function () use ($conn, $add) {
    $res = $conn->query("SELECT m.created_at, u.full_name, u.role, m.move_type, m.qty, m.reference, i.name, i.unit
                           FROM inventory_movements m JOIN inventory_items i ON i.id = m.item_id LEFT JOIN erp_users u ON u.id = m.created_by
                          ORDER BY m.id DESC LIMIT 15");
    while ($r = $res->fetch_assoc()) {
        $verb = ['in' => 'Stock in', 'out' => 'Stock out', 'adjust' => 'Stock adjusted to'][$r['move_type']] ?? 'Stock';
        $add($r['created_at'], $r['full_name'], $r['role'], 'moved', 'inventory', "$verb " . rtrim(rtrim(number_format((float) $r['qty'], 3, '.', ''), '0'), '.') . " {$r['unit']} — {$r['name']}" . ($r['reference'] !== '' ? " ({$r['reference']})" : ''));
    }
}, null);
dash_try(function () use ($conn, $add) {
    $res = $conn->query("SELECT g.created_at, u.full_name, u.role, g.from_status, g.to_status, j.job_no
                           FROM production_job_log g JOIN production_jobs j ON j.id = g.job_id LEFT JOIN erp_users u ON u.id = g.changed_by
                          ORDER BY g.id DESC LIMIT 15");
    $names = ['new' => 'New', 'in_production' => 'In production', 'quality_check' => 'Quality check', 'ready' => 'Ready', 'on_hold' => 'On hold', 'dispatched' => 'Dispatched'];
    while ($r = $res->fetch_assoc()) {
        $add($r['created_at'], $r['full_name'], $r['role'], $r['from_status'] === '' ? 'created' : 'status', 'job',
            $r['from_status'] === '' ? "Job {$r['job_no']} created" : "Job {$r['job_no']}: " . ($names[$r['from_status']] ?? $r['from_status']) . ' → ' . ($names[$r['to_status']] ?? $r['to_status']));
    }
}, null);
dash_try(function () use ($conn, $add) {
    $res = $conn->query("SELECT l.created_at, u.full_name, u.role, l.remark, q.quotation_no
                           FROM quotation_followup_log l JOIN quotation_anfd q ON q.id = l.quotation_id LEFT JOIN erp_users u ON u.id = l.created_by
                          ORDER BY l.id DESC LIMIT 15");
    while ($r = $res->fetch_assoc()) $add($r['created_at'], $r['full_name'], $r['role'], 'followup', 'followup', "Follow-up on {$r['quotation_no']}: " . mb_substr($r['remark'], 0, 90));
}, null);
usort($feed, fn($a, $b) => strcmp($b['at'], $a['at']));
$feed = array_slice($feed, 0, 6);   // the dashboard shows the 6 newest

doc_json(['success' => true, 'data' => [
    'fy' => doc_fy_label($fyStart),
    'kpis' => $kpis,
    'months' => array_values($months),
    'po_received_undated' => $poUndated,
    'pipeline' => $pipeline,
    'products' => $products,
    'jobs' => $jobs,
    'stock' => $stock,
    'activity' => $feed,
]]);
