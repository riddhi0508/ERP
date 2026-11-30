<?php
// jobs_api.php — current job runnings & production status. No prices anywhere (staff may use this module).
//
//   GET  ?action=summary                          -> { by_status, running, overdue, due_this_week, dispatched_30d }
//   GET  ?action=list[&view=running|dispatched|all&status=&search=&company_id=]   -> jobs (soonest dispatch first)
//   GET  ?action=get&id=                          -> { job, log: [status changes] }
//   POST ?action=save        { id?, company_id?, client_name, order_ref, title, qty, priority, start_date, dispatch_date, remarks }
//   POST ?action=set_status  { id, status, note?, dispatch_date? }
//
// "Running" = every job that has not been dispatched yet. The job number (JOB/26-27/001) is assigned here and restarts every 1 April.
require_once __DIR__ . '/erp_v2_common.php';
doc_boot('GET, POST, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
jobs_ensure_tables($conn);

const JOB_STATUSES = ['new', 'in_production', 'quality_check', 'ready', 'on_hold', 'dispatched'];

$action = (string) ($_GET['action'] ?? '');
$in = erp_body();
$uid = erp_user_id($conn);

function job_next_number(mysqli $conn): string
{
    $start = doc_fy_start_year();
    $prefix = 'JOB/' . substr((string) $start, -2) . '-' . substr((string) ($start + 1), -2) . '/';
    $stmt = $conn->prepare("SELECT job_no FROM production_jobs WHERE job_no LIKE ?");
    $like = $prefix . '%';
    $stmt->bind_param('s', $like);
    $stmt->execute();
    $res = $stmt->get_result();
    $max = 0;
    while ($r = $res->fetch_assoc()) {
        if (preg_match('/(\d+)$/', $r['job_no'], $m)) $max = max($max, (int) $m[1]);
    }
    $stmt->close();
    return $prefix . str_pad((string) ($max + 1), 3, '0', STR_PAD_LEFT);
}

function job_row(array $r): array
{
    $today = date('Y-m-d');
    $running = $r['status'] !== 'dispatched';
    $days = null;
    if ($running && $r['dispatch_date']) $days = (int) floor((strtotime($r['dispatch_date']) - strtotime($today)) / 86400);
    return [
        'id' => (int) $r['id'], 'job_no' => $r['job_no'], 'company_id' => $r['company_id'] !== null ? (int) $r['company_id'] : null,
        'client_name' => $r['client_name'], 'order_ref' => $r['order_ref'], 'title' => $r['title'], 'qty' => (float) $r['qty'],
        'status' => $r['status'], 'priority' => $r['priority'], 'start_date' => $r['start_date'], 'dispatch_date' => $r['dispatch_date'],
        'dispatched_on' => $r['dispatched_on'], 'remarks' => $r['remarks'], 'updated_at' => $r['updated_at'],
        'days_to_dispatch' => $days,                       // negative = late
        'is_overdue' => $days !== null && $days < 0,
    ];
}

function job_log(mysqli $conn, int $jobId, string $from, string $to, string $note, ?int $uid): void
{
    $stmt = $conn->prepare("INSERT INTO production_job_log (job_id, from_status, to_status, note, changed_by) VALUES (?,?,?,?,?)");
    $stmt->bind_param('isssi', $jobId, $from, $to, $note, $uid);
    $stmt->execute();
    $stmt->close();
}

switch ($action) {
    case 'summary': {
        $by = array_fill_keys(['new', 'in_production', 'quality_check', 'ready', 'on_hold'], 0);
        $res = $conn->query("SELECT status, COUNT(*) c FROM production_jobs WHERE status <> 'dispatched' GROUP BY status");
        while ($r = $res->fetch_assoc()) $by[$r['status']] = (int) $r['c'];
        $o = $conn->query("SELECT SUM(dispatch_date < CURDATE()) overdue, SUM(dispatch_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)) soon
                             FROM production_jobs WHERE status <> 'dispatched' AND dispatch_date IS NOT NULL")->fetch_assoc();
        $d = $conn->query("SELECT COUNT(*) c FROM production_jobs WHERE status = 'dispatched' AND dispatched_on >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)")->fetch_assoc();
        doc_json(['success' => true, 'data' => [
            'by_status' => $by, 'running' => array_sum($by), 'overdue' => (int) $o['overdue'], 'due_this_week' => (int) $o['soon'], 'dispatched_30d' => (int) $d['c'],
        ]]);
    }

    case 'list': {
        $view = (string) ($_GET['view'] ?? 'running');
        $where = ['1=1'];
        $types = '';
        $vals = [];
        if ($view === 'running') $where[] = "status <> 'dispatched'";
        elseif ($view === 'dispatched') $where[] = "status = 'dispatched'";
        $status = (string) ($_GET['status'] ?? '');
        if (in_array($status, JOB_STATUSES, true)) { $where[] = 'status = ?'; $types .= 's'; $vals[] = $status; }
        $companyId = (int) ($_GET['company_id'] ?? 0);
        if ($companyId > 0) { $where[] = 'company_id = ?'; $types .= 'i'; $vals[] = $companyId; }
        $search = trim((string) ($_GET['search'] ?? ''));
        if ($search !== '') { $where[] = '(job_no LIKE ? OR client_name LIKE ? OR order_ref LIKE ? OR title LIKE ?)'; $like = "%$search%"; $types .= 'ssss'; array_push($vals, $like, $like, $like, $like); }
        $order = $view === 'dispatched' ? 'dispatched_on DESC, id DESC' : "(dispatch_date IS NULL), dispatch_date ASC, id DESC";
        $stmt = $conn->prepare("SELECT * FROM production_jobs WHERE " . implode(' AND ', $where) . " ORDER BY $order LIMIT 500");
        if ($types !== '') $stmt->bind_param($types, ...$vals);
        $stmt->execute();
        $rows = array_map('job_row', $stmt->get_result()->fetch_all(MYSQLI_ASSOC));
        $stmt->close();
        doc_json(['success' => true, 'data' => $rows]);
    }

    case 'get': {
        $id = (int) ($_GET['id'] ?? 0);
        $stmt = $conn->prepare("SELECT * FROM production_jobs WHERE id = ?");
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $job = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$job) erp_fail('Job not found.', 404);
        $l = $conn->prepare("SELECT g.from_status, g.to_status, g.note, g.created_at, u.full_name AS by_name
                               FROM production_job_log g LEFT JOIN erp_users u ON u.id = g.changed_by WHERE g.job_id = ? ORDER BY g.id DESC");
        $l->bind_param('i', $id);
        $l->execute();
        $log = $l->get_result()->fetch_all(MYSQLI_ASSOC);
        $l->close();
        doc_json(['success' => true, 'data' => ['job' => job_row($job), 'log' => $log]]);
    }

    case 'save': {
        $id = (int) ($in['id'] ?? 0);
        $companyId = (int) ($in['company_id'] ?? 0) ?: null;
        $client = trim((string) ($in['client_name'] ?? ''));
        $orderRef = trim((string) ($in['order_ref'] ?? ''));
        $title = trim((string) ($in['title'] ?? ''));
        $qty = max(0.0, (float) ($in['qty'] ?? 1));
        $priority = ($in['priority'] ?? 'normal') === 'high' ? 'high' : 'normal';
        $start = doc_clean_date($in['start_date'] ?? '');
        $dispatch = doc_clean_date($in['dispatch_date'] ?? '');
        $remarks = mb_substr(trim((string) ($in['remarks'] ?? '')), 0, 500);
        if ($client === '') erp_fail('Enter the client name.');
        if ($title === '') erp_fail('Enter what is being made (job title).');
        if ($qty <= 0) erp_fail('Quantity must be above zero.');
        if ($start && $dispatch && $dispatch < $start) erp_fail('The dispatch date cannot be before the start date.');

        if ($id > 0) {
            $stmt = $conn->prepare("UPDATE production_jobs SET company_id=?, client_name=?, order_ref=?, title=?, qty=?, priority=?, start_date=?, dispatch_date=?, remarks=? WHERE id=?");
            $stmt->bind_param('isssdssssi', $companyId, $client, $orderRef, $title, $qty, $priority, $start, $dispatch, $remarks, $id);
            $stmt->execute();
            $stmt->close();
            $s = $conn->prepare("SELECT job_no FROM production_jobs WHERE id = ?");
            $s->bind_param('i', $id);
            $s->execute();
            $jobNo = (string) ($s->get_result()->fetch_assoc()['job_no'] ?? '');
            $s->close();
        } else {
            $wanted = (string) ($in['status'] ?? 'new');
            $status = in_array($wanted, JOB_STATUSES, true) && $wanted !== 'dispatched' ? $wanted : 'new';
            $newId = 0;
            $jobNo = '';
            for ($attempt = 0; $attempt < 8; $attempt++) {
                $jobNo = job_next_number($conn);
                try {
                    $stmt = $conn->prepare("INSERT INTO production_jobs (job_no, company_id, client_name, order_ref, title, qty, status, priority, start_date, dispatch_date, remarks, created_by)
                                            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
                    $stmt->bind_param('sisssdsssssi', $jobNo, $companyId, $client, $orderRef, $title, $qty, $status, $priority, $start, $dispatch, $remarks, $uid);
                    $stmt->execute();
                    $newId = (int) $conn->insert_id;
                    $stmt->close();
                    break;
                } catch (mysqli_sql_exception $e) {
                    if ((int) $e->getCode() !== 1062) throw $e;   // duplicate job number: someone else took it, ask for the next one
                }
            }
            if ($newId <= 0) erp_fail('Could not allocate a job number, please try again.', 500);
            $id = $newId;
            job_log($conn, $id, '', $status, 'Job created', $uid);
        }
        doc_json(['success' => true, 'data' => ['id' => $id, 'job_no' => $jobNo]]);
    }

    case 'set_status': {
        $id = (int) ($in['id'] ?? 0);
        $to = (string) ($in['status'] ?? '');
        $note = mb_substr(trim((string) ($in['note'] ?? '')), 0, 255);
        if (!in_array($to, JOB_STATUSES, true)) erp_fail('Unknown status.');
        $stmt = $conn->prepare("SELECT status FROM production_jobs WHERE id = ?");
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $cur = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$cur) erp_fail('Job not found.', 404);
        $from = (string) $cur['status'];
        $newDispatch = array_key_exists('dispatch_date', $in) ? doc_clean_date($in['dispatch_date']) : null;
        $dispatchedOn = $to === 'dispatched' ? date('Y-m-d') : null;
        if ($from !== $to) {
            $u = $conn->prepare("UPDATE production_jobs SET status = ?, dispatched_on = ? WHERE id = ?");
            $u->bind_param('ssi', $to, $dispatchedOn, $id);
            $u->execute();
            $u->close();
            job_log($conn, $id, $from, $to, $note, $uid);
        }
        if ($newDispatch) {
            $u = $conn->prepare("UPDATE production_jobs SET dispatch_date = ? WHERE id = ?");
            $u->bind_param('si', $newDispatch, $id);
            $u->execute();
            $u->close();
            if ($from === $to) job_log($conn, $id, $from, $to, trim('Dispatch date moved to ' . doc_date_dmy($newDispatch) . '. ' . $note), $uid);
        }
        doc_json(['success' => true, 'data' => new stdClass()]);
    }

    default:
        erp_fail('Invalid action.');
}
