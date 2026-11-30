<?php
// GET get_next_po_number.php  ->  { success: true, data: { po_number: "RAJ/26-27/001" } }
// What the PO page shows for a new purchase order. save_po.php re-derives it at save time,
// so two people saving at once can never end up with the same number.
require_once __DIR__ . '/po_common.php';
po_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
po_strict_mysqli();
po_ensure_tables($conn);
po_json(["success" => true, "data" => ["po_number" => po_next_number($conn)]]);
