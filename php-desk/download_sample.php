<?php
/**
 * GTT Desk — Download Sample 7-Column NSE Watchlist CSV
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

if (!is_user_authenticated()) {
    redirect_to('login.php');
}

if (!is_file(GTT_SAMPLE_CSV_PATH)) {
    http_response_code(404);
    echo 'Sample CSV file not found.';
    exit;
}

header('Content-Type: text/csv; charset=UTF-8');
header('Content-Disposition: attachment; filename="nse_gtt_sample_watchlist.csv"');
header('Content-Length: ' . (string) filesize(GTT_SAMPLE_CSV_PATH));
header('Cache-Control: no-store, no-cache, must-revalidate');
readfile(GTT_SAMPLE_CSV_PATH);
exit;
