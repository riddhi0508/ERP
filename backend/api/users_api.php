<?php
// users_api.php — ADMIN ONLY: staff accounts and what each staff member may use.
//
//   GET  ?action=catalog                       modules, actions, presets, locked list
//   GET  ?action=list                          all users with their permissions
//   GET  ?action=get&id=                       one user
//   POST ?action=create            { full_name, username, password, role }
//   POST ?action=update            { id, full_name, username, role, is_active }
//   POST ?action=set_password      { id, new_password }
//   POST ?action=save_permissions  { id, permissions: ["purchase_orders.view", ...] }
//
// "Admin only" is enforced centrally (auth_common.php -> erp_rule(): anything unlisted is admin-only).

require_once(__DIR__ . "/../config/database.php");
erp_ensure_auth_tables($conn);

function users_fail(string $message, int $code = 200): void
{
    erp_json(['success' => false, 'message' => $message], $code);
}

function active_admin_count(mysqli $conn, int $exceptId = 0): int
{
    $r = $conn->query("SELECT COUNT(*) c FROM erp_users WHERE role='admin' AND is_active=1 AND id <> " . $exceptId);
    return $r ? (int) $r->fetch_assoc()['c'] : 0;
}

function load_user(mysqli $conn, int $id): ?array
{
    $stmt = $conn->prepare("SELECT id, username, full_name, role, is_active, last_login_at FROM erp_users WHERE id = ?");
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $u = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $u ?: null;
}

$me = erp_current_user($conn);
$action = (string) ($_GET['action'] ?? '');
$in = erp_body();

switch ($action) {
    case 'catalog':
        erp_json(['success' => true, 'data' => erp_catalog()]);

    case 'list': {
        $res = $conn->query("SELECT id, username, full_name, role, is_active, last_login_at FROM erp_users ORDER BY role, full_name");
        $users = [];
        while ($u = $res->fetch_assoc()) {
            $users[] = erp_public_user($u, erp_load_permissions($conn, (int) $u['id']));
        }
        erp_json(['success' => true, 'data' => $users]);
    }

    case 'get': {
        $u = load_user($conn, (int) ($_GET['id'] ?? 0));
        if (!$u) users_fail('User not found.', 404);
        erp_json(['success' => true, 'data' => erp_public_user($u, erp_load_permissions($conn, (int) $u['id']))]);
    }

    case 'create': {
        $name = trim((string) ($in['full_name'] ?? ''));
        $username = strtolower(trim((string) ($in['username'] ?? '')));
        $password = (string) ($in['password'] ?? '');
        $role = ($in['role'] ?? 'staff') === 'admin' ? 'admin' : 'staff';
        if ($name === '') users_fail('Enter the name.');
        if (!erp_valid_username($username)) users_fail('Username: 3-40 letters, numbers, dot, dash or underscore.');
        if (strlen($password) < 6) users_fail('Password must be at least 6 characters.');
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $conn->prepare("INSERT INTO erp_users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)");
        $stmt->bind_param('ssss', $username, $name, $hash, $role);
        if (!$stmt->execute()) users_fail($conn->errno === 1062 ? 'That username is already taken.' : 'Could not create the user.');
        $id = (int) $stmt->insert_id;
        $stmt->close();
        erp_json(['success' => true, 'data' => erp_public_user(load_user($conn, $id), [])]);
    }

    case 'update': {
        $id = (int) ($in['id'] ?? 0);
        $u = load_user($conn, $id);
        if (!$u) users_fail('User not found.', 404);
        $name = trim((string) ($in['full_name'] ?? $u['full_name']));
        $username = strtolower(trim((string) ($in['username'] ?? $u['username'])));
        $role = ($in['role'] ?? $u['role']) === 'admin' ? 'admin' : 'staff';
        $active = array_key_exists('is_active', $in) ? ((int) !!$in['is_active']) : (int) $u['is_active'];
        if ($name === '') users_fail('Enter the name.');
        if (!erp_valid_username($username)) users_fail('Username: 3-40 letters, numbers, dot, dash or underscore.');
        if ($id === $me['id'] && (!$active || $role !== 'admin')) users_fail("You can't switch off or demote your own account.");
        if ($u['role'] === 'admin' && ($role !== 'admin' || !$active) && active_admin_count($conn, $id) === 0) {
            users_fail('There must always be at least one active admin.');
        }
        $stmt = $conn->prepare("UPDATE erp_users SET full_name = ?, username = ?, role = ?, is_active = ? WHERE id = ?");
        $stmt->bind_param('sssii', $name, $username, $role, $active, $id);
        if (!$stmt->execute()) users_fail($conn->errno === 1062 ? 'That username is already taken.' : 'Could not save.');
        $stmt->close();
        if (!$active) $conn->query("DELETE FROM erp_tokens WHERE user_id = " . $id);   // kick them out right now
        erp_json(['success' => true, 'data' => erp_public_user(load_user($conn, $id), erp_load_permissions($conn, $id))]);
    }

    case 'set_password': {
        $id = (int) ($in['id'] ?? 0);
        $new = (string) ($in['new_password'] ?? '');
        if (!load_user($conn, $id)) users_fail('User not found.', 404);
        if (strlen($new) < 6) users_fail('Password must be at least 6 characters.');
        $hash = password_hash($new, PASSWORD_DEFAULT);
        $stmt = $conn->prepare("UPDATE erp_users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?");
        $stmt->bind_param('si', $hash, $id);
        $stmt->execute();
        $stmt->close();
        if ($id !== $me['id']) $conn->query("DELETE FROM erp_tokens WHERE user_id = " . $id);
        erp_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'save_permissions': {
        $id = (int) ($in['id'] ?? 0);
        $u = load_user($conn, $id);
        if (!$u) users_fail('User not found.', 404);
        if ($u['role'] === 'admin') users_fail('Admins can use everything; permissions apply to staff only.');
        $requested = is_array($in['permissions'] ?? null) ? array_map('strval', $in['permissions']) : [];
        [$clean, $warnings] = erp_clean_permissions($requested);

        $conn->begin_transaction();
        $conn->query("DELETE FROM erp_user_permissions WHERE user_id = " . $id);
        $stmt = $conn->prepare("INSERT INTO erp_user_permissions (user_id, perm_key) VALUES (?, ?)");
        foreach ($clean as $p) {
            $stmt->bind_param('is', $id, $p);
            $stmt->execute();
        }
        $stmt->close();
        $conn->commit();
        erp_json(['success' => true, 'data' => [
            'user' => erp_public_user(load_user($conn, $id), $clean),
            'warnings' => $warnings,
        ]]);
    }

    default:
        users_fail('Invalid action.', 400);
}
