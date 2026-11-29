-- OPTIONAL. Every endpoint creates what it needs the first time it runs, so you do not have to run this file.
-- Reference only. The one change to an EXISTING table is at the end (quotation PO date); the app also does it automatically.

CREATE TABLE IF NOT EXISTS inventory_items (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS inventory_movements (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS production_jobs (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS production_job_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    job_id INT NOT NULL,
    from_status VARCHAR(20) NOT NULL DEFAULT '',
    to_status VARCHAR(20) NOT NULL,
    note VARCHAR(255) NOT NULL DEFAULT '',
    changed_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_joblog_job (job_id, id),
    CONSTRAINT fk_joblog_job FOREIGN KEY (job_id) REFERENCES production_jobs(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS quotation_followups (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS quotation_followup_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quotation_id INT NOT NULL,
    contacted_on DATE NOT NULL,
    mode VARCHAR(10) NOT NULL DEFAULT 'call',
    remark VARCHAR(500) NOT NULL DEFAULT '',
    next_follow_up DATE NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_fulog_q (quotation_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS erp_activity (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    action VARCHAR(20) NOT NULL,          -- created | updated | deleted | emailed | moved | status
    entity VARCHAR(20) NOT NULL,          -- quotation | pi | po | ledger | inventory | job | followup
    entity_id INT NULL,
    label VARCHAR(200) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_act_time (id),
    KEY idx_act_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS erp_email_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    doc_type VARCHAR(12) NOT NULL,              -- quotation | pi | po
    doc_id INT NOT NULL,
    doc_number VARCHAR(60) NOT NULL DEFAULT '',
    to_email VARCHAR(500) NOT NULL,
    cc_email VARCHAR(500) NOT NULL DEFAULT '',
    subject VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL,                -- sent | failed
    error VARCHAR(500) NOT NULL DEFAULT '',
    sent_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_email_doc (doc_type, doc_id, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS erp_webauthn_credentials (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    credential_id VARCHAR(400) NOT NULL,
    public_key_pem TEXT NOT NULL,
    sign_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
    label VARCHAR(80) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_used_at DATETIME NULL,
    UNIQUE KEY uq_wa_cred (credential_id(255)),
    KEY idx_wa_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS erp_webauthn_challenges (
    challenge CHAR(43) NOT NULL PRIMARY KEY,
    purpose VARCHAR(10) NOT NULL,
    user_id INT NULL,
    expires_at DATETIME NOT NULL,
    KEY idx_wa_ch_exp (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Quotations: PO date (when the client PO was received). The old pi_number column is kept but no longer used.
ALTER TABLE quotation_anfd ADD COLUMN po_date DATE NULL AFTER po_number;
