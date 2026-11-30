-- Optional: the PO endpoints create these tables automatically on first use (po_common.php).
-- Run this only if you prefer to create them by hand.
CREATE TABLE IF NOT EXISTS purchase_orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    po_number VARCHAR(30) NOT NULL,
    po_date DATE NOT NULL,
    qt_ref_no VARCHAR(100) NOT NULL DEFAULT '',
    qt_ref_date DATE NULL,
    vendor_text TEXT NOT NULL,
    company_id INT NULL,
    payment_terms VARCHAR(255) NOT NULL DEFAULT '',
    delivery VARCHAR(255) NOT NULL DEFAULT '',
    total_basic DECIMAL(14,2) NOT NULL DEFAULT 0,
    gst_percent DECIMAL(5,2) NOT NULL DEFAULT 18,
    gst_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    total_with_gst DECIMAL(14,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_po_number (po_number),
    KEY idx_po_company (company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    po_id INT NOT NULL,
    sr_no INT NOT NULL,
    description TEXT NOT NULL,
    qty DECIMAL(14,3) NOT NULL DEFAULT 0,
    unit VARCHAR(30) NOT NULL DEFAULT '',
    rate DECIMAL(14,2) NOT NULL DEFAULT 0,
    amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    KEY idx_po_items_po (po_id),
    CONSTRAINT fk_po_items_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
