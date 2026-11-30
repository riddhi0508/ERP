<?php
// auth_api.php — login, first-time setup, who am I, logout, change my password.
//
//   GET  ?action=status            -> { needs_setup }            (no users exist yet)
//   POST ?action=setup             { full_name, username, password }   only while there are NO users -> first admin
//   POST ?action=login             { username, password }        -> { token, user }
//   GET  ?action=me                -> { user }                   (needs token)
//   POST ?action=logout
//   POST ?action=change_password   { current_password, new_password }
//
// Response envelope: { success, data } like every other endpoint.

require_once(__DIR__ . "/../config/database.php");
erp_ensure_auth_tables($conn);

function auth_fail(string $message, int $code = 200): void
{
    erp_json(['success' => false, 'message' => $message], $code);
}

$action = (string) ($_GET['action'] ?? '');
$in = erp_body();

function user_count(mysqli $conn): int
{
    $r = $conn->query("SELECT COUNT(*) c FROM erp_users");
    return $r ? (int) $r->fetch_assoc()['c'] : 0;
}

switch ($action) {
    case 'status':
        erp_json(['success' => true, 'data' => ['needs_setup' => user_count($conn) === 0]]);

    case 'setup': {
        if (user_count($conn) > 0) auth_fail('Setup is already done. Please log in.');
        $name = trim((string) ($in['full_name'] ?? ''));
        $username = strtolower(trim((string) ($in['username'] ?? '')));
        $password = (string) ($in['password'] ?? '');
        if ($name === '') auth_fail('Enter your name.');
        if (!erp_valid_username($username)) auth_fail('Username: 3-40 letters, numbers, dot, dash or underscore.');
        if (strlen($password) < 6) auth_fail('Password must be at least 6 characters.');
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $conn->prepare("INSERT INTO erp_users (username, full_name, password_hash, role) VALUES (?, ?, ?, 'admin')");
        $stmt->bind_param('sss', $username, $name, $hash);
        if (!$stmt->execute()) auth_fail('Could not create the admin account.', 500);
        $id = (int) $stmt->insert_id;
        $stmt->close();
        $token = erp_new_token($conn, $id);
        $u = ['id' => $id, 'username' => $username, 'full_name' => $name, 'role' => 'admin', 'is_active' => 1, 'last_login_at' => null];
        erp_json(['success' => true, 'data' => ['token' => $token, 'user' => erp_public_user($u, [])]]);
    }

    case 'login': {
        $username = strtolower(trim((string) ($in['username'] ?? '')));
        $password = (string) ($in['password'] ?? '');
        $stmt = $conn->prepare("SELECT *, (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked FROM erp_users WHERE username = ?");
        $stmt->bind_param('s', $username);
        $stmt->execute();
        $u = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if ($u && (int) $u['is_locked'] === 1) auth_fail('Too many wrong attempts. Try again in 10 minutes.', 429);
        if (!$u || !password_verify($password, $u['password_hash'])) {
            if ($u) {
                $fails = (int) $u['failed_logins'] + 1;
                if ($fails >= 5) {
                    $conn->query("UPDATE erp_users SET failed_logins = 0, locked_until = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE id = " . (int) $u['id']);
                } else {
                    $conn->query("UPDATE erp_users SET failed_logins = " . $fails . " WHERE id = " . (int) $u['id']);
                }
            }
            auth_fail('Wrong username or password.');
        }
        if (!(int) $u['is_active']) auth_fail('This account is switched off. Ask the admin.');

        $conn->query("UPDATE erp_users SET failed_logins = 0, locked_until = NULL, last_login_at = NOW() WHERE id = " . (int) $u['id']);
        $token = erp_new_token($conn, (int) $u['id']);
        erp_json(['success' => true, 'data' => ['token' => $token, 'user' => erp_public_user($u, erp_load_permissions($conn, (int) $u['id']))]]);
    }

    case 'me': {
        $user = erp_current_user($conn);
        if (!$user) erp_json(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Please log in.'], 401);
        erp_json(['success' => true, 'data' => ['user' => erp_public_user($user, $user['permissions'])]]);
    }

    case 'logout': {
        $token = erp_token_from_request();
        if ($token !== '') {
            $hash = hash('sha256', $token);
            $stmt = $conn->prepare("DELETE FROM erp_tokens WHERE token_hash = ?");
            $stmt->bind_param('s', $hash);
            $stmt->execute();
        }
        erp_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'change_password': {
        $user = erp_current_user($conn);
        if (!$user) erp_json(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Please log in.'], 401);
        $current = (string) ($in['current_password'] ?? '');
        $new = (string) ($in['new_password'] ?? '');
        if (strlen($new) < 6) auth_fail('New password must be at least 6 characters.');
        $stmt = $conn->prepare("SELECT password_hash FROM erp_users WHERE id = ?");
        $stmt->bind_param('i', $user['id']);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$row || !password_verify($current, $row['password_hash'])) auth_fail('Your current password is wrong.');
        $hash = password_hash($new, PASSWORD_DEFAULT);
        $stmt = $conn->prepare("UPDATE erp_users SET password_hash = ? WHERE id = ?");
        $stmt->bind_param('si', $hash, $user['id']);
        $stmt->execute();
        $stmt->close();
        // sign out every other device
        $keep = hash('sha256', erp_token_from_request());
        $stmt = $conn->prepare("DELETE FROM erp_tokens WHERE user_id = ? AND token_hash <> ?");
        $stmt->bind_param('is', $user['id'], $keep);
        $stmt->execute();
        erp_json(['success' => true, 'data' => new stdClass()]);
    }

    default:
        auth_fail('Invalid action.', 400);
}
