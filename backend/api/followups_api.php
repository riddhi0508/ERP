<?php
// followups_api.php — ADMIN ONLY: follow-up dashboard for sent quotations (quotations are admin-only, so this is too).
//
//   GET  ?action=list[&view=sent|all|pending|won|lost|on_hold|due&search=&fy=2026-27|all]  -> { rows, reasons }
//   GET  ?action=analytics[&fy=2026-27|all]      -> totals, conversion, lost reasons, follow-ups due / overdue
//   GET  ?action=get&quotation_id=               -> quotation + contact history
//   POST ?action=add_log     { quotation_id, contacted_on, mode, remark, next_follow_up? }
//   POST ?action=set_outcome { quotation_id, status: pending|won|lost|on_hold, lost_reason?, lost_note?, competitor?, client_po_no?, next_follow_up? }
//   POST ?action=mark_sent   { quotation_id, sent_on }
//
// WON is automatic: a quotation whose PO number AND PO date are both filled in (on the quotation) is shown as Won,
// whatever was set by hand before. Everything else uses the status saved here.
//
// A quotation counts as "sent" when it was e-mailed from the ERP (erp_email_log), was marked as sent, or has any follow-up recorded.
require_once __DIR__ . '/erp_v2_common.php';
require_once __DIR__ . '/mail_common.php';
doc_boot('GET, POST, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
quotation_ensure_po_date($conn);
followup_ensure_tables($conn);
erp_ensure_email_tables($conn);

$action = (string) ($_GET['action'] ?? '');
$in = erp_body();
$uid = erp_user_id($conn);
$reasons = followup_reasons();

const FU_BASE = "SELECT q.id, q.quotation_no, q.quotation_date, q.product, q.design_type, q.capacity, q.client_name, q.client_email, q.client_phone, q.grand_total,
        CASE WHEN TRIM(COALESCE(q.po_number,'')) <> '' AND q.po_date IS NOT NULL THEN 'won' ELSE COALESCE(f.status, 'pending') END AS status,
        (TRIM(COALESCE(q.po_number,'')) <> '' AND q.po_date IS NOT NULL) AS auto_won,
        f.next_follow_up, f.lost_reason, f.lost_note, f.competitor,
        CASE WHEN TRIM(COALESCE(q.po_number,'')) <> '' THEN q.po_number ELSE f.client_po_no END AS client_po_no,
        COALESCE(f.closed_on, q.po_date) AS closed_on, f.sent_on,
        (SELECT MAX(e.created_at) FROM erp_email_log e WHERE e.doc_type = 'quotation' AND e.doc_id = q.id AND e.status = 'sent') AS emailed_at,
        (SELECT l.contacted_on FROM quotation_followup_log l WHERE l.quotation_id = q.id ORDER BY l.id DESC LIMIT 1) AS last_contact,
        (SELECT l.remark FROM quotation_followup_log l WHERE l.quotation_id = q.id ORDER BY l.id DESC LIMIT 1) AS last_remark,
        (SELECT COUNT(*) FROM quotation_followup_log l WHERE l.quotation_id = q.id) AS contacts
   FROM quotation_anfd q LEFT JOIN quotation_followups f ON f.quotation_id = q.id";

/** WHERE piece for the financial-year filter ("2026-27" = 1 Apr 2026 .. 31 Mar 2027). quotation_date is stored as text. */
function fu_fy_clause(string $fy, string &$types, array &$vals): string
{
    if ($fy === '' || $fy === 'all') return '';
    $start = doc_fy_parse($fy);
    if ($start === null) erp_fail('Unknown financial year.');
    $types .= 'ss';
    $vals[] = $start . '-04-01';
    $vals[] = ($start + 1) . '-03-31';
    return " AND STR_TO_DATE(LEFT(q.quotation_date, 10), '%Y-%m-%d') BETWEEN ? AND ?";
}

const FU_IS_SENT = "(emailed_at IS NOT NULL OR sent_on IS NOT NULL OR contacts > 0 OR status <> 'pending')";

function fu_row(array $r): array
{
    $today = date('Y-m-d');
    $open = in_array($r['status'], ['pending', 'on_hold'], true);
    $emailed = $r['emailed_at'] ? substr((string) $r['emailed_at'], 0, 10) : null;
    $sentOn = $emailed ?: ($r['sent_on'] ?: null);
    return [
        'id' => (int) $r['id'], 'quotation_no' => $r['quotation_no'], 'quotation_date' => $r['quotation_date'],
        'product' => trim($r['product'] . ' ' . $r['capacity']), 'client_name' => $r['client_name'], 'client_email' => $r['client_email'],
        'client_phone' => $r['client_phone'], 'grand_total' => (float) $r['grand_total'],
        'status' => $r['status'], 'next_follow_up' => $r['next_follow_up'], 'lost_reason' => $r['lost_reason'], 'lost_note' => $r['lost_note'],
        'competitor' => $r['competitor'], 'client_po_no' => $r['client_po_no'], 'closed_on' => $r['closed_on'],
        'auto_won' => (bool) (int) $r['auto_won'],
        'sent_on' => $sentOn, 'emailed' => $emailed !== null, 'last_contact' => $r['last_contact'], 'last_remark' => $r['last_remark'],
        'contacts' => (int) $r['contacts'],
        'is_overdue' => $open && $r['next_follow_up'] !== null && $r['next_follow_up'] < $today,
        'is_due_today' => $open && $r['next_follow_up'] === $today,
    ];
}

function fu_require_quotation(mysqli $conn, int $id): void
{
    $stmt = $conn->prepare("SELECT 1 FROM quotation_anfd WHERE id = ?");
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $ok = (bool) $stmt->get_result()->fetch_row();
    $stmt->close();
    if (!$ok) erp_fail('Quotation not found.', 404);
}

function fu_log(mysqli $conn, int $qid, string $date, string $mode, string $remark, ?string $next, ?int $uid): void
{
    $stmt = $conn->prepare("INSERT INTO quotation_followup_log (quotation_id, contacted_on, mode, remark, next_follow_up, created_by) VALUES (?,?,?,?,?,?)");
    $stmt->bind_param('issssi', $qid, $date, $mode, $remark, $next, $uid);
    $stmt->execute();
    $stmt->close();
}

switch ($action) {
    case 'list': {
        $view = (string) ($_GET['view'] ?? 'sent');
        $types = '';
        $vals = [];
        $fyClause = fu_fy_clause((string) ($_GET['fy'] ?? 'all'), $types, $vals);
        $search = trim((string) ($_GET['search'] ?? ''));
        $searchClause = '';
        if ($search !== '') { $searchClause = " AND (q.quotation_no LIKE ? OR q.client_name LIKE ?)"; $types .= 'ss'; $like = "%$search%"; array_push($vals, $like, $like); }
        // wrapped so the computed columns (emailed_at, contacts ...) can be filtered
        $sql = "SELECT * FROM (" . FU_BASE . " WHERE 1=1 $fyClause $searchClause) t WHERE 1=1";
        if ($view === 'sent') $sql .= " AND " . FU_IS_SENT;
        elseif (in_array($view, ['pending', 'won', 'lost', 'on_hold'], true)) $sql .= " AND status = '$view' AND " . FU_IS_SENT;
        elseif ($view === 'due') $sql .= " AND status IN ('pending','on_hold') AND next_follow_up IS NOT NULL AND next_follow_up <= CURDATE()";
        $sql .= " ORDER BY (status IN ('pending','on_hold')) DESC, (next_follow_up IS NULL), next_follow_up ASC, id DESC LIMIT 500";
        $stmt = $conn->prepare($sql);
        if ($types !== '') $stmt->bind_param($types, ...$vals);
        $stmt->execute();
        $rows = array_map('fu_row', $stmt->get_result()->fetch_all(MYSQLI_ASSOC));
        $stmt->close();
        doc_json(['success' => true, 'data' => ['rows' => $rows, 'reasons' => $reasons]]);
    }

    case 'analytics': {
        $types = '';
        $vals = [];
        $fyClause = fu_fy_clause((string) ($_GET['fy'] ?? 'all'), $types, $vals);
        $stmt = $conn->prepare("SELECT * FROM (" . FU_BASE . " WHERE 1=1 $fyClause) t WHERE " . FU_IS_SENT);
        if ($types !== '') $stmt->bind_param($types, ...$vals);
        $stmt->execute();
        $rows = array_map('fu_row', $stmt->get_result()->fetch_all(MYSQLI_ASSOC));
        $stmt->close();

        $by = [];
        foreach (['pending', 'won', 'lost', 'on_hold'] as $s) $by[$s] = ['count' => 0, 'value' => 0.0];
        $lost = [];
        $overdue = 0; $dueToday = 0; $dueWeek = 0;
        $daysToWin = [];
        $weekEnd = date('Y-m-d', strtotime('+7 days'));
        $today = date('Y-m-d');
        foreach ($rows as $r) {
            $by[$r['status']]['count']++;
            $by[$r['status']]['value'] += $r['grand_total'];
            if ($r['status'] === 'lost') {
                $k = $r['lost_reason'] !== '' ? $r['lost_reason'] : 'other';
                $lost[$k] = $lost[$k] ?? ['count' => 0, 'value' => 0.0];
                $lost[$k]['count']++;
                $lost[$k]['value'] += $r['grand_total'];
            }
            if ($r['is_overdue']) $overdue++;
            if ($r['is_due_today']) $dueToday++;
            if (in_array($r['status'], ['pending', 'on_hold'], true) && $r['next_follow_up'] && $r['next_follow_up'] > $today && $r['next_follow_up'] <= $weekEnd) $dueWeek++;
            if ($r['status'] === 'won' && $r['closed_on'] && $r['sent_on']) {
                $d = (strtotime($r['closed_on']) - strtotime($r['sent_on'])) / 86400;
                if ($d >= 0) $daysToWin[] = $d;
            }
        }
        $closedCount = $by['won']['count'] + $by['lost']['count'];
        $closedValue = $by['won']['value'] + $by['lost']['value'];
        $reasonRows = [];
        foreach ($lost as $code => $v) $reasonRows[] = ['code' => $code, 'label' => $reasons[$code] ?? $code, 'count' => $v['count'], 'value' => round($v['value'], 2)];
        usort($reasonRows, fn($a, $b) => $b['count'] <=> $a['count']);
        foreach ($by as &$b) $b['value'] = round($b['value'], 2);
        doc_json(['success' => true, 'data' => [
            'total_sent' => count($rows),
            'by_status' => $by,
            'conversion_by_count' => $closedCount > 0 ? round($by['won']['count'] * 100 / $closedCount, 1) : null,   // won / (won + lost)
            'conversion_by_value' => $closedValue > 0 ? round($by['won']['value'] * 100 / $closedValue, 1) : null,
            'avg_days_to_win' => count($daysToWin) ? round(array_sum($daysToWin) / count($daysToWin), 1) : null,
            'overdue' => $overdue, 'due_today' => $dueToday, 'due_this_week' => $dueWeek,
            'lost_reasons' => $reasonRows,
        ]]);
    }

    case 'get': {
        $qid = (int) ($_GET['quotation_id'] ?? 0);
        $stmt = $conn->prepare("SELECT * FROM (" . FU_BASE . ") t WHERE id = ?");
        $stmt->bind_param('i', $qid);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$row) erp_fail('Quotation not found.', 404);
        $l = $conn->prepare("SELECT g.id, g.contacted_on, g.mode, g.remark, g.next_follow_up, g.created_at, u.full_name AS by_name
                               FROM quotation_followup_log g LEFT JOIN erp_users u ON u.id = g.created_by WHERE g.quotation_id = ? ORDER BY g.id DESC");
        $l->bind_param('i', $qid);
        $l->execute();
        $log = $l->get_result()->fetch_all(MYSQLI_ASSOC);
        $l->close();
        doc_json(['success' => true, 'data' => ['quotation' => fu_row($row), 'log' => $log, 'reasons' => $reasons]]);
    }

    case 'add_log': {
        $qid = (int) ($in['quotation_id'] ?? 0);
        fu_require_quotation($conn, $qid);
        $date = doc_clean_date($in['contacted_on'] ?? '') ?? date('Y-m-d');
        $mode = in_array(($in['mode'] ?? ''), ['call', 'email', 'visit', 'whatsapp', 'other'], true) ? (string) $in['mode'] : 'call';
        $remark = mb_substr(trim((string) ($in['remark'] ?? '')), 0, 500);
        $next = doc_clean_date($in['next_follow_up'] ?? '');
        if ($remark === '') erp_fail('Write a short remark about the conversation.');
        if ($next && $next < $date) erp_fail('The next follow-up date cannot be before the date of this contact.');
        $conn->begin_transaction();
        fu_log($conn, $qid, $date, $mode, $remark, $next, $uid);
        $stmt = $conn->prepare("INSERT INTO quotation_followups (quotation_id, status, next_follow_up, updated_by) VALUES (?, 'pending', ?, ?)
                                ON DUPLICATE KEY UPDATE next_follow_up = VALUES(next_follow_up), updated_by = VALUES(updated_by)");
        $stmt->bind_param('isi', $qid, $next, $uid);
        $stmt->execute();
        $stmt->close();
        $conn->commit();
        doc_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'set_outcome': {
        $qid = (int) ($in['quotation_id'] ?? 0);
        fu_require_quotation($conn, $qid);
        $po = $conn->prepare("SELECT 1 FROM quotation_anfd WHERE id = ? AND TRIM(COALESCE(po_number,'')) <> '' AND po_date IS NOT NULL");
        $po->bind_param('i', $qid);
        $po->execute();
        $hasPo = (bool) $po->get_result()->fetch_row();
        $po->close();
        if ($hasPo) erp_fail('This quotation has a PO number and PO date, so it is Won automatically. Clear the PO on the quotation first if that is wrong.');
        $status = (string) ($in['status'] ?? '');
        if (!in_array($status, ['pending', 'won', 'lost', 'on_hold'], true)) erp_fail('Unknown status.');
        $reason = (string) ($in['lost_reason'] ?? '');
        $note = mb_substr(trim((string) ($in['lost_note'] ?? '')), 0, 500);
        $competitor = mb_substr(trim((string) ($in['competitor'] ?? '')), 0, 120);
        $poNo = mb_substr(trim((string) ($in['client_po_no'] ?? '')), 0, 100);
        $next = doc_clean_date($in['next_follow_up'] ?? '');
        if ($status === 'lost') {
            if (!isset($reasons[$reason])) erp_fail('Choose the reason the PO was not received.');
            if ($reason === 'other' && $note === '') erp_fail('Please describe the reason.');
        } else { $reason = ''; $note = ''; $competitor = ''; }
        if ($status !== 'won') $poNo = '';
        if (in_array($status, ['won', 'lost'], true)) $next = null;       // nothing left to follow up
        $closedOn = in_array($status, ['won', 'lost'], true) ? date('Y-m-d') : null;
        $conn->begin_transaction();
        $stmt = $conn->prepare("INSERT INTO quotation_followups (quotation_id, status, next_follow_up, lost_reason, lost_note, competitor, client_po_no, closed_on, updated_by)
                                VALUES (?,?,?,?,?,?,?,?,?)
                                ON DUPLICATE KEY UPDATE status = VALUES(status), next_follow_up = VALUES(next_follow_up), lost_reason = VALUES(lost_reason),
                                  lost_note = VALUES(lost_note), competitor = VALUES(competitor), client_po_no = VALUES(client_po_no),
                                  closed_on = VALUES(closed_on), updated_by = VALUES(updated_by)");
        $stmt->bind_param('isssssssi', $qid, $status, $next, $reason, $note, $competitor, $poNo, $closedOn, $uid);
        $stmt->execute();
        $stmt->close();
        $label = ['pending' => 'Re-opened (pending)', 'won' => 'Marked WON' . ($poNo !== '' ? " — client PO $poNo" : ''), 'lost' => 'Marked LOST — ' . ($reasons[$reason] ?? ''), 'on_hold' => 'Put on hold'][$status];
        fu_log($conn, $qid, date('Y-m-d'), 'other', $label . ($note !== '' ? ": $note" : ''), $next, $uid);
        $conn->commit();
        doc_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'mark_sent': {
        $qid = (int) ($in['quotation_id'] ?? 0);
        fu_require_quotation($conn, $qid);
        $date = doc_clean_date($in['sent_on'] ?? '') ?? date('Y-m-d');
        $stmt = $conn->prepare("INSERT INTO quotation_followups (quotation_id, status, sent_on, updated_by) VALUES (?, 'pending', ?, ?)
                                ON DUPLICATE KEY UPDATE sent_on = VALUES(sent_on), updated_by = VALUES(updated_by)");
        $stmt->bind_param('isi', $qid, $date, $uid);
        $stmt->execute();
        $stmt->close();
        doc_json(['success' => true, 'data' => new stdClass()]);
    }

    default:
        erp_fail('Invalid action.');
}
