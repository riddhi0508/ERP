<?php
// GET get_next_pi_number.php -> { success, data: { pi_number: "023 / 2026-27", pi_fy: "2026-27", pi_date: "2026-09-30" } }
// What the wizard shows for a new PI. save_pi.php assigns the real number inside the save, so two people
// saving at once can never end up with the same one.
require_once __DIR__ . '/pi_common.php';
doc_boot('GET, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
pi_ensure_schema($conn);
$next = pi_next_number($conn);
doc_json(["success" => true, "data" => ["pi_number" => $next['number'], "pi_fy" => $next['fy'], "pi_date" => date('Y-m-d')]]);
