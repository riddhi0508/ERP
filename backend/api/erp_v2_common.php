<?php
/**
 * erp_v2_common.php — tables for Inventory, Production Jobs and Quotation Follow-ups.
 * Like the PO / PI modules, each endpoint creates what it needs on first use (CREATE TABLE IF NOT EXISTS),
 * so no manual migration is required. sql/erp_v2_tables.sql holds the same statements if you prefer to run them by hand.
 */
require_once __DIR__ . '/doc_common.php';

function inv_ensure_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS inventory_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        item_code VARCHAR(40) NOT NULL,
        name VARCHAR(200) NOT NULL,
        category VARCHAR(80) NOT NULL DEFAULT '',
        unit VARCHAR(20) NOT NULL DEFAULT 'Nos',
        location VARCHAR(80) NOT NULL DEFAULT '',
        current_stock DECIMAL(14,3) NOT NULL DEFAULT 0,
        min_stock DECIMAL(14,3) NOT NULL DEFAULT 0,
        notes VARCHAR(255) NOT NULL DEFAULT '',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_inv_code (item_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS inventory_movements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        item_id INT NOT NULL,
        move_type VARCHAR(6) NOT NULL,
        qty DECIMAL(14,3) NOT NULL,
        balance_after DECIMAL(14,3) NOT NULL,
        reference VARCHAR(100) NOT NULL DEFAULT '',
        job_id INT NULL,
        remark VARCHAR(255) NOT NULL DEFAULT '',
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_mv_item (item_id, id),
        KEY idx_mv_date (created_at),
        CONSTRAINT fk_mv_item FOREIGN KEY (item_id) REFERENCES inventory_items(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

function jobs_ensure_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS production_jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_no VARCHAR(30) NOT NULL,
        company_id INT NULL,
        client_name VARCHAR(255) NOT NULL,
        order_ref VARCHAR(100) NOT NULL DEFAULT '',
        title VARCHAR(255) NOT NULL,
        qty DECIMAL(10,2) NOT NULL DEFAULT 1,
        status VARCHAR(20) NOT NULL DEFAULT 'new',
        priority VARCHAR(10) NOT NULL DEFAULT 'normal',
        start_date DATE NULL,
        dispatch_date DATE NULL,
        dispatched_on DATE NULL,
        remarks VARCHAR(500) NOT NULL DEFAULT '',
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_job_no (job_no),
        KEY idx_job_status (status, dispatch_date),
        KEY idx_job_company (company_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS production_job_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id INT NOT NULL,
        from_status VARCHAR(20) NOT NULL DEFAULT '',
        to_status VARCHAR(20) NOT NULL,
        note VARCHAR(255) NOT NULL DEFAULT '',
        changed_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_joblog_job (job_id, id),
        CONSTRAINT fk_joblog_job FOREIGN KEY (job_id) REFERENCES production_jobs(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

function followup_ensure_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS quotation_followups (
        quotation_id INT NOT NULL PRIMARY KEY,
        status VARCHAR(10) NOT NULL DEFAULT 'pending',
        sent_on DATE NULL,
        next_follow_up DATE NULL,
        lost_reason VARCHAR(40) NOT NULL DEFAULT '',
        lost_note VARCHAR(500) NOT NULL DEFAULT '',
        competitor VARCHAR(120) NOT NULL DEFAULT '',
        client_po_no VARCHAR(100) NOT NULL DEFAULT '',
        closed_on DATE NULL,
        updated_by INT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_fu_status (status, next_follow_up)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS quotation_followup_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        quotation_id INT NOT NULL,
        contacted_on DATE NOT NULL,
        mode VARCHAR(10) NOT NULL DEFAULT 'call',
        remark VARCHAR(500) NOT NULL DEFAULT '',
        next_follow_up DATE NULL,
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_fulog_q (quotation_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** Reason codes for "why did we not get the PO". Kept here so server and screen use the same words. */
function followup_reasons(): array
{
    return [
        'price' => 'Price too high',
        'competitor' => 'Went with a competitor',
        'delay' => 'Delivery time too long',
        'budget' => 'Budget not approved / project on hold',
        'no_requirement' => 'Requirement cancelled',
        'spec' => 'Specification did not match',
        'no_response' => 'No response from client',
        'other' => 'Other',
    ];
}

function erp_user_id(mysqli $conn): ?int
{
    $u = erp_current_user($conn);
    return $u ? (int) $u['id'] : null;
}

function erp_fail(string $message, int $code = 400): void
{
    doc_json(['success' => false, 'message' => $message], $code);
}

// ---------------------------------------------------------------------------------------------- activity feed + quotation PO date

/** One row per thing a person did (created / updated / deleted / e-mailed ...). The admin dashboard shows the newest rows. */
function activity_ensure_table(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS erp_activity (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        action VARCHAR(20) NOT NULL,          -- created | updated | deleted | emailed | moved | status
        entity VARCHAR(20) NOT NULL,          -- quotation | pi | po | ledger | inventory | job | followup
        entity_id INT NULL,
        label VARCHAR(200) NOT NULL DEFAULT '',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_act_time (id),
        KEY idx_act_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** Never lets a logging problem break the real save. */
function erp_log_activity(mysqli $conn, string $action, string $entity, ?int $entityId, string $label): void
{
    try {
        activity_ensure_table($conn);
        $uid = erp_user_id($conn);
        $label = mb_substr($label, 0, 200);
        $stmt = $conn->prepare("INSERT INTO erp_activity (user_id, action, entity, entity_id, label) VALUES (?,?,?,?,?)");
        $stmt->bind_param('issis', $uid, $action, $entity, $entityId, $label);
        $stmt->execute();
        $stmt->close();
    } catch (Throwable $e) {
        // activity feed is a convenience; ignore
    }
}

/** quotation_anfd.po_date — added automatically the first time it is needed. */
function quotation_ensure_po_date(mysqli $conn): void
{
    static $done = false;
    if ($done) return;
    $r = $conn->query("SHOW COLUMNS FROM quotation_anfd LIKE 'po_date'");
    if ($r && $r->num_rows === 0) $conn->query("ALTER TABLE quotation_anfd ADD COLUMN po_date DATE NULL AFTER po_number");
    $done = true;
}
