<?php
/**
 * GTT Desk — Page 2: Data Bridge Connect (Select Provider: Upstox / Other)
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(2);
$connections = load_connections();
$errorMsg = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf_token(request_csrf_token())) {
        if (is_ajax_request()) {
            json_response(['ok' => false, 'error' => 'Security token expired. Refresh and retry.'], 403);
        }
        $errorMsg = 'Security token expired. Please refresh and try again.';
    } else {
        $action = (string) ($_POST['action'] ?? 'connect');

        if ($action === 'select_provider') {
            $provider = ($_POST['provider'] ?? 'upstox') === 'other' ? 'other' : 'upstox';
            $connections['data_provider'] = $provider;
            save_connections($connections);
            if (is_ajax_request()) {
                json_response(['ok' => true, 'data_provider' => $provider]);
            }
            redirect_to('data_bridge.php');
        }

        if ($action === 'skip') {
            $connections['upstox']['skipped'] = true;
            save_connections($connections);
            $state['current_page'] = 3;
            save_session_state($state);
            redirect_to('execution_connect.php');
        }

        if ($action === 'connect') {
            $apiKey = trim((string) ($_POST['api_key'] ?? ''));
            $apiSecret = trim((string) ($_POST['api_secret'] ?? ''));
            $redirectUrl = trim((string) ($_POST['redirect_url'] ?? ''));
            $accessToken = trim((string) ($_POST['access_token'] ?? ''));

            // Preserve previously stored secret/token when reconnecting with unchanged masked field
            if ($apiSecret === '' && !empty($connections['upstox']['api_secret'])) {
                $apiSecret = (string) $connections['upstox']['api_secret'];
            }
            if ($accessToken === '' && !empty($connections['upstox']['access_token'])) {
                $accessToken = (string) $connections['upstox']['access_token'];
            }

            if ($apiKey === '' || $apiSecret === '' || $redirectUrl === '' || $accessToken === '') {
                $errorMsg = 'Please complete all four Upstox API fields, or click "Fill Sandbox Keys".';
                if (is_ajax_request()) {
                    json_response(['ok' => false, 'error' => $errorMsg], 400);
                }
            } else {
                $connectedAt = date('h:i:s A');
                $connections['data_provider'] = 'upstox';
                $connections['upstox'] = [
                    'connected' => true,
                    'skipped' => false,
                    'api_key' => $apiKey,
                    'api_secret' => $apiSecret,
                    'redirect_url' => $redirectUrl,
                    'access_token' => $accessToken,
                    'connected_at' => $connectedAt,
                ];
                save_connections($connections);

                if (is_ajax_request()) {
                    json_response([
                        'ok' => true,
                        'connected' => true,
                        'connected_at' => $connectedAt,
                        'message' => 'Data Bridge (Upstox) connected.',
                    ]);
                }

                set_flash_toast('Data Bridge (Upstox) connected.', 'success');
                redirect_to('data_bridge.php');
            }
        }
    }
}

$u = $connections['upstox'];
$selectedProvider = $connections['data_provider'] === 'other' ? 'other' : 'upstox';
$isConnected = !empty($u['connected']);
$currentPage = 2;
$pageTitle = 'Data Bridge Connect — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 2 of 7 &middot; Market Data Bridge</p>
    <h1 class="page-title">Data Bridge Connect</h1>
    <p class="page-subtitle">Choose a market data provider and authorize credentials for live NSE LTP quotes and intraday order-book validation.</p>
  </div>
  <div class="page-header-meta">
    <?php if ($isConnected): ?>
      <span id="provider-status-badge" class="status-badge status-badge-connected">&#10003; Connected</span>
    <?php else: ?>
      <span id="provider-status-badge" class="status-badge status-badge-pending">Not Connected</span>
    <?php endif; ?>
  </div>
</div>

<div class="broker-layout">
  <div class="surface-card">
    <div class="provider-selector-row">
      <div class="form-field">
        <label class="form-label" for="data-provider-select">Select Provider</label>
        <select id="data-provider-select" class="form-select" data-endpoint="data_bridge.php" data-param="provider">
          <option value="upstox"<?= $selectedProvider === 'upstox' ? ' selected' : '' ?>>Upstox</option>
          <option value="other"<?= $selectedProvider === 'other' ? ' selected' : '' ?>>Other (Coming Soon)</option>
        </select>
      </div>
    </div>

    <!-- Active Upstox Provider Section -->
    <div id="provider-panel-upstox" class="<?= $selectedProvider === 'upstox' ? '' : 'is-hidden' ?>">
      <div class="broker-card-header">
        <div>
          <h2 class="broker-title">Upstox Developer Credentials</h2>
          <p class="broker-sub" id="upstox-sub-status">
            <?= $isConnected
                ? 'Upstox feed authenticated at ' . e($u['connected_at'])
                : 'Enter your Upstox App API keys or load sandbox test keys.' ?>
          </p>
        </div>
        <button type="button" id="btn-fill-upstox" class="btn btn-ghost btn-sm">Fill Sandbox Keys</button>
      </div>

      <form id="upstox-form" method="post" action="data_bridge.php" novalidate>
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="connect" />
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label" for="upstox-key">API Key</label>
            <input
              id="upstox-key"
              name="api_key"
              type="text"
              class="form-input form-input-mono"
              placeholder="e.g. 9f3c2a1b-4d7e-4821-9b10"
              value="<?= e($u['api_key']) ?>"
              required
            />
          </div>
          <div class="form-field">
            <label class="form-label" for="upstox-secret">API Secret</label>
            <input
              id="upstox-secret"
              name="api_secret"
              type="password"
              class="form-input form-input-mono"
              placeholder="<?= !empty($u['api_secret']) ? 'Stored on server (leave blank to keep)' : 'Enter Upstox API secret' ?>"
              value=""
              required
            />
          </div>
          <div class="form-field form-field-full">
            <label class="form-label" for="upstox-redirect">Redirect URL</label>
            <input
              id="upstox-redirect"
              name="redirect_url"
              type="url"
              class="form-input form-input-mono"
              placeholder="https://127.0.0.1:3000/upstox/callback"
              value="<?= e($u['redirect_url']) ?>"
              required
            />
          </div>
          <div class="form-field form-field-full">
            <label class="form-label" for="upstox-token">Access Token</label>
            <input
              id="upstox-token"
              name="access_token"
              type="password"
              class="form-input form-input-mono"
              placeholder="<?= !empty($u['access_token']) ? 'Stored on server (leave blank to keep)' : 'Paste OAuth bearer access token' ?>"
              value=""
              required
            />
          </div>
        </div>

        <div id="upstox-error" class="form-error<?= $errorMsg !== '' ? '' : ' is-hidden' ?>" role="alert"><?= e($errorMsg) ?></div>

        <div class="broker-actions">
          <div class="broker-actions-left">
            <button type="submit" id="btn-connect-upstox" class="btn <?= $isConnected ? 'btn-secondary' : 'btn-primary' ?>">
              <?= $isConnected ? 'Reconnect Upstox' : 'Connect Upstox' ?>
            </button>
          </div>
          <div class="broker-actions-right">
            <?php if (!$isConnected): ?>
              <button type="submit" name="action" value="skip" class="btn btn-ghost btn-skip-action">Skip for Now</button>
            <?php endif; ?>
            <a
              id="btn-next-upstox"
              href="execution_connect.php"
              class="btn <?= $isConnected ? 'btn-success' : 'btn-secondary is-disabled-link' ?>"
              data-requires-connected="<?= $isConnected ? '0' : '1' ?>"
            >Proceed to Execution Connect &rarr;</a>
          </div>
        </div>
      </form>
    </div>

    <!-- Other Provider Coming Soon Section -->
    <div id="provider-panel-other" class="<?= $selectedProvider === 'other' ? '' : 'is-hidden' ?>">
      <div class="coming-soon-panel" role="status">
        <h2 class="coming-soon-title">Additional Market Data Providers Coming Soon</h2>
        <p class="coming-soon-text">Other market data providers will be supported soon. Select Upstox from the dropdown above to connect an active NSE market data feed.</p>
        <button type="button" id="btn-switch-upstox" class="btn btn-primary btn-sm">Switch Back to Upstox</button>
      </div>
      <div class="broker-actions">
        <div class="broker-actions-left"></div>
        <div class="broker-actions-right">
          <?php if (!$isConnected): ?>
            <form method="post" action="data_bridge.php" class="inline-action-form">
              <?= csrf_field() ?>
              <input type="hidden" name="action" value="skip" />
              <button type="submit" class="btn btn-ghost">Skip for Now</button>
            </form>
          <?php endif; ?>
          <a
            href="execution_connect.php"
            class="btn <?= $isConnected ? 'btn-success' : 'btn-secondary is-disabled-link' ?>"
            data-requires-connected="<?= $isConnected ? '0' : '1' ?>"
          >Proceed to Execution Connect &rarr;</a>
        </div>
      </div>
    </div>
  </div>

  <aside class="checklist-panel">
    <h3 class="checklist-title">Connection Scope</h3>
    <ul class="checklist-items">
      <li class="checklist-item">
        <strong>Real-Time NSE Quotes</strong>
        Validates Last Traded Price (LTP) before calculating integer GTT share quantities.
      </li>
      <li class="checklist-item">
        <strong>Server JSON Storage</strong>
        Credentials are saved server-side inside the protected <code>data/connections.json</code> file.
      </li>
      <li class="checklist-item">
        <strong>Optional Fallback</strong>
        You can skip Data Bridge Connect and proceed directly to Execution Connect if using your execution broker for quotes.
      </li>
    </ul>
  </aside>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
