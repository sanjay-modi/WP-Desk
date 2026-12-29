<?php
/**
 * GTT Desk — Session Reset Handler (POST + CSRF verified)
 * Modes:
 *   - csv  : Clears ranked stocks & active GTT orders, returns to Step 4 (upload_csv.php)
 *   - full : Clears all JSON workflow stores & PHP session, returns to Step 1 (login.php)
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    redirect_to('index.php');
}

if (!verify_csrf_token(request_csrf_token())) {
    set_flash_toast('Invalid security token. Please retry.', 'error');
    redirect_to('index.php');
}

$mode = isset($_POST['mode']) && $_POST['mode'] === 'csv' ? 'csv' : 'full';

if ($mode === 'csv' && is_user_authenticated()) {
    $state = load_session_state();
    reset_to_csv_store($state);
    set_flash_toast('Previous order batch cleared. Upload a new stock CSV.', 'success');
    redirect_to('upload_csv.php');
}

reset_full_store();
$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
}
session_destroy();

// Restart clean session solely to show the success toast on login.php
session_name('gtt_desk_sid');
session_start();
session_regenerate_id(true);
set_flash_toast('Session cleared. Ready for a fresh trading setup.', 'success');
redirect_to('login.php');
