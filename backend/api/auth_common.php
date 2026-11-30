<?php
/**
 * auth_common.php — login, per-staff permissions and the ONE place that decides who may call which endpoint.
 *
 * config/database.php calls erp_guard() right after connecting, so EVERY endpoint that touches the database is
 * checked before it runs. An endpoint that is not listed in erp_rule() is ADMIN-ONLY (safe by default).
 *
 * Tokens travel in the "X-Auth-Token" header (Apache passes custom headers to PHP; it can drop "Authorization").
 * Download links opened in a new tab cannot send headers, so GET requests may also carry ?token=...
 *
 * To add a new staff-assignable module later:
 *   1. add it to erp_catalog()   (what the admin sees as checkboxes)
 *   2. add its endpoints to erp_rule()   (which permission each endpoint needs)
 *   3. give its nav item / routes an `access` permission key in the React module.
 */

date_default_timezone_set('Asia/Kolkata');

const ERP_TOKEN_DAYS = 14;
const ERP_AMOUNTS_KEY = 'see_amounts';

// ---------------------------------------------------------------------------------------------- catalog

/** Everything the admin can switch on for a staff member. Quotation, PI, prices and ledgers are deliberately NOT here. */
function erp_catalog(): array
{
    $crud = fn(array $keys) => array_map(fn($k) => ['key' => $k, 'label' => ucfirst($k)], $keys);
    return [
        'amounts_key' => ERP_AMOUNTS_KEY,
        'amounts_label' => 'See amounts and rates',
        'amounts_help' => 'Rates, values and totals. Modules that contain money cannot be used without it.',
        'modules' => [
            [
                'key' => 'quotations',
                'label' => 'Quotations',
                'description' => 'Equipment portfolio, building and saving quotations, Word / PDF. Needs the material, motor, gearbox, stool and seal prices to quote, so rates are visible to this person.',
                'needs_amounts' => true,
                'uses_companies' => true,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'create', 'label' => 'Create'],
                    ['key' => 'edit', 'label' => 'Edit'],
                    ['key' => 'download', 'label' => 'Download Word / PDF'],
                    ['key' => 'email', 'label' => 'Email to client'],
                ],
            ],
            [
                'key' => 'proforma_invoices',
                'label' => 'Proforma Invoice',
                'description' => 'Proforma invoices by company and year, with Word / PDF.',
                'needs_amounts' => true,
                'uses_companies' => true,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'create', 'label' => 'Create'],
                    ['key' => 'edit', 'label' => 'Edit'],
                    ['key' => 'delete', 'label' => 'Delete'],
                    ['key' => 'download', 'label' => 'Download Word / PDF'],
                    ['key' => 'email', 'label' => 'Email to client'],
                ],
            ],
            [
                'key' => 'purchase_orders',
                'label' => 'Purchase Orders',
                'description' => 'Raise, open and download purchase orders to vendors.',
                'needs_amounts' => true,
                'uses_companies' => true,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'create', 'label' => 'Create'],
                    ['key' => 'edit', 'label' => 'Edit'],
                    ['key' => 'download', 'label' => 'Download Word / PDF'],
                    ['key' => 'email', 'label' => 'Email to vendor'],
                ],
            ],
            [
                'key' => 'company_ledger',
                'label' => 'Company Ledger',
                'description' => 'The yearly ledger of each company (invoices, advances, payments).',
                'needs_amounts' => true,
                'uses_companies' => true,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'add_entry', 'label' => 'Add entries'],
                    ['key' => 'delete_entry', 'label' => 'Delete entries'],
                ],
            ],
            [
                'key' => 'inventory',
                'label' => 'Inventory',
                'description' => 'Stock levels, stock in / out log and low-stock alerts. No prices are shown here.',
                'needs_amounts' => false,
                'uses_companies' => false,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'manage_items', 'label' => 'Add / edit items'],
                    ['key' => 'stock_move', 'label' => 'Record stock in / out'],
                ],
            ],
            [
                'key' => 'jobs',
                'label' => 'Production Jobs',
                'description' => 'Running jobs, their production status and dispatch dates. No prices are shown here.',
                'needs_amounts' => false,
                'uses_companies' => true,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'create', 'label' => 'Create'],
                    ['key' => 'edit', 'label' => 'Edit'],
                    ['key' => 'update_status', 'label' => 'Update status'],
                ],
            ],
            [
                'key' => 'companies',
                'label' => 'Companies',
                'description' => 'Customer and vendor list: names, addresses, GST numbers.',
                'needs_amounts' => false,
                'uses_companies' => false,
                'actions' => [
                    ['key' => 'view', 'label' => 'View'],
                    ['key' => 'create', 'label' => 'Add'],
                    ['key' => 'edit', 'label' => 'Edit'],
                ],
            ],
        ],
        // shown to the admin as "never available to staff"
        'locked' => ['Quotation follow-ups & analytics', 'Updating prices (material, motor, gearbox, stool, seal)', 'BOM upload', 'Dashboard analytics', 'Staff & access'],
        'presets' => [
            ['key' => 'purchase_officer', 'label' => 'Purchase officer', 'permissions' => [
                'purchase_orders.view', 'purchase_orders.create', 'purchase_orders.edit', 'purchase_orders.download', 'purchase_orders.email',
                'companies.view', ERP_AMOUNTS_KEY]],
            ['key' => 'sales_executive', 'label' => 'Sales executive', 'permissions' => [
                'quotations.view', 'quotations.create', 'quotations.edit', 'quotations.download', 'quotations.email',
                'companies.view', ERP_AMOUNTS_KEY]],
            ['key' => 'accounts', 'label' => 'Accounts', 'permissions' => [
                'proforma_invoices.view', 'proforma_invoices.create', 'proforma_invoices.edit', 'proforma_invoices.download', 'proforma_invoices.email',
                'company_ledger.view', 'company_ledger.add_entry', 'companies.view', ERP_AMOUNTS_KEY]],
            ['key' => 'purchase_viewer', 'label' => 'Purchase viewer', 'permissions' => [
                'purchase_orders.view', 'purchase_orders.download', ERP_AMOUNTS_KEY]],
            ['key' => 'store_keeper', 'label' => 'Store keeper', 'permissions' => [
                'inventory.view', 'inventory.stock_move']],
            ['key' => 'production_supervisor', 'label' => 'Production supervisor', 'permissions' => [
                'jobs.view', 'jobs.update_status', 'inventory.view']],
            ['key' => 'company_data_entry', 'label' => 'Company data entry', 'permissions' => [
                'companies.view', 'companies.create', 'companies.edit']],
            ['key' => 'no_access', 'label' => 'No access', 'permissions' => []],
        ],
    ];
}

/** Every permission key the catalog knows about (+ the amounts key). */
function erp_all_permission_keys(): array
{
    $keys = [ERP_AMOUNTS_KEY];
    foreach (erp_catalog()['modules'] as $m) {
        foreach ($m['actions'] as $a) $keys[] = $m['key'] . '.' . $a['key'];
    }
    return $keys;
}

/** Drops permissions that make no sense: a module that handles money needs "see amounts". Returns [clean, warnings]. */
function erp_clean_permissions(array $requested): array
{
    $valid = array_values(array_unique(array_intersect($requested, erp_all_permission_keys())));
    $warnings = [];
    if (!in_array(ERP_AMOUNTS_KEY, $valid, true)) {
        foreach (erp_catalog()['modules'] as $m) {
            if (!empty($m['needs_amounts'])) {
                $before = count($valid);
                $valid = array_values(array_filter($valid, fn($p) => strpos($p, $m['key'] . '.') !== 0));
                if (count($valid) !== $before) {
                    $warnings[] = $m['label'] . ' was switched off because "See amounts and rates" is off.';
                }
            }
        }
    }
    return [$valid, $warnings];
}

// ---------------------------------------------------------------------------------------------- tables

function erp_ensure_auth_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS erp_users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(60) NOT NULL,
        full_name VARCHAR(120) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('admin','staff') NOT NULL DEFAULT 'staff',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        failed_logins INT NOT NULL DEFAULT 0,
        locked_until DATETIME NULL,
        last_login_at DATETIME NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_erp_username (username)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS erp_tokens (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        user_id INT NOT NULL,
        expires_at DATETIME NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        user_agent VARCHAR(200) NULL,
        KEY idx_erp_tokens_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS erp_user_permissions (
        user_id INT NOT NULL,
        perm_key VARCHAR(80) NOT NULL,
        PRIMARY KEY (user_id, perm_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ---------------------------------------------------------------------------------------------- request helpers

function erp_json(array $payload, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($payload);
    exit;
}

function erp_body(): array
{
    static $body = null;
    if ($body !== null) return $body;
    $raw = file_get_contents('php://input');
    $json = $raw !== '' ? json_decode($raw, true) : null;
    $body = is_array($json) ? $json : $_POST;
    return $body;
}

function erp_token_from_request(): string
{
    $t = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? '';
    if ($t === '' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') $t = (string) ($_GET['token'] ?? '');
    return trim($t);
}

// ---------------------------------------------------------------------------------------------- current user

/** The logged-in user (with ->permissions) or null. Cached for the request. */
function erp_current_user(mysqli $conn): ?array
{
    static $cache = [false, null];
    if ($cache[0]) return $cache[1];
    $cache[0] = true;
    $token = erp_token_from_request();
    if ($token === '' || !preg_match('/^[a-f0-9]{64}$/', $token)) return $cache[1] = null;
    $hash = hash('sha256', $token);

    $stmt = $conn->prepare("SELECT u.id, u.username, u.full_name, u.role, u.is_active
                              FROM erp_tokens t JOIN erp_users u ON u.id = t.user_id
                             WHERE t.token_hash = ? AND t.expires_at > NOW() AND u.is_active = 1");
    if (!$stmt) return $cache[1] = null;          // tables not created yet
    $stmt->bind_param('s', $hash);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user) return $cache[1] = null;

    // keep active sessions alive
    $ext = $conn->prepare("UPDATE erp_tokens SET expires_at = DATE_ADD(NOW(), INTERVAL " . ERP_TOKEN_DAYS . " DAY)
                            WHERE token_hash = ? AND expires_at < DATE_SUB(DATE_ADD(NOW(), INTERVAL " . ERP_TOKEN_DAYS . " DAY), INTERVAL 1 DAY)");
    if ($ext) { $ext->bind_param('s', $hash); $ext->execute(); $ext->close(); }

    $user['id'] = (int) $user['id'];
    $user['permissions'] = erp_load_permissions($conn, $user['id']);
    $user['is_admin'] = $user['role'] === 'admin';
    return $cache[1] = $user;
}

function erp_load_permissions(mysqli $conn, int $userId): array
{
    $out = [];
    $stmt = $conn->prepare("SELECT perm_key FROM erp_user_permissions WHERE user_id = ? ORDER BY perm_key");
    if (!$stmt) return $out;
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($r = $res->fetch_assoc()) $out[] = $r['perm_key'];
    $stmt->close();
    return $out;
}

function erp_has(array $user, string $perm): bool
{
    return $user['is_admin'] || in_array($perm, $user['permissions'], true);
}

/** Staff may read the company list when any module they hold needs it (e.g. the PO company picker). */
function erp_uses_companies(array $user): bool
{
    if ($user['is_admin']) return true;
    foreach (erp_catalog()['modules'] as $m) {
        if (empty($m['uses_companies'])) continue;
        foreach ($user['permissions'] as $p) if (strpos($p, $m['key'] . '.') === 0) return true;
    }
    return false;
}

// ---------------------------------------------------------------------------------------------- the policy

/**
 * Which rule applies to an endpoint (path relative to the api folder, e.g. "get_pos.php", "prices/get_motor.php").
 * Return one of:
 *   ['public' => true]                       anyone (login / first-time setup)
 *   ['perm' => 'x.y', 'amounts' => bool]     staff need permission x.y (and "see amounts" when amounts = true)
 *   ['companies_read' => true]               company list lookup
 *   ['perm_any' => ['a.b','c.d'], 'amounts' => bool]   any one of several permissions
 *   ['any_user' => true]                     any logged-in person (the endpoint checks details itself)
 *   ['admin' => true]                        admin only   <- anything not listed
 */
function erp_rule(string $script): array
{
    switch ($script) {
        case 'auth_api.php':
            return ['public' => true];

        // ---- Purchase orders
        case 'get_pos.php':
        case 'get_po.php':
            return ['perm' => 'purchase_orders.view', 'amounts' => true];
        case 'get_next_po_number.php':
            return ['perm' => 'purchase_orders.create', 'amounts' => true];
        case 'save_po.php': {
            $id = (int) (erp_body()['id'] ?? 0);
            return ['perm' => $id > 0 ? 'purchase_orders.edit' : 'purchase_orders.create', 'amounts' => true];
        }
        case 'generate_po_docx.php':
        case 'generate_po_pdf.php':
            return ['perm' => 'purchase_orders.download', 'amounts' => true];

        // ---- Companies
        case 'company_api.php': {
            $action = (string) ($_REQUEST['action'] ?? '');
            if ($action === 'fetch') return ['companies_read' => true];
            if ($action === 'insert') return ['perm' => 'companies.create', 'amounts' => false];
            if ($action === 'update') return ['perm' => 'companies.edit', 'amounts' => false];
            return ['admin' => true];
        }

        // ---- Quotations (admin may now give these to staff one by one)
        case 'get_quotations.php':
        case 'get_quotation.php':
            return ['perm' => 'quotations.view', 'amounts' => true];
        case 'save_quotation.php': {
            $id = (int) (erp_body()['id'] ?? 0);
            return ['perm' => $id > 0 ? 'quotations.edit' : 'quotations.create', 'amounts' => true];
        }
        case 'generate_quotation_docx.php':
        case 'generate_quotation_pdf.php':
            return ['perm' => 'quotations.download', 'amounts' => true];
        // data the quotation screens read while building a quote (prices, BOM reference). Reading only — updating stays admin-only.
        case 'get_anfd_3kl.php':
        case 'get_bom_template.php':
        case 'get_material_rates.php':
        case 'get_uploaded_capacities.php':
        case 'prices/get_gearbox.php':
        case 'prices/get_materials.php':
        case 'prices/get_motor.php':
        case 'prices/get_seal.php':
        case 'prices/get_stool.php':
            return ['perm_any' => ['quotations.view', 'quotations.create', 'quotations.edit'], 'amounts' => true];

        // ---- Proforma invoices
        case 'get_pis.php':
        case 'get_pi.php':
            return ['perm' => 'proforma_invoices.view', 'amounts' => true];
        case 'get_next_pi_number.php':
            return ['perm' => 'proforma_invoices.create', 'amounts' => true];
        case 'save_pi.php': {
            $id = (int) (erp_body()['id'] ?? 0);
            return ['perm' => $id > 0 ? 'proforma_invoices.edit' : 'proforma_invoices.create', 'amounts' => true];
        }
        case 'delete_pi.php':
            return ['perm' => 'proforma_invoices.delete', 'amounts' => true];
        case 'generate_pi_docx.php':
        case 'generate_pi_pdf.php':
            return ['perm' => 'proforma_invoices.download', 'amounts' => true];

        // ---- Company ledger
        case 'get_company_ledger.php':
            return ['perm' => 'company_ledger.view', 'amounts' => true];
        case 'save_ledger_entry.php':
            return ['perm' => 'company_ledger.add_entry', 'amounts' => true];
        case 'delete_ledger_entry.php':
            return ['perm' => 'company_ledger.delete_entry', 'amounts' => true];

        // ---- Email (the shared "send this document" popup).
        case 'email_api.php': {
            $action = (string) ($_REQUEST['action'] ?? '');
            $type = (string) (erp_body()['type'] ?? $_REQUEST['type'] ?? '');
            if ($action === 'log') return ['admin' => true];
            if ($type === 'po') return ['perm' => 'purchase_orders.email', 'amounts' => true];
            if ($type === 'pi') return ['perm' => 'proforma_invoices.email', 'amounts' => true];
            if ($type === 'quotation') return ['perm' => 'quotations.email', 'amounts' => true];
            return ['admin' => true];
        }

        // ---- Inventory
        case 'inventory_api.php': {
            $action = (string) ($_REQUEST['action'] ?? '');
            if (in_array($action, ['summary', 'list', 'movements'], true)) return ['perm' => 'inventory.view', 'amounts' => false];
            if (in_array($action, ['save_item', 'archive_item'], true)) return ['perm' => 'inventory.manage_items', 'amounts' => false];
            if ($action === 'move') return ['perm' => 'inventory.stock_move', 'amounts' => false];
            return ['admin' => true];
        }

        // ---- Production jobs
        case 'jobs_api.php': {
            $action = (string) ($_REQUEST['action'] ?? '');
            if (in_array($action, ['summary', 'list', 'get'], true)) return ['perm' => 'jobs.view', 'amounts' => false];
            if ($action === 'save') {
                $id = (int) (erp_body()['id'] ?? 0);
                return ['perm' => $id > 0 ? 'jobs.edit' : 'jobs.create', 'amounts' => false];
            }
            if ($action === 'set_status') return ['perm' => 'jobs.update_status', 'amounts' => false];
            return ['admin' => true];
        }

        // ---- Biometric sign-in (WebAuthn). Signing in is public; everything else just needs a logged-in user (checked again inside).
        case 'webauthn_api.php': {
            $action = (string) ($_REQUEST['action'] ?? '');
            if (in_array($action, ['status', 'login_options', 'login_verify'], true)) return ['public' => true];
            return ['any_user' => true];
        }

        // updating prices, BOM upload, users, follow-ups, dashboard, environment checks ... = admin only
        default:
            return ['admin' => true];
    }
}

/** Called from config/database.php. Stops the request with 401 / 403 unless the caller is allowed. */
function erp_guard(mysqli $conn): void
{
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? ''));
    $api = strpos($script, '/api/');
    $rel = $api !== false ? substr($script, $api + 5) : basename($script);
    $rule = erp_rule($rel);
    if (!empty($rule['public'])) return;

    $user = erp_current_user($conn);
    if (!$user) {
        erp_json(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Please log in.'], 401);
    }
    if ($user['is_admin']) return;

    $allowed = false;
    if (!empty($rule['companies_read'])) {
        $allowed = erp_has($user, 'companies.view') || erp_uses_companies($user);
    } elseif (!empty($rule['any_user'])) {
        $allowed = true;
    } elseif (!empty($rule['perm_any'])) {
        $has = false;
        foreach ($rule['perm_any'] as $p) if (erp_has($user, $p)) $has = true;
        $allowed = $has && (empty($rule['amounts']) || erp_has($user, ERP_AMOUNTS_KEY));
    } elseif (!empty($rule['perm'])) {
        $allowed = erp_has($user, $rule['perm']) && (empty($rule['amounts']) || erp_has($user, ERP_AMOUNTS_KEY));
    }
    if (!$allowed) {
        erp_json(['success' => false, 'code' => 'FORBIDDEN', 'message' => "You don't have access to this."], 403);
    }
}

/** Public shape of a user for the front end. */
function erp_public_user(array $u, array $permissions): array
{
    return [
        'id' => (int) $u['id'],
        'username' => $u['username'],
        'full_name' => $u['full_name'],
        'role' => $u['role'],
        'is_active' => isset($u['is_active']) ? (bool) $u['is_active'] : true,
        'permissions' => $u['role'] === 'admin' ? ['*'] : $permissions,
        'last_login_at' => $u['last_login_at'] ?? null,
    ];
}

function erp_new_token(mysqli $conn, int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $ua = substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200);
    $stmt = $conn->prepare("INSERT INTO erp_tokens (token_hash, user_id, expires_at, user_agent)
                            VALUES (?, ?, DATE_ADD(NOW(), INTERVAL " . ERP_TOKEN_DAYS . " DAY), ?)");
    $stmt->bind_param('sis', $hash, $userId, $ua);
    $stmt->execute();
    $stmt->close();
    // tidy up expired tokens now and then
    $conn->query("DELETE FROM erp_tokens WHERE expires_at < NOW()");
    return $token;
}

function erp_valid_username(string $u): bool
{
    return (bool) preg_match('/^[a-z0-9._-]{3,40}$/', $u);
}
