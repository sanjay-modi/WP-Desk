<?php
/**
 * GTT Desk — Page 1: Login
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(1);
$errorMsg = '';
$enteredUsername = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf_token(request_csrf_token())) {
        $errorMsg = 'Security token expired. Please submit the login form again.';
    } else {
        $enteredUsername = trim((string) ($_POST['username'] ?? ''));
        $enteredPassword = trim((string) ($_POST['password'] ?? ''));

        if (verify_demo_credentials($enteredUsername, $enteredPassword)) {
            session_regenerate_id(true);
            $_SESSION['is_logged_in'] = true;
            $_SESSION['username'] = $enteredUsername;

            $state['is_logged_in'] = true;
            $state['username'] = $enteredUsername;
            $state['current_page'] = 2;
            save_session_state($state);

            set_flash_toast('Signed in as ' . $enteredUsername . '.', 'success');
            redirect_to('data_bridge.php');
        } else {
            $errorMsg = 'Invalid username or password. Use "admin" for both fields.';
        }
    }
}

$currentPage = 1;
$pageTitle = 'Sign In — GTT Desk';
$showTopbar = false;

require __DIR__ . '/includes/header.php';
?>

<section class="login-layout">
  <div class="login-hero">
    <p class="login-eyebrow">NSE Cash Equities &middot; Automated GTT Execution</p>
    <h1 class="login-title">Disciplined Good Till Triggered Orders for Indian Equities.</h1>
    <p class="login-lead">
      Connect your Data Bridge and Execution broker feeds, rank breakout watchlists using price momentum and volume,
      allocate rupee capital with integer lot precision, and stage OCO GTT legs in one unified terminal.
    </p>
    <div class="login-specs">
      <div>
        <p class="spec-label">Market &amp; Execution</p>
        <p class="spec-value">Upstox &amp; Dhan</p>
      </div>
      <div>
        <p class="spec-label">Ranking Engine</p>
        <p class="spec-value">Risk-Reward Sorted</p>
      </div>
      <div>
        <p class="spec-label">Order Persistence</p>
        <p class="spec-value">Local Session Lock</p>
      </div>
    </div>
  </div>

  <div class="login-card">
    <h2 class="login-card-title">Sign in to GTT Desk</h2>
    <p class="login-card-sub">Enter your terminal credentials to start today&rsquo;s GTT workflow.</p>
    <form id="login-form" class="login-form-stack" method="post" action="login.php" novalidate>
      <?= csrf_field() ?>
      <div class="form-field">
        <label class="form-label" for="login-username">Username</label>
        <input
          id="login-username"
          name="username"
          type="text"
          class="form-input"
          autocomplete="username"
          placeholder="Enter username"
          value="<?= e($enteredUsername) ?>"
          required
        />
      </div>
      <div class="form-field">
        <label class="form-label" for="login-password">Password</label>
        <div class="input-with-action">
          <input
            id="login-password"
            name="password"
            type="password"
            class="form-input"
            autocomplete="current-password"
            placeholder="Enter password"
            required
          />
          <button type="button" id="toggle-login-pwd" class="input-action-btn">Show</button>
        </div>
      </div>
      <div id="login-error" class="form-error<?= $errorMsg !== '' ? '' : ' is-hidden' ?>" role="alert"><?= e($errorMsg) ?></div>
      <button type="submit" class="btn btn-primary btn-lg">Sign In &amp; Continue</button>
    </form>
    <div class="login-cred-note">
      <span>Demo credentials: <span class="login-cred-code">admin / admin</span></span>
      <button type="button" id="btn-fill-login" class="btn btn-ghost btn-sm">Auto-fill</button>
    </div>
  </div>
</section>

<?php require __DIR__ . '/includes/footer.php'; ?>
