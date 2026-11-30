<?php
// webauthn_api.php — biometric sign-in (fingerprint / face / Windows Hello / phone passkey) for every ERP account, admins included.
// Each person registers their own devices (up to 5); nothing is shared between accounts.
//
//   GET  ?action=status                        (public)  -> { available, reason }
//   POST ?action=login_options  { username? }  (public)  -> WebAuthn request options (the device finds the account itself when username is empty)
//   POST ?action=login_verify   { id, clientDataJSON, authenticatorData, signature, userHandle? }   (public) -> { token, user }
//   POST ?action=register_options              (signed in)
//   POST ?action=register_verify { label, clientDataJSON, attestationObject }                      (signed in)
//   GET  ?action=list                          (signed in) -> my devices
//   GET  ?action=list_all                      (admin)     -> every account's devices
//   POST ?action=remove { id }                 (signed in) -> remove my device; an admin may remove anyone's
//
// Binary fields travel as base64url. Registering needs a normal sign-in first; the password stays as the fallback.
require_once __DIR__ . '/webauthn_common.php';
require_once __DIR__ . '/doc_common.php';
doc_boot('GET, POST, OPTIONS');
require_once __DIR__ . '/../config/database.php';
doc_strict_mysqli();
erp_ensure_auth_tables($conn);
wa_ensure_tables($conn);

const WA_MAX_PER_USER = 5;

$action = (string) ($_GET['action'] ?? '');
$in = erp_body();
$cfg = wa_config();

function wa_fail(string $message, int $code = 200): void
{
    erp_json(['success' => false, 'message' => $message], $code);
}

function wa_need_user(mysqli $conn): array
{
    $u = erp_current_user($conn);
    if (!$u) erp_json(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Please log in.'], 401);
    return $u;
}

function wa_need_available(): void
{
    $why = wa_unavailable_reason();
    if ($why !== null) wa_fail($why);
}

switch ($action) {
    case 'status': {
        $why = wa_unavailable_reason();
        erp_json(['success' => true, 'data' => ['available' => $why === null, 'reason' => $why ?? '']]);
    }

    case 'login_options': {
        wa_need_available();
        $allow = [];
        $username = strtolower(trim((string) ($in['username'] ?? '')));
        if ($username !== '') {
            $stmt = $conn->prepare("SELECT c.credential_id FROM erp_webauthn_credentials c JOIN erp_users u ON u.id = c.user_id WHERE u.username = ? AND u.is_active = 1");
            $stmt->bind_param('s', $username);
            $stmt->execute();
            $res = $stmt->get_result();
            while ($r = $res->fetch_assoc()) $allow[] = ['type' => 'public-key', 'id' => $r['credential_id']];
            $stmt->close();
        }
        erp_json(['success' => true, 'data' => [
            'challenge' => wa_new_challenge($conn, 'login', null),
            'rpId' => $cfg['rp_id'],
            'timeout' => 60000,
            'userVerification' => 'required',
            'allowCredentials' => $allow,        // empty = any passkey for this site (usernameless)
        ]]);
    }

    case 'login_verify': {
        wa_need_available();
        try {
            $credId = (string) ($in['id'] ?? '');
            $clientData = wa_b64u_decode((string) ($in['clientDataJSON'] ?? ''));
            $authData = wa_b64u_decode((string) ($in['authenticatorData'] ?? ''));
            $signature = wa_b64u_decode((string) ($in['signature'] ?? ''));
            $cd = json_decode($clientData, true);
            $challenge = is_array($cd) ? (string) ($cd['challenge'] ?? '') : '';
            if ($credId === '' || $challenge === '') wa_fail('Biometric sign-in failed. Please try again or use your password.');
            wa_consume_challenge($conn, $challenge, 'login');

            $stmt = $conn->prepare("SELECT c.id AS cred_row, c.public_key_pem, c.sign_count, u.*
                                      FROM erp_webauthn_credentials c JOIN erp_users u ON u.id = c.user_id WHERE c.credential_id = ?");
            $stmt->bind_param('s', $credId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) wa_fail('This fingerprint / face is not registered here. Use your password, then register it from the account menu.');
            if (!(int) $row['is_active']) wa_fail('This account is switched off. Ask the admin.');
            $handle = (string) ($in['userHandle'] ?? '');
            if ($handle !== '' && wa_b64u_decode($handle) !== (string) $row['id']) wa_fail('Biometric sign-in failed. Please try again or use your password.');

            $count = wa_verify_assertion($clientData, $authData, $signature, $challenge, (string) $row['public_key_pem'], (int) $row['sign_count'], $cfg);
        } catch (RuntimeException $e) {
            wa_fail($e->getMessage());
        }
        $upd = $conn->prepare("UPDATE erp_webauthn_credentials SET sign_count = ?, last_used_at = NOW() WHERE id = ?");
        $upd->bind_param('ii', $count, $row['cred_row']);
        $upd->execute();
        $upd->close();
        $conn->query("UPDATE erp_users SET failed_logins = 0, locked_until = NULL, last_login_at = NOW() WHERE id = " . (int) $row['id']);
        $token = erp_new_token($conn, (int) $row['id']);
        erp_json(['success' => true, 'data' => ['token' => $token, 'user' => erp_public_user($row, erp_load_permissions($conn, (int) $row['id']))]]);
    }

    case 'register_options': {
        wa_need_available();
        $me = wa_need_user($conn);
        $stmt = $conn->prepare("SELECT credential_id FROM erp_webauthn_credentials WHERE user_id = ?");
        $stmt->bind_param('i', $me['id']);
        $stmt->execute();
        $res = $stmt->get_result();
        $exclude = [];
        while ($r = $res->fetch_assoc()) $exclude[] = ['type' => 'public-key', 'id' => $r['credential_id']];
        $stmt->close();
        if (count($exclude) >= WA_MAX_PER_USER) wa_fail('You already have ' . WA_MAX_PER_USER . ' devices registered. Remove one first.');
        erp_json(['success' => true, 'data' => [
            'challenge' => wa_new_challenge($conn, 'register', $me['id']),
            'rp' => ['id' => $cfg['rp_id'], 'name' => $cfg['rp_name']],
            'user' => ['id' => wa_b64u_encode((string) $me['id']), 'name' => $me['username'], 'displayName' => $me['full_name']],
            'pubKeyCredParams' => [['type' => 'public-key', 'alg' => -7], ['type' => 'public-key', 'alg' => -257]],
            'timeout' => 60000,
            'attestation' => 'none',
            'authenticatorSelection' => ['residentKey' => 'required', 'requireResidentKey' => true, 'userVerification' => 'required'],
            'excludeCredentials' => $exclude,
        ]]);
    }

    case 'register_verify': {
        wa_need_available();
        $me = wa_need_user($conn);
        try {
            $clientData = wa_b64u_decode((string) ($in['clientDataJSON'] ?? ''));
            $attestation = wa_b64u_decode((string) ($in['attestationObject'] ?? ''));
            $cd = json_decode($clientData, true);
            $challenge = is_array($cd) ? (string) ($cd['challenge'] ?? '') : '';
            $owner = wa_consume_challenge($conn, $challenge, 'register');
            if ($owner !== (int) $me['id']) wa_fail('This registration belongs to a different sign-in. Please start again.');
            [$credId, $pem, $count] = wa_verify_registration($clientData, $attestation, $challenge, $cfg);
        } catch (RuntimeException $e) {
            wa_fail($e->getMessage());
        }
        $n = $conn->query("SELECT COUNT(*) c FROM erp_webauthn_credentials WHERE user_id = " . (int) $me['id'])->fetch_assoc();
        if ((int) $n['c'] >= WA_MAX_PER_USER) wa_fail('You already have ' . WA_MAX_PER_USER . ' devices registered. Remove one first.');
        $label = mb_substr(trim((string) ($in['label'] ?? '')), 0, 80) ?: 'My device';
        try {
            $stmt = $conn->prepare("INSERT INTO erp_webauthn_credentials (user_id, credential_id, public_key_pem, sign_count, label) VALUES (?,?,?,?,?)");
            $stmt->bind_param('issis', $me['id'], $credId, $pem, $count, $label);
            $stmt->execute();
            $stmt->close();
        } catch (mysqli_sql_exception $e) {
            if ((int) $e->getCode() === 1062) wa_fail('This device is already registered.');
            throw $e;
        }
        erp_json(['success' => true, 'data' => new stdClass()]);
    }

    case 'list':
    case 'list_all': {
        $me = wa_need_user($conn);
        $all = $action === 'list_all';
        if ($all && !$me['is_admin']) erp_json(['success' => false, 'message' => "You don't have access to this."], 403);
        $sql = "SELECT c.id, c.user_id, u.username, u.full_name, c.label, c.created_at, c.last_used_at
                  FROM erp_webauthn_credentials c JOIN erp_users u ON u.id = c.user_id"
             . ($all ? "" : " WHERE c.user_id = " . (int) $me['id']) . " ORDER BY u.full_name, c.id";
        $rows = $conn->query($sql)->fetch_all(MYSQLI_ASSOC);
        foreach ($rows as &$r) { $r['id'] = (int) $r['id']; $r['user_id'] = (int) $r['user_id']; }
        erp_json(['success' => true, 'data' => $rows]);
    }

    case 'remove': {
        $me = wa_need_user($conn);
        $id = (int) ($in['id'] ?? 0);
        if ($me['is_admin']) {
            $stmt = $conn->prepare("DELETE FROM erp_webauthn_credentials WHERE id = ?");
            $stmt->bind_param('i', $id);
        } else {
            $stmt = $conn->prepare("DELETE FROM erp_webauthn_credentials WHERE id = ? AND user_id = ?");
            $stmt->bind_param('ii', $id, $me['id']);
        }
        $stmt->execute();
        $stmt->close();
        erp_json(['success' => true, 'data' => new stdClass()]);
    }

    default:
        wa_fail('Invalid action.', 400);
}
