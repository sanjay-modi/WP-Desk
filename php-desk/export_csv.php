<?php
/**
 * GTT Desk — Export Active GTT Orders CSV
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = load_session_state();
$orders = load_gtt_orders();

if (!is_user_authenticated() && empty($state['workflow_completed'])) {
    redirect_to('login.php');
}

if (count($orders) === 0) {
    set_flash_toast('No active GTT orders available to export.', 'error');
    redirect_to('index.php');
}

header('Content-Type: text/csv; charset=UTF-8');
header('Content-Disposition: attachment; filename="active_gtt_orders_summary.csv"');
header('Cache-Control: no-store, no-cache, must-revalidate');

$out = fopen('php://output', 'wb');
if ($out === false) {
    exit;
}

fputcsv($out, [
    'OrderID',
    'Rank',
    'StockName',
    'Symbol',
    'PctChange',
    'Volume',
    'Qty',
    'BuyTriggerLTPINR',
    'TargetGTTINR',
    'StopLossGTTINR',
    'AllocatedAmountINR',
    'ExpectedProfitINR',
    'Status',
], ',', '"', '\\');

foreach ($orders as $o) {
    fputcsv($out, [
        $o['orderId'] ?? '',
        $o['rank'] ?? 0,
        $o['name'] ?? '',
        $o['symbol'] ?? '',
        $o['pctChange'] ?? 0,
        $o['volume'] ?? 0,
        $o['qty'] ?? 0,
        $o['triggerPrice'] ?? 0,
        $o['targetPrice'] ?? 0,
        $o['stopLoss'] ?? 0,
        $o['allocatedAmount'] ?? 0,
        $o['expectedProfit'] ?? 0,
        $o['status'] ?? 'GTT Active',
    ], ',', '"', '\\');
}

fclose($out);
exit;
