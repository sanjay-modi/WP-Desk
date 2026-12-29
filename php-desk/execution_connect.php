<?php
/**
 * GTT Desk — Page 3: Execution Connect (Select Broker: Dhan / Other)
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(3);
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

        if ($action === 'select_broker') {
            $broker = ($_POST['broker'] ?? 'dhan') === 'other' ? 'other' : 'dhan';
            $connections['execution_broker'] = $broker;
            save_connections($connections);
            if (is_ajax_request()) {
                json_response(['ok' => true, 'execution_broker' => $broker]);
            }
            redirect_to('execution_connect.php');
        }

        if ($action === 'skip') {
            $connections['dhan']['skipped'] = true;
            save_connections($connections);
            $state['current_page'] = 4;
            save_session_state($state);
            redirect_to('upload_csv.php');
        }

        if ($action === 'connect') {
            $clientId = trim((string) ($_POST['client_id'] ?? ''));
            $accessToken = trim((string) ($_POST['access_token'] ?? ''));

            if ($accessToken === '' && !empty($connections['dhan']['access_token'])) {
                $accessToken = (string) $connections['dhan']['access_token'];
            }

            if ($clientId === '' || $accessToken === '') {
                $errorMsg = 'Please enter both Client ID and Access Token, or click "Fill Sandbox Keys".';
                if (is_ajax_request()) {
                    json_response(['ok' => false, 'error' => $errorMsg], 400);
                }
            } else {
                $connectedAt = date('h:i:s A');
                $connections['execution_broker'] = 'dhan';
                $connections['dhan'] = [
                    'connected' => true,
                    'skipped' => false,
                    'client_id' => $clientId,
                    'access_token' => $accessToken,
                    'connected_at' => $connectedAt,
                ];
                save_connections($connections);

                if (is_ajax_request()) {
                    json_response([
                        'ok' => true,
                        'connected' => true,
                        'connected_at' => $connectedAt,
                        'message' => 'Execution Connect (Dhan) linked.',
                    ]);
                }

                set_flash_toast('Execution Connect (Dhan) linked.', 'success');
                redirect_to('execution_connect.php');
            }
        }
    }
}

$d = $connections['dhan'];
$upstoxConnected = !empty($connections['upstox']['connected']);
$selectedBroker = $connections['execution_broker'] === 'other' ? 'other' : 'dhan';
$isConnected = !empty($d['connected']);
$currentPage = 3;
$pageTitle = 'Execution Connect — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 3 of 7 &middot; Order Execution Routing</p>
    <h1 class="page-title">Execution Connect</h1>
    <p class="page-subtitle">Choose an execution broker and link your API credentials for NSE GTT order routing and margin verification.</p>
  </div>
  <div class="page-header-meta">
    <?php if ($isConnected): ?>
      <span id="broker-status-badge" class="status-badge status-badge-connected">&#10003; Connected</span>
    <?php else: ?>
      <span id="broker-status-badge" class="status-badge status-badge-pending">Not Connected</span>
    <?php endif; ?>
  </div>
</div>

<div class="broker-layout">
  <div class="surface-card">
    <div class="provider-selector-row">
      <div class="form-field">
        <label class="form-label" for="execution-broker-select">Select Broker</label>
        <select id="execution-broker-select" class="form-select" data-endpoint="execution_connect.php" data-param="broker">
          <option value="dhan"<?= $selectedBroker === 'dhan' ? ' selected' : '' ?>>Dhan</option>
          <option value="other"<?= $selectedBroker === 'other' ? ' selected' : '' ?>>Other (Coming Soon)</option>
        </select>
      </div>
    </div>

    <!-- Active Dhan Broker Section -->
    <div id="broker-panel-dhan" class="<?= $selectedBroker === 'dhan' ? '' : 'is-hidden' ?>">
      <div class="broker-card-header">
        <div>
          <h2 class="broker-title">Dhan HQ API Credentials</h2>
          <p class="broker-sub" id="dhan-sub-status">
            <?= $isConnected
                ? 'Dhan HQ linked at ' . e($d['connected_at'])
                : 'Provide your Dhan Client ID and active JWT Access Token.' ?>
          </p>
        </div>
        <button type="button" id="btn-fill-dhan" class="btn btn-ghost btn-sm">Fill Sandbox Keys</button>
      </div>

      <form id="dhan-form" method="post" action="execution_connect.php" novalidate>
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="connect" />
        <div class="form-grid">
          <div class="form-field form-field-full">
            <label class="form-label" for="dhan-client-id">Client ID</label>
            <input
              id="dhan-client-id"
              name="client_id"
              type="text"
              class="form-input form-input-mono"
              placeholder="e.g. 1100482910"
              value="<?= e($d['client_id']) ?>"
              required
            />
          </div>
          <div class="form-field form-field-full">
            <label class="form-label" for="dhan-token">Access Token</label>
            <input
              id="dhan-token"
              name="access_token"
              type="password"
              class="form-input form-input-mono"
              placeholder="<?= !empty($d['access_token']) ? 'Stored on server (leave blank to keep)' : 'Paste Dhan HQ API access token' ?>"
              value=""
              required
            />
          </div>
        </div>

        <div id="dhan-error" class="form-error<?= $errorMsg !== '' ? '' : ' is-hidden' ?>" role="alert"><?= e($errorMsg) ?></div>

        <div class="broker-actions">
          <div class="broker-actions-left">
            <a href="data_bridge.php" class="btn btn-ghost">&larr; Back</a>
            <button type="submit" id="btn-connect-dhan" class="btn <?= $isConnected ? 'btn-secondary' : 'btn-primary' ?>">
              <?= $isConnected ? 'Reconnect Dhan' : 'Connect Dhan' ?>
            </button>
          </div>
          <div class="broker-actions-right">
            <?php if (!$isConnected): ?>
              <button type="submit" name="action" value="skip" class="btn btn-ghost btn-skip-action">Skip for Now</button>
            <?php endif; ?>
            <a
              id="btn-next-dhan"
              href="upload_csv.php"
              class="btn <?= $isConnected ? 'btn-success' : 'btn-secondary is-disabled-link' ?>"
              data-requires-connected="<?= $isConnected ? '0' : '1' ?>"
            >Proceed to CSV Upload &rarr;</a>
          </div>
        </div>
      </form>
    </div>

    <!-- Other Broker Coming Soon Section -->
    <div id="broker-panel-other" class="<?= $selectedBroker === 'other' ? '' : 'is-hidden' ?>">
      <div class="coming-soon-panel" role="status">
        <h2 class="coming-soon-title">More Execution Brokers Coming Soon</h2>
        <p class="coming-soon-text">More execution brokers will be supported soon. Select Dhan from the dropdown above to connect your active GTT execution account.</p>
        <button type="button" id="btn-switch-dhan" class="btn btn-primary btn-sm">Switch Back to Dhan</button>
      </div>
      <div class="broker-actions">
        <div class="broker-actions-left">
          <a href="data_bridge.php" class="btn btn-ghost">&larr; Back</a>
        </div>
        <div class="broker-actions-right">
          <?php if (!$isConnected): ?>
            <form method="post" action="execution_connect.php" class="inline-action-form">
              <?= csrf_field() ?>
              <input type="hidden" name="action" value="skip" />
              <button type="submit" class="btn btn-ghost">Skip for Now</button>
            </form>
          <?php endif; ?>
          <a
            href="upload_csv.php"
            class="btn <?= $isConnected ? 'btn-success' : 'btn-secondary is-disabled-link' ?>"
            data-requires-connected="<?= $isConnected ? '0' : '1' ?>"
          >Proceed to CSV Upload &rarr;</a>
        </div>
      </div>
    </div>
  </div>

  <aside class="checklist-panel">
    <h3 class="checklist-title">GTT Order Routing</h3>
    <ul class="checklist-items">
      <li class="checklist-item">
        <strong>Forever / GTT Support</strong>
        Supports single-leg entry triggers paired with OCO Target &amp; Stop Loss conditions.
      </li>
      <li class="checklist-item">
        <strong>Data Bridge Status</strong>
        <?= $upstoxConnected
            ? 'Data Bridge (Upstox) is active and synced.'
            : 'Data Bridge skipped &mdash; Execution broker will serve as primary quote source.' ?>
      </li>
      <li class="checklist-item">
        <strong>Next Step</strong>
        Upload your NSE candidate watchlist CSV for automated ranking.
      </li>
    </ul>
  </aside>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
