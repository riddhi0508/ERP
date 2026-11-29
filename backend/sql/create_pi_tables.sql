-- Optional: the PI endpoints create all of this automatically on first use (pi_common.php / doc_common.php).
-- Run it only if you prefer to create the objects by hand.

-- 1) GST number on the companies (used by the Proforma Invoice module)
ALTER TABLE company_list ADD COLUMN gst_number VARCHAR(15) NOT NULL DEFAULT '' AFTER company_phone;

-- 2) Proforma invoices
CREATE TABLE IF NOT EXISTS proforma_invoices (
    id INT AUTO_INCREMENT PRIMARY KEY,
    pi_fy CHAR(7) NOT NULL,                 -- financial year of the number, e.g. 2026-27
    pi_seq INT NOT NULL,                    -- running number inside that year (restarts every 1 April)
    pi_number VARCHAR(30) NOT NULL,         -- printed number, e.g. 023 / 2026-27
    pi_date DATE NOT NULL,
    po_number VARCHAR(100) NOT NULL DEFAULT '',
    po_date DATE NULL,
    company_id INT NOT NULL,
    company_name VARCHAR(255) NOT NULL,     -- snapshot of the company when the PI was issued
    company_address TEXT NOT NULL,
    gst_number VARCHAR(15) NOT NULL DEFAULT '',
    gst_mode VARCHAR(10) NOT NULL,          -- IGST (outside Gujarat) | CGST_SGST (inside Gujarat)
    material_value DECIMAL(14,2) NOT NULL DEFAULT 0,
    igst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    cgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    sgst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    invoice_value DECIMAL(14,2) NOT NULL DEFAULT 0,
    advance DECIMAL(14,2) NOT NULL DEFAULT 0,
    balance_due DECIMAL(14,2) NOT NULL DEFAULT 0,
    pbg_percent DECIMAL(4,1) NOT NULL DEFAULT 0,
    pbg_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    net_payable DECIMAL(14,2) NOT NULL DEFAULT 0,
    payment_terms VARCHAR(255) NOT NULL DEFAULT '',
    delivery_terms VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pi_fy_seq (pi_fy, pi_seq),
    KEY idx_pi_company (company_id, pi_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS proforma_invoice_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    pi_id INT NOT NULL,
    sr_no INT NOT NULL,
    description TEXT NOT NULL,
    qty DECIMAL(14,3) NOT NULL DEFAULT 0,
    unit VARCHAR(30) NOT NULL DEFAULT '',
    rate DECIMAL(14,2) NOT NULL DEFAULT 0,
    amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    KEY idx_pi_items_pi (pi_id),
    CONSTRAINT fk_pi_items_pi FOREIGN KEY (pi_id) REFERENCES proforma_invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3) Company ledger: receipts / adjustments (invoices and their advances are read from proforma_invoices)
CREATE TABLE IF NOT EXISTS ledger_entries (
    id INT AUTO_INCREMENT PRIMARY KEY,
    company_id INT NOT NULL,
    entry_date DATE NOT NULL,
    direction VARCHAR(6) NOT NULL,          -- credit (money received) | debit (charge / adjustment)
    amount DECIMAL(14,2) NOT NULL,
    reference VARCHAR(100) NOT NULL DEFAULT '',
    narration VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_ledger_company (company_id, entry_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
