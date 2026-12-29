<?php
/**
 * GTT Desk — Page 4: Upload Stock CSV & Load Sample CSV
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/csv_helper.php';

$state = guard_workflow_page(4);
$stocks = load_ranked_stocks();
$errorMsg = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf_token(request_csrf_token())) {
        $errorMsg = 'Security token expired. Please refresh and retry.';
        if (is_ajax_request()) {
            json_response(['ok' => false, 'error' => $errorMsg], 403);
        }
    } else {
        $action = (string) ($_POST['action'] ?? 'upload');
        $csvContent = '';
        $fileName = '';

        try {
            if ($action === 'sample') {
                if (!is_file(GTT_SAMPLE_CSV_PATH)) {
                    throw new RuntimeException('Sample CSV file is missing from sample/nse_sample_10.csv.');
                }
                $raw = file_get_contents(GTT_SAMPLE_CSV_PATH);
                if ($raw === false) {
                    throw new RuntimeException('Could not read sample CSV file.');
                }
                $csvContent = $raw;
                $fileName = 'nse_sample_10_stocks.csv';
            } else {
                if (!isset($_FILES['csv_file']) || !is_array($_FILES['csv_file'])) {
                    throw new InvalidArgumentException('Please select a valid .csv file to upload.');
                }
                $file = $_FILES['csv_file'];
                if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                    throw new InvalidArgumentException('File upload failed. Please try selecting your .csv file again.');
                }
                $origName = basename((string) ($file['name'] ?? ''));
                $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
                if ($ext !== 'csv') {
                    throw new InvalidArgumentException('Unsupported file type. Please select a valid .csv file.');
                }
                $size = (int) ($file['size'] ?? 0);
                if ($size <= 0 || $size > GTT_MAX_CSV_BYTES) {
                    throw new InvalidArgumentException('CSV file must be between 1 byte and 2 MB.');
                }
                $tmpPath = (string) ($file['tmp_name'] ?? '');
                if (!is_uploaded_file($tmpPath)) {
                    throw new InvalidArgumentException('Invalid upload source.');
                }
                $raw = file_get_contents($tmpPath);
                if ($raw === false) {
                    throw new RuntimeException('Could not read the uploaded CSV file.');
                }
                $csvContent = $raw;
                $fileName = preg_replace('/[^a-zA-Z0-9._-]/', '_', $origName) ?: 'uploaded_watchlist.csv';
            }

            $ranked = parse_and_rank_stocks_csv($csvContent);

            save_ranked_stocks($ranked);
            $state['uploaded_file_name'] = $fileName;
            $state['custom_allocations'] = [];
            $state['filter_query'] = '';
            $state['min_rr_filter'] = 'all';
            $state['current_page'] = 5;
            save_session_state($state);

            if (is_ajax_request()) {
                json_response([
                    'ok' => true,
                    'count' => count($ranked),
                    'file_name' => $fileName,
                    'redirect' => 'select_stocks.php',
                ]);
            }

            set_flash_toast('Ranked ' . count($ranked) . ' NSE stocks from CSV.', 'success');
            redirect_to('select_stocks.php');
        } catch (Throwable $ex) {
            $errorMsg = $ex->getMessage();
            if (is_ajax_request()) {
                json_response(['ok' => false, 'error' => $errorMsg], 400);
            }
        }
    }
}

$currentPage = 4;
$pageTitle = 'Upload Stock CSV — GTT Desk';
$showTopbar = true;

require __DIR__ . '/includes/header.php';
?>

<div class="page-header">
  <div>
    <p class="page-kicker">Step 4 of 7 &middot; Watchlist Ingestion &amp; Scoring</p>
    <h1 class="page-title">Upload Stock CSV</h1>
    <p class="page-subtitle">Upload an NSE equity watchlist CSV or load the 10-stock benchmark set to compute Risk-Reward rankings.</p>
  </div>
  <div class="page-header-meta">
    <a href="download_sample.php" class="btn btn-ghost btn-sm">Download Sample CSV</a>
  </div>
</div>

<div class="upload-layout">
  <div class="surface-card">
    <form id="csv-upload-form" method="post" action="upload_csv.php" enctype="multipart/form-data">
      <?= csrf_field() ?>
      <input type="hidden" name="action" id="csv-form-action" value="upload" />
      <div id="csv-dropzone" class="dropzone" tabindex="0" role="button" aria-label="Upload CSV file">
        <svg class="dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
        <h2 class="dropzone-title">Drop your .csv watchlist here</h2>
        <p class="dropzone-sub">Accepts the 7-column NSE CSV format and extracts Stock Name, Symbol, close, %_change, and volume.</p>
        <div class="dropzone-actions">
          <button type="button" id="btn-pick-csv" class="btn btn-secondary">Choose CSV File</button>
          <button type="button" id="btn-load-sample" class="btn btn-primary">Load Sample CSV (10 NSE Stocks)</button>
        </div>
        <input id="csv-file-input" name="csv_file" type="file" accept=".csv,text/csv" class="is-hidden" />
      </div>
    </form>

    <div id="csv-error" class="form-error<?= $errorMsg !== '' ? '' : ' is-hidden' ?>" role="alert"><?= e($errorMsg) ?></div>

    <div id="csv-progress-wrap" class="upload-progress-wrap is-hidden">
      <div class="upload-progress-head">
        <span id="csv-progress-label">Parsing watchlist rows...</span>
        <span id="csv-progress-pct" class="tabular-nums">0%</span>
      </div>
      <div class="progress-track">
        <div id="csv-progress-fill" class="progress-fill"></div>
      </div>
    </div>

    <?php if (count($stocks) > 0): ?>
      <div class="upload-existing-notice">
        <p class="form-hint">
          Previously loaded: <strong><?= e($state['uploaded_file_name'] !== '' ? $state['uploaded_file_name'] : 'Sample NSE Watchlist') ?></strong>
          (<?= count($stocks) ?> ranked stocks).
          <a href="select_stocks.php" class="btn btn-ghost btn-sm">View Ranked List &rarr;</a>
        </p>
      </div>
    <?php endif; ?>
  </div>

  <aside class="checklist-panel">
    <h3 class="checklist-title">Expected CSV Format</h3>
    <p class="form-hint">Header must match the 7-column schema below. <strong>Sr.</strong> and <strong>Add Column</strong> are automatically ignored.</p>
    <pre class="csv-schema-box">"Sr.","Stock Name","Symbol","close","%_change","volume","Add Column"
"1","Reliance Industries Ltd","RELIANCE","2945.00","2.35","8425600",""
"2","Tata Motors Ltd","TATAMOTORS","985.40","3.68","15820400",""</pre>
    <ul class="checklist-items">
      <li class="checklist-item">
        <strong>Extracted Columns (5)</strong>
        Stock Name, Symbol, close (used as LTP &#8377;), %_change, and volume.
      </li>
      <li class="checklist-item">
        <strong>Simulated GTT Bracket Ranking</strong>
        Computes Target, Stop Loss, Risk-Reward Ratio, and Estimated Profit from close price, % change momentum, and trading volume.
      </li>
    </ul>
  </aside>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
