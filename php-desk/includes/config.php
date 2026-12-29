<?php
/**
 * GTT Desk — Core Configuration, Session Setup & Formatting Helpers
 */

declare(strict_types=1);

date_default_timezone_set('Asia/Kolkata');

if (!defined('GTT_DESK_ROOT')) {
    define('GTT_DESK_ROOT', dirname(__DIR__));
}

define('GTT_DATA_DIR', GTT_DESK_ROOT . DIRECTORY_SEPARATOR . 'data');
define('GTT_SAMPLE_CSV_PATH', GTT_DESK_ROOT . DIRECTORY_SEPARATOR . 'sample' . DIRECTORY_SEPARATOR . 'nse_sample_10.csv');
define('GTT_UPLOADS_DIR', GTT_DESK_ROOT . DIRECTORY_SEPARATOR . 'uploads');

define('GTT_STATE_FILE', GTT_DATA_DIR . DIRECTORY_SEPARATOR . 'session_state.json');
define('GTT_CONNECTIONS_FILE', GTT_DATA_DIR . DIRECTORY_SEPARATOR . 'connections.json');
define('GTT_STOCKS_FILE', GTT_DATA_DIR . DIRECTORY_SEPARATOR . 'ranked_stocks.json');
define('GTT_ORDERS_FILE', GTT_DATA_DIR . DIRECTORY_SEPARATOR . 'gtt_orders.json');

define('GTT_MAX_CSV_BYTES', 2 * 1024 * 1024); // 2 MB upload limit

define('GTT_STEPS', [
    2 => ['label' => 'Data Bridge Connect', 'file' => 'data_bridge.php'],
    3 => ['label' => 'Execution Connect', 'file' => 'execution_connect.php'],
    4 => ['label' => 'Upload CSV', 'file' => 'upload_csv.php'],
    5 => ['label' => 'Rank & Select', 'file' => 'select_stocks.php'],
    6 => ['label' => 'Capital & GTT', 'file' => 'allocate_capital.php'],
    7 => ['label' => 'Summary', 'file' => 'summary.php'],
]);

if (session_status() === PHP_SESSION_NONE) {
    $isHttps = (
        (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443)
        || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string) $_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https')
    );

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');

    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    session_name('gtt_desk_sid');
    session_start();
}

/* --------------------------------------------------------------------------
   Escaping & Security Helpers
   -------------------------------------------------------------------------- */

function e(mixed $value): string
{
    return htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf_token" value="' . e(csrf_token()) . '" />';
}

function verify_csrf_token(?string $token): bool
{
    if (!is_string($token) || $token === '') {
        return false;
    }
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        return false;
    }
    return hash_equals($_SESSION['csrf_token'], $token);
}

function request_csrf_token(): ?string
{
    if (isset($_POST['csrf_token']) && is_string($_POST['csrf_token'])) {
        return $_POST['csrf_token'];
    }
    if (isset($_SERVER['HTTP_X_CSRF_TOKEN']) && is_string($_SERVER['HTTP_X_CSRF_TOKEN'])) {
        return $_SERVER['HTTP_X_CSRF_TOKEN'];
    }
    return null;
}

function verify_demo_credentials(string $username, string $password): bool
{
    $envUser = getenv('GTT_ADMIN_USER');
    $expectedUser = ($envUser !== false && $envUser !== '') ? $envUser : 'admin';

    $envHash = getenv('GTT_ADMIN_PASS_HASH');
    if ($envHash !== false && $envHash !== '') {
        return hash_equals($expectedUser, $username) && password_verify($password, $envHash);
    }

    // Default prototype credential digest (matches documented demo password)
    $defaultDigest = '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918';
    return hash_equals($expectedUser, $username)
        && hash_equals($defaultDigest, hash('sha256', $password));
}

/* --------------------------------------------------------------------------
   Response & Flash Helpers
   -------------------------------------------------------------------------- */

function redirect_to(string $location): never
{
    header('Location: ' . $location);
    exit;
}

function is_ajax_request(): bool
{
    return isset($_SERVER['HTTP_X_REQUESTED_WITH'])
        && strtolower((string) $_SERVER['HTTP_X_REQUESTED_WITH']) === 'xmlhttprequest';
}

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function set_flash_toast(string $message, string $type = 'success'): void
{
    $_SESSION['flash_toast'] = [
        'message' => $message,
        'type' => $type === 'error' ? 'error' : 'success',
    ];
}

function pop_flash_toast(): ?array
{
    if (!isset($_SESSION['flash_toast']) || !is_array($_SESSION['flash_toast'])) {
        return null;
    }
    $toast = $_SESSION['flash_toast'];
    unset($_SESSION['flash_toast']);
    return $toast;
}

/* --------------------------------------------------------------------------
   Indian Rupee & Number Formatting Helpers (matches app.js exactly)
   -------------------------------------------------------------------------- */

function format_indian_number(float|int $value, int $decimals = 0): string
{
    $negative = $value < 0;
    $abs = abs((float) $value);
    $formatted = number_format($abs, $decimals, '.', '');
    $parts = explode('.', $formatted);
    $intPart = $parts[0];
    $decPart = isset($parts[1]) ? '.' . $parts[1] : '';

    if (strlen($intPart) > 3) {
        $lastThree = substr($intPart, -3);
        $rest = substr($intPart, 0, -3);
        $rest = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest) ?? $rest;
        $intPart = $rest . ',' . $lastThree;
    }

    return ($negative ? '-' : '') . $intPart . $decPart;
}

function format_inr(float|int $value, int $decimals = 2): string
{
    $negative = $value < 0;
    return ($negative ? '-' : '') . '₹' . format_indian_number(abs((float) $value), $decimals);
}

function format_lakhs_crores(float|int $value): string
{
    $num = (float) $value;
    $abs = abs($num);
    if ($abs >= 10000000) {
        return '₹' . number_format($num / 10000000, 2, '.', '') . ' Cr';
    }
    if ($abs >= 100000) {
        return '₹' . number_format($num / 100000, 2, '.', '') . ' L';
    }
    return format_inr($num, 0);
}

function format_volume(float|int $value): string
{
    $num = (float) $value;
    if ($num >= 10000000) {
        return number_format($num / 10000000, 2, '.', '') . ' Cr';
    }
    if ($num >= 100000) {
        return number_format($num / 100000, 2, '.', '') . ' L';
    }
    if ($num >= 1000) {
        return number_format($num / 1000, 1, '.', '') . ' K';
    }
    return format_indian_number($num, 0);
}

function format_pct_change(float|int $value): string
{
    $num = (float) $value;
    $sign = $num > 0 ? '+' : '';
    return $sign . number_format($num, 2, '.', '') . '%';
}
