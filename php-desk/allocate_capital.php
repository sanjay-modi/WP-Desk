<?php
/**
 * GTT Desk — Page 6: Capital Allocation & GTT Order Confirmation
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(6);
$stocks = load_ranked_stocks();
$selectedStocks = get_selected_stocks($stocks);
$errorMsg = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf_token(request_csrf_token())) {
        $errorMsg = 'Security token expired. Please refresh and try again.';
        if (is_ajax_request()) {
            json_response(['ok' => false, 'error' => $errorMsg], 403);
        }
    } else {
        $action = (string) ($_POST['action'] ?? 'place_gtt');

        $rawCapital = isset($_POST['capital']) ? (float) $_POST['capital'] : (float) $state['capital'];
        $capital = (is_finite($rawCapital) && $rawCapital >= 0) ? round($rawCapital, 2) : 0.0;

        $mode = ($_POST['allocation_mode'] ?? $state['allocation_mode']) === 'custom' ? 'custom' : 'equal';

        $customAllocations = [];
        if (isset($_POST['custom_allocations']) && is_array($_POST['custom_allocations'])) {
            foreach ($_POST['custom_allocations'] as $sym => $val) {
                $cleanSym = strtoupper(trim((string) $sym));
                if ($cleanSym === '') {
                    continue;
                }
                $numVal = (float) $val;
                $customAllocations[$cleanSym] = (is_finite($numVal) && $numVal >= 0) ? round($numVal, 2) : 0.0;
            }
        } elseif (is_array($state['custom_allocations'])) {
            $customAllocations = $state['custom_allocations'];
        }

        $state['capital'] = $capital > 0 ? $capital : 0.0;
        $state['allocation_mode'] = $mode;
        $state['custom_allocations'] = $customAllocations;
        save_session_state($state);

        $snapshot = compute_allocation_snapshot($selectedStocks, $capital, $mode, $customAllocations);

        if ($action === 'save_state') {
            json_response([
                'ok' => true,
                'snapshot' => [
                    'totalCapital' => $snapshot['totalCapital'],
                    'totalAssigned' => $snapshot['totalAssigned'],
                    'totalDeployed' => $snapshot['totalDeployed'],
                    'remainingCash' => $snapshot['remainingCash'],
                    'totalExpectedProfit' => $snapshot['totalExpectedProfit'],
                    'totalQty' => $snapshot['totalQty'],
                    'overBudget' => $snapshot['overBudget'],
                ],
            ]);
        }

        if ($action === 'place_gtt') {
            $activeRows = array_values(array_filter($snapshot['rows'], static fn(array $r): bool => (int) $r['qty'] > 0));

            if ($snapshot['overBudget'] || count($activeRows) === 0) {
                $errorMsg = $snapshot['overBudget']
                    ? 'Custom allocated total exceeds Available Capital. Adjust amounts or Auto-Balance Equally.'
                    : 'Available capital is too low to purchase at least 1 share of any selected stock.';
                if (is_ajax_request()) {
                    json_response(['ok' => false, 'error' => $errorMsg], 400);
                }
            } else {
                $nowFormatted = date('d/m/Y, h:i:s A');
                $orders = [];

                foreach ($activeRows as $r) {
                    $st = $r['stock'];
                    $orderId = 'GTT-' . random_int(10000000, 99999999);
                    $orders[] = [
                        'orderId' => $orderId,
                        'symbol' => (string) $st['symbol'],
                        'name' => (string) $st['name'],
                        'rank' => (int) $st['rank'],
                        'qty' => (int) $r['qty'],
                        'ltp' => (float) $st['ltp'],
                        'pctChange' => (float) ($st['pctChange'] ?? 0.0),
                        'volume' => (int) ($st['volume'] ?? 0),
                        'triggerPrice' => (float) $st['triggerPrice'],
                        'targetPrice' => (float) $st['targetPrice'],
                        'stopLoss' => (float) $st['stopLoss'],
                        'allocatedAmount' => (float) $r['deployedAmount'],
                        'expectedProfit' => (float) $r['expectedProfit'],
                        'riskAmount' => (float) $r['riskAmount'],
                        'riskRewardRatio' => (float) $st['riskRewardRatio'],
                        'status' => 'GTT Active',
                        'placedAt' => $nowFormatted,
                    ];
                }

                save_gtt_orders($orders);

                $state['workflow_completed'] = true;
                $state['completed_at'] = $nowFormatted;
                $state['current_page'] = 7;
                save_session_state($state);

                $msg = count($orders) . ' GTT orders placed and locked to session.';
                set_flash_toast($msg, 'success');

                if (is_ajax_request()) {
                    json_response([
                        'ok' => true,
                        'order_count' => count($orders),
                        'message' => $msg,
                        'redirect' => 'summary.php',
                    ]);
                }

                redirect_to('summary.php');
            }
        }
    }
}

$capital = (float) ($state['capital'] ?? 100000);
$allocationMode = ($state['allocation_mode'] ?? 'equal') === 'custom' ? 'custom' : 'equal';
$customAllocations = is_array($state['custom_allocations']) ? $state['custom_allocations'] : [];

$snap = compute_allocation_snapshot($selectedStocks, $capital, $allocationMode, $customAllocations);
$eligibleCount = count(array_filter($snap['rows'], static fn(array $r): bool => (int) $r['qty'] > 0));
$canSubmit = !$snap['overBudget'] && $snap['totalQty'] > 0;

$currentPage = 6;
$pageTitle = 'Capital Allocation & GTT Confirmation — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 6 of 7 &middot; Position Sizing &amp; OCO Brackets</p>
    <h1 class="page-title">Capital Allocation &amp; GTT Confirmation</h1>
    <p class="page-subtitle">Set your trading capital, verify integer share quantities (floor(Assigned / LTP)), and dispatch GTT orders.</p>
  </div>
</div>

<?php if ($errorMsg !== ''): ?>
  <div id="alloc-server-error" class="form-error" role="alert"><?= e($errorMsg) ?></div>
<?php endif; ?>

<form id="allocate-capital-form" method="post" action="allocate_capital.php" data-selected-count="<?= count($selectedStocks) ?>">
  <?= csrf_field() ?>
  <input type="hidden" name="action" value="place_gtt" />
  <input type="hidden" name="allocation_mode" id="alloc-mode-input" value="<?= e($allocationMode) ?>" />

  <div class="capital-bar">
    <div class="capital-input-group">
      <label class="form-label" for="input-total-capital">
        <span>Total Available Capital (&#8377;)</span>
        <span id="capital-lakhs-hint" class="tabular-nums text-positive"><?= e(format_lakhs_crores($snap['totalCapital'])) ?></span>
      </label>
      <input
        id="input-total-capital"
        name="capital"
        type="number"
        min="0"
        step="5000"
        class="form-input form-input-mono"
        value="<?= e((int) round($snap['totalCapital'])) ?>"
      />
      <div class="capital-presets">
        <button type="button" class="preset-btn" data-cap-preset="50000">&#8377;50,000</button>
        <button type="button" class="preset-btn" data-cap-preset="100000">&#8377;1,00,000</button>
        <button type="button" class="preset-btn" data-cap-preset="250000">&#8377;2,50,000</button>
        <button type="button" class="preset-btn" data-cap-preset="500000">&#8377;5,00,000</button>
      </div>
    </div>

    <div class="allocation-mode-group">
      <span class="form-label">Allocation Strategy</span>
      <div class="segmented-control" role="group" aria-label="Allocation Mode">
        <button type="button" class="segmented-btn<?= $allocationMode === 'equal' ? ' is-active' : '' ?>" data-alloc-mode="equal">Equal Allocation</button>
        <button type="button" class="segmented-btn<?= $allocationMode === 'custom' ? ' is-active' : '' ?>" data-alloc-mode="custom">Custom Allocation</button>
      </div>
      <span class="form-hint" id="alloc-mode-hint">
        <?= $allocationMode === 'equal'
            ? 'Divides capital equally across ' . count($selectedStocks) . ' selected stocks.'
            : 'Edit rupee allocation per stock directly in the table below.' ?>
      </span>
    </div>
  </div>

  <div class="kpi-strip" id="alloc-kpi-strip">
    <div class="kpi-cell">
      <p class="kpi-label">Available Capital</p>
      <p class="kpi-value" id="kpi-avail-cap"><?= e(format_inr($snap['totalCapital'], 0)) ?></p>
      <p class="kpi-sub" id="kpi-avail-sub"><?= e(format_lakhs_crores($snap['totalCapital'])) ?></p>
    </div>
    <div class="kpi-cell">
      <p class="kpi-label">Total Allocated Capital</p>
      <p class="kpi-value" id="kpi-deployed-cap"><?= e(format_inr($snap['totalDeployed'])) ?></p>
      <p class="kpi-sub" id="kpi-deployed-sub"><?= e(format_indian_number($snap['totalQty'])) ?> total shares</p>
    </div>
    <div class="kpi-cell">
      <p class="kpi-label">Remaining Cash</p>
      <p class="kpi-value <?= $snap['remainingCash'] < 0 ? 'text-negative' : 'text-amber' ?>" id="kpi-rem-cash"><?= e(format_inr($snap['remainingCash'])) ?></p>
      <p class="kpi-sub" id="kpi-rem-sub">Unallocated / fractional residue</p>
    </div>
    <div class="kpi-cell">
      <p class="kpi-label">Projected Target Profit</p>
      <p class="kpi-value text-positive" id="kpi-exp-profit">+<?= e(format_inr($snap['totalExpectedProfit'])) ?></p>
      <p class="kpi-sub" id="kpi-exp-sub">If all targets trigger</p>
    </div>
  </div>

  <div class="table-container">
    <table class="data-table">
      <thead>
        <tr>
          <th>Rank #</th>
          <th>Stock Name / Symbol</th>
          <th class="text-right">LTP / Trigger (&#8377;)</th>
          <th class="text-right">Target (&#8377;)</th>
          <th class="text-right">Stop Loss (&#8377;)</th>
          <th class="text-right">Assigned Amount (&#8377;)</th>
          <th class="text-right">Qty</th>
          <th class="text-right">Deployed (&#8377;)</th>
          <th class="text-right">Est. Profit (&#8377;)</th>
        </tr>
      </thead>
      <tbody id="alloc-table-body">
        <?php foreach ($snap['rows'] as $row):
          $st = $row['stock'];
          $sym = (string) $st['symbol'];
          $pctChange = (float) $st['pctChange'];
          $chgClass = $pctChange >= 0 ? 'text-positive' : 'text-negative';
        ?>
          <tr
            data-alloc-row="<?= e($sym) ?>"
            data-ltp="<?= e((float) $st['ltp']) ?>"
            data-est-profit="<?= e((float) $st['estimatedProfit']) ?>"
            data-risk-per-share="<?= e((float) $st['riskPerShare']) ?>"
          >
            <td><span class="rank-index">#<?= e((int) $st['rank']) ?></span></td>
            <td>
              <span class="stock-name-primary"><?= e((string) $st['name']) ?></span>
              <span class="stock-meta">
                <span class="stock-symbol"><?= e($sym) ?></span> &middot;
                <span class="<?= e($chgClass) ?>"><?= e(format_pct_change($pctChange)) ?></span> &middot;
                Vol <?= e(format_volume((float) $st['volume'])) ?>
              </span>
            </td>
            <td class="text-right tabular-nums"><?= e(format_inr((float) $st['triggerPrice'])) ?></td>
            <td class="text-right tabular-nums text-positive"><?= e(format_inr((float) $st['targetPrice'])) ?></td>
            <td class="text-right tabular-nums text-negative"><?= e(format_inr((float) $st['stopLoss'])) ?></td>
            <td class="text-right" data-assigned-cell>
              <?php if ($allocationMode === 'custom'): ?>
                <input
                  type="number"
                  min="0"
                  step="500"
                  name="custom_allocations[<?= e($sym) ?>]"
                  class="form-input inline-amount-input"
                  data-custom-alloc="<?= e($sym) ?>"
                  value="<?= e((int) round((float) $row['assignedAmount'])) ?>"
                  aria-label="Assigned amount for <?= e($sym) ?>"
                />
              <?php else: ?>
                <span class="tabular-nums"><?= e(format_inr((float) $row['assignedAmount'], 0)) ?></span>
              <?php endif; ?>
            </td>
            <td class="text-right tabular-nums" data-qty-cell><strong><?= e(format_indian_number((int) $row['qty'])) ?></strong></td>
            <td class="text-right tabular-nums" data-deployed-cell><?= e(format_inr((float) $row['deployedAmount'])) ?></td>
            <td class="text-right tabular-nums text-positive" data-profit-cell>+<?= e(format_inr((float) $row['expectedProfit'])) ?></td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>

  <div id="alloc-warning-region">
    <?php if ($snap['overBudget']): ?>
      <div class="form-error form-error-row" role="alert">
        <span>Custom allocated total (<?= e(format_inr($snap['totalAssigned'], 0)) ?>) exceeds Available Capital (<?= e(format_inr($snap['totalCapital'], 0)) ?>).</span>
        <button type="button" id="btn-autobalance" class="btn btn-secondary btn-sm">Auto-Balance Equally</button>
      </div>
    <?php elseif ($snap['totalQty'] === 0): ?>
      <div class="form-error" role="alert">
        Available capital is too low to purchase at least 1 share of any selected stock.
      </div>
    <?php endif; ?>
  </div>

  <div class="table-footer-bar">
    <div class="selection-summary" id="alloc-footer-summary">
      Ready to place <strong><?= $eligibleCount ?></strong> GTT bracket orders
    </div>
    <div class="broker-actions-right">
      <a href="select_stocks.php" class="btn btn-ghost">&larr; Edit Selection</a>
      <button type="submit" id="btn-confirm-gtt" class="btn btn-success btn-lg"<?= $canSubmit ? '' : ' disabled' ?>>
        Confirm &amp; Place GTT Orders
      </button>
    </div>
  </div>
</form>

<?php require __DIR__ . '/includes/footer.php'; ?>
