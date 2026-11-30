<?php
// inventory_api.php — stock levels, stock in / out log, low-stock alerts. No prices anywhere (staff may use this module).
//
//   GET  ?action=summary                       -> { items, low, out, movements_today }
//   GET  ?action=list[&search=&status=low|out|need|ok&category=]   -> { items, categories }
//   GET  ?action=movements[&item_id=&limit=]   -> the stock in / out log (newest first)
//   POST ?action=save_item   { id?, item_code, name, category, unit, location, min_stock, notes, opening_stock? }
//   POST ?action=archive_item { id, is_active }
//   POST ?action=move        { item_id, move_type: in|out|adjust, qty, reference, remark, job_id? }
//
// Stock never goes negative: an OUT bigger than the stock is refused. "adjust" sets the stock to a counted figure.
require_once __DIR__ . '/erp_v2_common.php';
doc_boot('GET, POST, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
inv_ensure_tables($conn);

$action = (string) ($_GET['action'] ?? '');
$in = erp_body();
$uid = erp_user_id($conn);

function inv_status(float $stock, float $min): string
{
    if ($stock <= 0) return 'out';
    if ($stock <= $min) return 'low';
    return 'ok';
}

function inv_row(array $r): array
{
    $stock = (float) $r['current_stock'];
    $min = (float) $r['min_stock'];
    return [
        'id' => (int) $r['id'], 'item_code' => $r['item_code'], 'name' => $r['name'], 'category' => $r['category'],
        'unit' => $r['unit'], 'location' => $r['location'], 'current_stock' => $stock, 'min_stock' => $min,
        'notes' => $r['notes'], 'is_active' => (bool) (int) $r['is_active'], 'status' => inv_status($stock, $min),
    ];
}

function inv_qty_text(float $q): string
{
    return rtrim(rtrim(number_format($q, 3, '.', ''), '0'), '.');
}

function inv_record_move(mysqli $conn, int $itemId, string $type, float $qty, string $reference, string $remark, ?int $jobId, ?int $uid): array
{
    // Lock the item row so two people moving the same item at once cannot overwrite each other.
    $stmt = $conn->prepare("SELECT current_stock FROM inventory_items WHERE id = ? AND is_active = 1 FOR UPDATE");
    $stmt->bind_param('i', $itemId);
    $stmt->execute();
    $item = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$item) throw new RuntimeException('Item not found (or switched off).');
    $stock = (float) $item['current_stock'];
    if ($type === 'in') $new = $stock + $qty;
    elseif ($type === 'out') {
        if ($qty > $stock + 0.0005) throw new RuntimeException('Only ' . inv_qty_text($stock) . ' in stock — you cannot take out ' . inv_qty_text($qty) . '.');
        $new = $stock - $qty;
    } else $new = $qty;   // adjust = counted stock
    $new = round($new, 3);
    $upd = $conn->prepare("UPDATE inventory_items SET current_stock = ? WHERE id = ?");
    $upd->bind_param('di', $new, $itemId);
    $upd->execute();
    $upd->close();
    $ins = $conn->prepare("INSERT INTO inventory_movements (item_id, move_type, qty, balance_after, reference, job_id, remark, created_by) VALUES (?,?,?,?,?,?,?,?)");
    $ins->bind_param('isddsisi', $itemId, $type, $qty, $new, $reference, $jobId, $remark, $uid);
    $ins->execute();
    $ins->close();
    return ['balance' => $new];
}

switch ($action) {
    case 'summary': {
        $r = $conn->query("SELECT COUNT(*) items, SUM(current_stock <= 0) outs, SUM(current_stock > 0 AND current_stock <= min_stock) lows
                             FROM inventory_items WHERE is_active = 1")->fetch_assoc();
        $m = $conn->query("SELECT COUNT(*) c FROM inventory_movements WHERE DATE(created_at) = CURDATE()")->fetch_assoc();
        doc_json(['success' => true, 'data' => [
            'items' => (int) $r['items'], 'low' => (int) $r['lows'], 'out' => (int) $r['outs'], 'movements_today' => (int) $m['c'],
        ]]);
    }

    case 'list': {
        $where = ['1=1'];
        $types = '';
        $vals = [];
        if (($_GET['include_inactive'] ?? '') !== '1') $where[] = 'is_active = 1';
        $search = trim((string) ($_GET['search'] ?? ''));
        if ($search !== '') { $where[] = '(name LIKE ? OR item_code LIKE ? OR location LIKE ?)'; $like = "%$search%"; $types .= 'sss'; array_push($vals, $like, $like, $like); }
        $cat = trim((string) ($_GET['category'] ?? ''));
        if ($cat !== '') { $where[] = 'category = ?'; $types .= 's'; $vals[] = $cat; }
        $status = (string) ($_GET['status'] ?? '');
        if ($status === 'out') $where[] = 'current_stock <= 0';
        elseif ($status === 'low') $where[] = '(current_stock > 0 AND current_stock <= min_stock)';
        elseif ($status === 'need') $where[] = 'current_stock <= min_stock';   // low OR out: what the dashboard card counts
        elseif ($status === 'ok') $where[] = 'current_stock > min_stock';
        $stmt = $conn->prepare("SELECT * FROM inventory_items WHERE " . implode(' AND ', $where) . " ORDER BY (current_stock <= min_stock) DESC, name ASC");
        if ($types !== '') $stmt->bind_param($types, ...$vals);
        $stmt->execute();
        $rows = array_map('inv_row', $stmt->get_result()->fetch_all(MYSQLI_ASSOC));
        $stmt->close();
        $cats = [];
        $c = $conn->query("SELECT DISTINCT category FROM inventory_items WHERE category <> '' ORDER BY category");
        while ($r = $c->fetch_assoc()) $cats[] = $r['category'];
        doc_json(['success' => true, 'data' => ['items' => $rows, 'categories' => $cats]]);
    }

    case 'movements': {
        $limit = min(500, max(1, (int) ($_GET['limit'] ?? 100)));
        $itemId = (int) ($_GET['item_id'] ?? 0);
        jobs_ensure_tables($conn);   // the log joins production_jobs
        $sql = "SELECT m.id, m.item_id, i.item_code, i.name AS item_name, i.unit, m.move_type, m.qty, m.balance_after, m.reference, m.job_id,
                       j.job_no, m.remark, u.full_name AS by_name, m.created_at
                  FROM inventory_movements m
                  JOIN inventory_items i ON i.id = m.item_id
                  LEFT JOIN production_jobs j ON j.id = m.job_id
                  LEFT JOIN erp_users u ON u.id = m.created_by"
             . ($itemId > 0 ? " WHERE m.item_id = ?" : "") . " ORDER BY m.id DESC LIMIT ?";
        $stmt = $conn->prepare($sql);
        if ($itemId > 0) $stmt->bind_param('ii', $itemId, $limit); else $stmt->bind_param('i', $limit);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        foreach ($rows as &$r) { $r['qty'] = (float) $r['qty']; $r['balance_after'] = (float) $r['balance_after']; }
        doc_json(['success' => true, 'data' => $rows]);
    }

    case 'save_item': {
        $id = (int) ($in['id'] ?? 0);
        $code = strtoupper(trim((string) ($in['item_code'] ?? '')));
        $name = trim((string) ($in['name'] ?? ''));
        $category = trim((string) ($in['category'] ?? ''));
        $unit = trim((string) ($in['unit'] ?? '')) ?: 'Nos';
        $location = trim((string) ($in['location'] ?? ''));
        $notes = trim((string) ($in['notes'] ?? ''));
        $min = max(0.0, (float) ($in['min_stock'] ?? 0));
        if ($name === '') erp_fail('Enter the item name.');
        if ($code === '' || !preg_match('/^[A-Z0-9._\/-]{1,40}$/', $code)) erp_fail('Item code: letters, numbers and . _ / - only (up to 40).');
        try {
            $conn->begin_transaction();
            if ($id > 0) {
                $stmt = $conn->prepare("UPDATE inventory_items SET item_code=?, name=?, category=?, unit=?, location=?, min_stock=?, notes=? WHERE id=?");
                $stmt->bind_param('sssssdsi', $code, $name, $category, $unit, $location, $min, $notes, $id);
                $stmt->execute();
                $stmt->close();
            } else {
                $stmt = $conn->prepare("INSERT INTO inventory_items (item_code, name, category, unit, location, min_stock, notes) VALUES (?,?,?,?,?,?,?)");
                $stmt->bind_param('sssssds', $code, $name, $category, $unit, $location, $min, $notes);
                $stmt->execute();
                $id = (int) $conn->insert_id;
                $stmt->close();
                $opening = max(0.0, (float) ($in['opening_stock'] ?? 0));
                if ($opening > 0) inv_record_move($conn, $id, 'in', $opening, 'Opening stock', '', null, $uid);
            }
            $conn->commit();
        } catch (mysqli_sql_exception $e) {
            try { $conn->rollback(); } catch (Throwable $ignored) {}
            if ((int) $e->getCode() === 1062) erp_fail('Another item already uses the code ' . $code . '.');
            throw $e;
        }
        doc_json(['success' => true, 'data' => ['id' => $id]]);
    }

    case 'archive_item': {
        $id = (int) ($in['id'] ?? 0);
        $active = !empty($in['is_active']) ? 1 : 0;
        $stmt = $conn->prepare("UPDATE inventory_items SET is_active = ? WHERE id = ?");
        $stmt->bind_param('ii', $active, $id);
        $stmt->execute();
        $stmt->close();
        doc_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'move': {
        $itemId = (int) ($in['item_id'] ?? 0);
        $type = (string) ($in['move_type'] ?? '');
        $qty = (float) ($in['qty'] ?? 0);
        if (!in_array($type, ['in', 'out', 'adjust'], true)) erp_fail('Choose Stock in, Stock out or Adjust.');
        if ($type === 'adjust' ? $qty < 0 : $qty <= 0) erp_fail($type === 'adjust' ? 'The counted stock cannot be negative.' : 'Enter a quantity above zero.');
        $reference = mb_substr(trim((string) ($in['reference'] ?? '')), 0, 100);
        $remark = mb_substr(trim((string) ($in['remark'] ?? '')), 0, 255);
        if ($type === 'adjust' && $remark === '') erp_fail('Write a short reason for the stock adjustment.');
        $jobId = (int) ($in['job_id'] ?? 0) ?: null;
        try {
            $conn->begin_transaction();
            $res = inv_record_move($conn, $itemId, $type, $qty, $reference, $remark, $jobId, $uid);
            $conn->commit();
        } catch (RuntimeException $e) {
            try { $conn->rollback(); } catch (Throwable $ignored) {}
            erp_fail($e->getMessage());
        }
        doc_json(['success' => true, 'data' => $res]);
    }

    default:
        erp_fail('Invalid action.');
}
