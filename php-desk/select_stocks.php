<?php
/**
 * GTT Desk — Page 5: Ranked Stock Selection & Filtering
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = guard_workflow_page(5);
$stocks = load_ranked_stocks();
$errorMsg = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf_token(request_csrf_token())) {
        $errorMsg = 'Security token expired. Please refresh and try again.';
        if (is_ajax_request()) {
            json_response(['ok' => false, 'error' => $errorMsg], 403);
        }
    } else {
        $action = (string) ($_POST['action'] ?? 'proceed');

        $selectedMap = [];
        if (isset($_POST['selected_symbols']) && is_array($_POST['selected_symbols'])) {
            foreach ($_POST['selected_symbols'] as $sym) {
                $cleanSym = strtoupper(trim((string) $sym));
                if ($cleanSym !== '') {
                    $selectedMap[$cleanSym] = true;
                }
            }
        }

        foreach ($stocks as &$stock) {
            $sym = strtoupper((string) ($stock['symbol'] ?? ''));
            $stock['selected'] = isset($selectedMap[$sym]);
        }
        unset($stock);

        $filterQuery = trim((string) ($_POST['filter_query'] ?? $state['filter_query']));
        $minRR = (string) ($_POST['min_rr_filter'] ?? $state['min_rr_filter']);
        if (!in_array($minRR, ['all', '2.0', '2.5'], true)) {
            $minRR = 'all';
        }

        $state['filter_query'] = $filterQuery;
        $state['min_rr_filter'] = $minRR;

        save_ranked_stocks($stocks);
        save_session_state($state);

        $selectedCount = count(get_selected_stocks($stocks));

        if ($action === 'save_state' || is_ajax_request()) {
            if ($action === 'proceed') {
                if ($selectedCount === 0) {
                    json_response(['ok' => false, 'error' => 'Please select at least one stock before proceeding.'], 400);
                }
                $state['current_page'] = 6;
                save_session_state($state);
                json_response(['ok' => true, 'selected_count' => $selectedCount, 'redirect' => 'allocate_capital.php']);
            }
            json_response(['ok' => true, 'selected_count' => $selectedCount]);
        }

        if ($selectedCount === 0) {
            $errorMsg = 'Please select at least one stock before proceeding to Capital Allocation.';
        } else {
            $state['current_page'] = 6;
            save_session_state($state);
            redirect_to('allocate_capital.php');
        }
    }
}

$filterQuery = (string) ($state['filter_query'] ?? '');
$minRRFilter = (string) ($state['min_rr_filter'] ?? 'all');
if (!in_array($minRRFilter, ['all', '2.0', '2.5'], true)) {
    $minRRFilter = 'all';
}

$minRRNum = 0.0;
if ($minRRFilter === '2.0') {
    $minRRNum = 2.0;
} elseif ($minRRFilter === '2.5') {
    $minRRNum = 2.5;
}

$qLower = strtolower(trim($filterQuery));
$visibleStocks = [];
foreach ($stocks as $st) {
    $matchesQuery = $qLower === ''
        || str_contains(strtolower((string) $st['symbol']), $qLower)
        || str_contains(strtolower((string) $st['name']), $qLower);
    $matchesRR = (float) $st['riskRewardRatio'] >= $minRRNum;
    if ($matchesQuery && $matchesRR) {
        $visibleStocks[] = $st;
    }
}

$selectedAllCount = count(get_selected_stocks($stocks));
$visibleCount = count($visibleStocks);
$visibleSelectedCount = 0;
foreach ($visibleStocks as $st) {
    if (!empty($st['selected'])) {
        $visibleSelectedCount++;
    }
}
$allVisibleSelected = $visibleCount > 0 && $visibleSelectedCount === $visibleCount;
$someVisibleSelected = $visibleSelectedCount > 0 && $visibleSelectedCount < $visibleCount;

$currentPage = 5;
$pageTitle = 'Ranked Stock Selection — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 5 of 7 &middot; <?= e($state['uploaded_file_name'] !== '' ? $state['uploaded_file_name'] : 'Watchlist') ?> &middot; <?= count($stocks) ?> Stocks Ranked</p>
    <h1 class="page-title">Ranked Stock Selection</h1>
    <p class="page-subtitle">Stocks are ranked using close (LTP), % change momentum, and trading volume with simulated GTT bracket projections.</p>
  </div>
  <div class="page-header-meta">
    <span class="selection-summary"><strong id="top-selected-count"><?= $selectedAllCount ?></strong> of <?= count($stocks) ?> selected</span>
  </div>
</div>

<?php if ($errorMsg !== ''): ?>
  <div id="select-error" class="form-error" role="alert"><?= e($errorMsg) ?></div>
<?php else: ?>
  <div id="select-error" class="form-error is-hidden" role="alert"></div>
<?php endif; ?>

<form id="select-stocks-form" method="post" action="select_stocks.php" data-total-stocks="<?= count($stocks) ?>">
  <?= csrf_field() ?>
  <input type="hidden" name="action" value="proceed" />
  <input type="hidden" name="min_rr_filter" id="min-rr-input" value="<?= e($minRRFilter) ?>" />

  <div class="table-toolbar">
    <div class="toolbar-left">
      <input
        id="stock-search"
        name="filter_query"
        type="search"
        class="form-input search-input"
        placeholder="Filter by stock name or symbol..."
        value="<?= e($filterQuery) ?>"
      />
      <div class="segmented-control" role="group" aria-label="Minimum Risk-Reward Filter">
        <button type="button" class="segmented-btn<?= $minRRFilter === 'all' ? ' is-active' : '' ?>" data-rr-filter="all">All</button>
        <button type="button" class="segmented-btn<?= $minRRFilter === '2.0' ? ' is-active' : '' ?>" data-rr-filter="2.0">1:2.0+</button>
        <button type="button" class="segmented-btn<?= $minRRFilter === '2.5' ? ' is-active' : '' ?>" data-rr-filter="2.5">1:2.5+</button>
      </div>
    </div>
    <div class="toolbar-right">
      <button type="button" id="btn-toggle-all" class="btn btn-secondary btn-sm">
        <?= $allVisibleSelected ? 'Deselect Visible' : 'Select All' ?>
      </button>
    </div>
  </div>

  <div class="table-container">
    <table class="data-table">
      <thead>
        <tr>
          <th class="checkbox-cell">
            <input
              id="header-select-all"
              type="checkbox"
              class="custom-checkbox"
              aria-label="Select all visible stocks"
              data-indeterminate="<?= $someVisibleSelected ? '1' : '0' ?>"
              <?= $allVisibleSelected ? 'checked' : '' ?>
            />
          </th>
          <th>Rank #</th>
          <th>Stock Name / Symbol</th>
          <th class="text-right">LTP / Close (&#8377;)</th>
          <th class="text-right">% Change</th>
          <th class="text-right">Volume</th>
          <th class="text-right">Target (&#8377;)</th>
          <th class="text-right">Stop Loss (&#8377;)</th>
          <th class="text-right">Risk-Reward</th>
          <th class="text-right">Est. Profit (&#8377;)</th>
        </tr>
      </thead>
      <tbody id="stocks-table-body">
        <?php
        // Render all rows so client-side search/R:R filtering works instantaneously without reload,
        // while matching server-side initial filter visibility via .is-hidden.
        foreach ($stocks as $st):
          $sym = (string) $st['symbol'];
          $name = (string) $st['name'];
          $isSelected = !empty($st['selected']);
          $pctChange = (float) $st['pctChange'];
          $chgClass = $pctChange >= 0 ? 'text-positive' : 'text-negative';
          $rrVal = (float) $st['riskRewardRatio'];
          $matchesQuery = $qLower === ''
              || str_contains(strtolower($sym), $qLower)
              || str_contains(strtolower($name), $qLower);
          $isVisible = $matchesQuery && ($rrVal >= $minRRNum);
        ?>
          <tr
            class="is-selectable<?= $isSelected ? ' is-selected' : '' ?><?= $isVisible ? '' : ' is-hidden' ?>"
            data-stock-row="<?= e($sym) ?>"
            data-symbol="<?= e(strtolower($sym)) ?>"
            data-name="<?= e(strtolower($name)) ?>"
            data-rr="<?= e($rrVal) ?>"
          >
            <td class="checkbox-cell">
              <input
                type="checkbox"
                name="selected_symbols[]"
                value="<?= e($sym) ?>"
                class="custom-checkbox"
                data-stock-check="<?= e($sym) ?>"
                aria-label="Select <?= e($sym) ?>"
                <?= $isSelected ? 'checked' : '' ?>
              />
            </td>
            <td><span class="rank-index">#<?= e((int) $st['rank']) ?></span></td>
            <td>
              <span class="stock-name-primary"><?= e($name) ?></span>
              <span class="stock-symbol"><?= e($sym) ?></span>
            </td>
            <td class="text-right tabular-nums"><?= e(format_inr((float) $st['ltp'])) ?></td>
            <td class="text-right tabular-nums <?= e($chgClass) ?>"><strong><?= e(format_pct_change($pctChange)) ?></strong></td>
            <td class="text-right tabular-nums">
              <?= e(format_volume((float) $st['volume'])) ?>
              <span class="stock-meta"><?= e(format_indian_number((int) $st['volume'])) ?></span>
            </td>
            <td class="text-right tabular-nums text-positive"><?= e(format_inr((float) $st['targetPrice'])) ?></td>
            <td class="text-right tabular-nums text-negative"><?= e(format_inr((float) $st['stopLoss'])) ?></td>
            <td class="text-right tabular-nums"><strong>1:<?= e(number_format($rrVal, 2, '.', '')) ?></strong></td>
            <td class="text-right tabular-nums text-positive">
              +<?= e(format_inr((float) $st['estimatedProfit'])) ?>
              <span class="stock-meta">+<?= e(number_format((float) $st['upsidePct'], 1, '.', '')) ?>% / sh</span>
            </td>
          </tr>
        <?php endforeach; ?>
        <tr id="stocks-empty-row" class="<?= $visibleCount === 0 ? '' : 'is-hidden' ?>">
          <td colspan="10" class="text-center table-empty-cell">
            No stocks match your current search or Risk-Reward filter.
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="table-footer-bar">
    <div class="selection-summary">
      <strong id="footer-selected-count"><?= $selectedAllCount ?></strong> of <?= count($stocks) ?> stocks selected for GTT staging
    </div>
    <div class="broker-actions-right">
      <a href="upload_csv.php" class="btn btn-ghost">&larr; Upload Different CSV</a>
      <button type="submit" id="btn-to-capital" class="btn btn-primary"<?= $selectedAllCount === 0 ? ' disabled' : '' ?>>
        Proceed to Capital Allocation &rarr;
      </button>
    </div>
  </div>
</form>

<?php require __DIR__ . '/includes/footer.php'; ?>
