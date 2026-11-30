<?php
/**
 * webauthn_common.php — a small, dependency-free WebAuthn (passkey / biometric) verifier.
 *
 * Supports ES256 (ECDSA P-256) and RS256 (Windows Hello on some PCs). Attestation is requested as "none" (we only need the
 * public key). Everything security-relevant is checked: challenge (single use, 5 minutes), origin, rpIdHash,
 * user-present + user-verified flags (the biometric / PIN check really happened), signature, and the signature counter.
 */

function wa_config(): array
{
    $file = __DIR__ . '/../config/webauthn.php';
    $cfg = is_file($file) ? require $file : [];
    $cfg = is_array($cfg) ? $cfg : [];
    $cfg['rp_id'] = strtolower(trim((string) ($cfg['rp_id'] ?? '')));
    $cfg['rp_name'] = (string) ($cfg['rp_name'] ?? 'ERP');
    $cfg['allowed_origins'] = array_values(array_filter(array_map(fn($o) => rtrim(strtolower(trim((string) $o)), '/'), (array) ($cfg['allowed_origins'] ?? []))));
    return $cfg;
}

/** null when biometric sign-in is usable, otherwise the reason. */
function wa_unavailable_reason(): ?string
{
    $c = wa_config();
    if ($c['rp_id'] === '' || count($c['allowed_origins']) === 0) return 'Biometric sign-in is not switched on yet: set rp_id and allowed_origins in config/webauthn.php.';
    if (filter_var($c['rp_id'], FILTER_VALIDATE_IP)) return 'Biometric sign-in cannot use an IP address. Open the ERP on a domain name over HTTPS and put that domain in config/webauthn.php.';
    return null;
}

function wa_b64u_encode(string $bin): string { return rtrim(strtr(base64_encode($bin), '+/', '-_'), '='); }
function wa_b64u_decode(string $s): string
{
    $out = base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
    if ($out === false) throw new RuntimeException('Bad encoding.');
    return $out;
}

function wa_ensure_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS erp_webauthn_credentials (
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS erp_webauthn_challenges (
        challenge CHAR(43) NOT NULL PRIMARY KEY,
        purpose VARCHAR(10) NOT NULL,
        user_id INT NULL,
        expires_at DATETIME NOT NULL,
        KEY idx_wa_ch_exp (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

function wa_new_challenge(mysqli $conn, string $purpose, ?int $userId): string
{
    $conn->query("DELETE FROM erp_webauthn_challenges WHERE expires_at < NOW()");
    $ch = wa_b64u_encode(random_bytes(32));
    $stmt = $conn->prepare("INSERT INTO erp_webauthn_challenges (challenge, purpose, user_id, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))");
    $stmt->bind_param('ssi', $ch, $purpose, $userId);
    $stmt->execute();
    $stmt->close();
    return $ch;
}

/** Single use: deleted as it is read, so a captured response cannot be replayed. Returns its user_id (or null) — throws if unknown / expired. */
function wa_consume_challenge(mysqli $conn, string $challenge, string $purpose): ?int
{
    $stmt = $conn->prepare("SELECT user_id FROM erp_webauthn_challenges WHERE challenge = ? AND purpose = ? AND expires_at > NOW()");
    $stmt->bind_param('ss', $challenge, $purpose);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $del = $conn->prepare("DELETE FROM erp_webauthn_challenges WHERE challenge = ?");
    $del->bind_param('s', $challenge);
    $del->execute();
    $affected = $del->affected_rows;
    $del->close();
    if (!$row || $affected < 1) throw new RuntimeException('This sign-in attempt expired. Please try again.');
    return $row['user_id'] !== null ? (int) $row['user_id'] : null;
}

// ---- CBOR (just enough for WebAuthn)
function wa_cbor_decode(string $d, int &$o = 0, int $depth = 0)
{
    if ($depth > 8 || $o >= strlen($d)) throw new RuntimeException('Bad CBOR data.');
    $init = ord($d[$o++]);
    $major = $init >> 5;
    $info = $init & 31;
    if ($info < 24) $len = $info;
    elseif ($info >= 24 && $info <= 27) {
        $n = [24 => 1, 25 => 2, 26 => 4, 27 => 8][$info];
        if ($o + $n > strlen($d)) throw new RuntimeException('Bad CBOR data.');
        $raw = substr($d, $o, $n);
        $o += $n;
        $len = $n === 1 ? ord($raw) : ($n === 2 ? unpack('n', $raw)[1] : ($n === 4 ? unpack('N', $raw)[1] : unpack('J', $raw)[1]));
    } else throw new RuntimeException('Unsupported CBOR data.');
    switch ($major) {
        case 0: return $len;
        case 1: return -1 - $len;
        case 2:
        case 3:
            if ($len < 0 || $o + $len > strlen($d)) throw new RuntimeException('Bad CBOR data.');
            $v = substr($d, $o, $len);
            $o += $len;
            return $v;
        case 4:
            if ($len > 1000) throw new RuntimeException('Bad CBOR data.');
            $a = [];
            for ($i = 0; $i < $len; $i++) $a[] = wa_cbor_decode($d, $o, $depth + 1);
            return $a;
        case 5:
            if ($len > 1000) throw new RuntimeException('Bad CBOR data.');
            $m = [];
            for ($i = 0; $i < $len; $i++) {
                $k = wa_cbor_decode($d, $o, $depth + 1);
                $m[$k] = wa_cbor_decode($d, $o, $depth + 1);
            }
            return $m;
        case 7:
            if ($info === 20) return false;
            if ($info === 21) return true;
            if ($info === 22 || $info === 23) return null;
            throw new RuntimeException('Unsupported CBOR data.');
    }
    throw new RuntimeException('Unsupported CBOR data.');
}

// ---- public key -> PEM
function wa_der(int $tag, string $content): string
{
    $l = strlen($content);
    $len = $l < 128 ? chr($l) : chr(0x80 | strlen(ltrim(pack('N', $l), "\0"))) . ltrim(pack('N', $l), "\0");
    return chr($tag) . $len . $content;
}
function wa_der_int(string $bin): string
{
    $bin = ltrim($bin, "\0");
    if ($bin === '' || (ord($bin[0]) & 0x80)) $bin = "\0" . $bin;
    return wa_der(0x02, $bin);
}
function wa_pem(string $spki): string
{
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/** COSE key (as decoded from authData) -> PEM public key. Only ES256 and RS256. */
function wa_cose_to_pem(array $k): string
{
    $kty = $k[1] ?? null;
    $alg = $k[3] ?? null;
    if ($kty === 2 && $alg === -7 && ($k[-1] ?? null) === 1) {
        $x = (string) ($k[-2] ?? '');
        $y = (string) ($k[-3] ?? '');
        if (strlen($x) !== 32 || strlen($y) !== 32) throw new RuntimeException('Bad public key.');
        return wa_pem(hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . "\x04" . $x . $y);
    }
    if ($kty === 3 && $alg === -257) {
        $n = (string) ($k[-1] ?? '');
        $e = (string) ($k[-2] ?? '');
        if ($n === '' || $e === '') throw new RuntimeException('Bad public key.');
        $rsa = wa_der(0x30, wa_der_int($n) . wa_der_int($e));
        $algId = wa_der(0x30, hex2bin('06092a864886f70d010101') . hex2bin('0500'));
        return wa_pem(wa_der(0x30, $algId . wa_der(0x03, "\0" . $rsa)));
    }
    throw new RuntimeException('This device uses a key type the ERP does not support.');
}

// ---- verification
function wa_check_client_data(string $clientDataJson, string $expectedType, array $cfg): array
{
    $cd = json_decode($clientDataJson, true);
    if (!is_array($cd)) throw new RuntimeException('Bad browser data.');
    if (($cd['type'] ?? '') !== $expectedType) throw new RuntimeException('Wrong kind of request.');
    $origin = rtrim(strtolower((string) ($cd['origin'] ?? '')), '/');
    if (!in_array($origin, $cfg['allowed_origins'], true)) throw new RuntimeException('This address is not allowed for biometric sign-in (' . $origin . ').');
    if (!empty($cd['crossOrigin'])) throw new RuntimeException('Biometric sign-in must run in the main window.');
    return $cd;
}

function wa_check_auth_data_flags(string $authData, array $cfg): array
{
    if (strlen($authData) < 37) throw new RuntimeException('Bad authenticator data.');
    if (!hash_equals(hash('sha256', $cfg['rp_id'], true), substr($authData, 0, 32))) throw new RuntimeException('This credential belongs to a different website.');
    $flags = ord($authData[32]);
    if (!($flags & 0x01)) throw new RuntimeException('The device did not confirm you were present.');
    if (!($flags & 0x04)) throw new RuntimeException('The fingerprint / face / PIN check was not completed.');
    return ['flags' => $flags, 'sign_count' => unpack('N', substr($authData, 33, 4))[1]];
}

/** Registration: returns [credential_id (base64url), public_key_pem, sign_count]. Inputs are raw bytes. */
function wa_verify_registration(string $clientDataJson, string $attestationObject, string $expectedChallenge, array $cfg): array
{
    $cd = wa_check_client_data($clientDataJson, 'webauthn.create', $cfg);
    if (!hash_equals($expectedChallenge, (string) ($cd['challenge'] ?? ''))) throw new RuntimeException('Challenge mismatch.');
    $o = 0;
    $att = wa_cbor_decode($attestationObject, $o);
    if (!is_array($att) || !isset($att['authData']) || !is_string($att['authData'])) throw new RuntimeException('Bad registration data.');
    $authData = $att['authData'];
    $info = wa_check_auth_data_flags($authData, $cfg);
    if (!($info['flags'] & 0x40)) throw new RuntimeException('No credential came back from the device.');
    if (strlen($authData) < 55) throw new RuntimeException('Bad authenticator data.');
    $idLen = unpack('n', substr($authData, 53, 2))[1];
    if ($idLen < 16 || $idLen > 1023 || strlen($authData) < 55 + $idLen) throw new RuntimeException('Bad credential id.');
    $credId = substr($authData, 55, $idLen);
    $off = 55 + $idLen;
    $cose = wa_cbor_decode($authData, $off);
    if (!is_array($cose)) throw new RuntimeException('Bad public key.');
    return [wa_b64u_encode($credId), wa_cose_to_pem($cose), $info['sign_count']];
}

/** Login: throws unless the assertion is valid for the stored credential. Returns the new signature counter. */
function wa_verify_assertion(string $clientDataJson, string $authData, string $signature, string $expectedChallenge, string $pem, int $storedCount, array $cfg): int
{
    $cd = wa_check_client_data($clientDataJson, 'webauthn.get', $cfg);
    if (!hash_equals($expectedChallenge, (string) ($cd['challenge'] ?? ''))) throw new RuntimeException('Challenge mismatch.');
    $info = wa_check_auth_data_flags($authData, $cfg);
    $ok = openssl_verify($authData . hash('sha256', $clientDataJson, true), $signature, $pem, OPENSSL_ALGO_SHA256);
    if ($ok !== 1) throw new RuntimeException('The biometric check could not be verified.');
    // Many passkey providers always report 0; only a counter that exists and does not go up signals a cloned key.
    if (($info['sign_count'] !== 0 || $storedCount !== 0) && $info['sign_count'] <= $storedCount) throw new RuntimeException('This credential looks copied and was blocked. Ask the admin to remove it and register again.');
    return $info['sign_count'];
}
