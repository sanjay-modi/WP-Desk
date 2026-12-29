<?php
/**
 * GTT Desk — Page 7: Final Trading Stock List & Summary (Locked Once Placed)
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(7);
$orders = load_gtt_orders();

$totalDeployed = 0.0;
$totalExpectedProfit = 0.0;
$totalRisk = 0.0;
$totalQty = 0;

foreach ($orders as $ord) {
    $totalDeployed += (float) ($ord['allocatedAmount'] ?? 0.0);
    $totalExpectedProfit += (float) ($ord['expectedProfit'] ?? 0.0);
    $totalRisk += (float) ($ord['riskAmount'] ?? 0.0);
    $totalQty += (int) ($ord['qty'] ?? 0);
}

$overallRR = $totalRisk > 0 ? ($totalExpectedProfit / $totalRisk) : 0.0;
$upsidePct = $totalDeployed > 0 ? (($totalExpectedProfit / $totalDeployed) * 100) : 0.0;
$capital = (float) ($state['capital'] ?? 0.0);
$capitalUtilPct = $capital > 0 ? (($totalDeployed / $capital) * 100) : 100.0;

$currentPage = 7;
$pageTitle = 'Final Trading Stock List & Summary — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 7 of 7 &middot; Active NSE GTT Portfolio &middot; Placed <?= e($state['completed_at'] ?? '') ?></p>
    <h1 class="page-title">Final Trading Stock List &amp; Summary</h1>
    <p class="page-subtitle">Your Good Till Triggered orders are active. Reloading this browser tab will always return directly to this summary.</p>
  </div>
  <div class="page-header-meta">
    <a href="export_csv.php" id="btn-export-gtt" class="btn btn-secondary">Export Orders CSV</a>
    <button type="button" id="btn-reset-session" class="btn btn-danger">Reset / Start New Trading Session</button>
  </div>
</div>

<div class="kpi-strip">
  <div class="kpi-cell">
    <p class="kpi-label">Total GTT Orders Placed</p>
    <p class="kpi-value"><?= count($orders) ?></p>
    <p class="kpi-sub"><?= e(format_indian_number($totalQty)) ?> total shares &middot; GTT Active</p>
  </div>
  <div class="kpi-cell">
    <p class="kpi-label">Total Capital Deployed</p>
    <p class="kpi-value"><?= e(format_inr($totalDeployed)) ?></p>
    <p class="kpi-sub"><?= e(format_lakhs_crores($totalDeployed)) ?> &middot; <?= e(number_format($capitalUtilPct, 1, '.', '')) ?>% of capital</p>
  </div>
  <div class="kpi-cell">
    <p class="kpi-label">Expected Total Profit</p>
    <p class="kpi-value text-positive">+<?= e(format_inr($totalExpectedProfit)) ?></p>
    <p class="kpi-sub">+<?= e(number_format($upsidePct, 2, '.', '')) ?>% target upside</p>
  </div>
  <div class="kpi-cell">
    <p class="kpi-label">Overall Risk-Reward Ratio</p>
    <p class="kpi-value">1:<?= e(number_format($overallRR, 2, '.', '')) ?></p>
    <p class="kpi-sub">Max risk <?= e(format_inr($totalRisk)) ?></p>
  </div>
</div>

<div class="table-container">
  <table class="data-table">
    <thead>
      <tr>
        <th>Rank #</th>
        <th>Stock Name / Symbol</th>
        <th class="text-right">% Chg / Vol</th>
        <th class="text-right">Qty</th>
        <th class="text-right">Buy Trigger / LTP (&#8377;)</th>
        <th class="text-right">Target GTT (&#8377;)</th>
        <th class="text-right">Stop Loss GTT (&#8377;)</th>
        <th class="text-right">Allocated Amount (&#8377;)</th>
        <th class="text-right">Order Status</th>
      </tr>
    </thead>
    <tbody>
      <?php foreach ($orders as $ord):
        $ordPct = (float) ($ord['pctChange'] ?? 0.0);
        $ordChgClass = $ordPct >= 0 ? 'text-positive' : 'text-negative';
      ?>
        <tr>
          <td><span class="rank-index">#<?= e((int) ($ord['rank'] ?? 0)) ?></span></td>
          <td>
            <span class="stock-name-primary"><?= e((string) ($ord['name'] ?? '')) ?></span>
            <span class="stock-meta">
              <span class="stock-symbol"><?= e((string) ($ord['symbol'] ?? '')) ?></span> &middot;
              <?= e((string) ($ord['orderId'] ?? '')) ?>
            </span>
          </td>
          <td class="text-right tabular-nums <?= e($ordChgClass) ?>">
            <?= e(format_pct_change($ordPct)) ?>
            <span class="stock-meta">Vol <?= e(format_volume((float) ($ord['volume'] ?? 0))) ?></span>
          </td>
          <td class="text-right tabular-nums"><strong><?= e(format_indian_number((int) ($ord['qty'] ?? 0))) ?></strong></td>
          <td class="text-right tabular-nums"><?= e(format_inr((float) ($ord['triggerPrice'] ?? 0.0))) ?></td>
          <td class="text-right tabular-nums text-positive"><?= e(format_inr((float) ($ord['targetPrice'] ?? 0.0))) ?></td>
          <td class="text-right tabular-nums text-negative"><?= e(format_inr((float) ($ord['stopLoss'] ?? 0.0))) ?></td>
          <td class="text-right tabular-nums"><?= e(format_inr((float) ($ord['allocatedAmount'] ?? 0.0))) ?></td>
          <td class="text-right">
            <span class="status-badge status-badge-active">&#10003; <?= e((string) ($ord['status'] ?? 'GTT Active')) ?></span>
          </td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
