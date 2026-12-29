<?php
/**
 * GTT Desk — Safe Flat-File JSON Store with File Locking (flock)
 * Replaces MySQL for effortless XAMPP / WAMP deployment.
 */

declare(strict_types=1);

require_once __DIR__ . '/config.php';

function ensure_data_dir(): void
{
    if (!is_dir(GTT_DATA_DIR)) {
        @mkdir(GTT_DATA_DIR, 0750, true);
    }
}

function read_json_file(string $filePath, array $default = []): array
{
    ensure_data_dir();
    if (!is_file($filePath)) {
        return $default;
    }

    $fp = @fopen($filePath, 'rb');
    if ($fp === false) {
        return $default;
    }

    $content = '';
    if (flock($fp, LOCK_SH)) {
        $size = filesize($filePath);
        if ($size !== false && $size > 0) {
            $raw = fread($fp, $size);
            if ($raw !== false) {
                $content = $raw;
            }
        }
        flock($fp, LOCK_UN);
    }
    fclose($fp);

    if (trim($content) === '') {
        return $default;
    }

    $decoded = json_decode($content, true);
    return is_array($decoded) ? $decoded : $default;
}

function write_json_file(string $filePath, array $data): bool
{
    ensure_data_dir();
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }

    $fp = @fopen($filePath, 'c+');
    if ($fp === false) {
        return false;
    }

    $ok = false;
    if (flock($fp, LOCK_EX)) {
        ftruncate($fp, 0);
        rewind($fp);
        $written = fwrite($fp, $json . "\n");
        fflush($fp);
        flock($fp, LOCK_UN);
        $ok = ($written !== false);
    }
    fclose($fp);
    return $ok;
}

/* --------------------------------------------------------------------------
   Default Schemas & Convenience Accessors
   -------------------------------------------------------------------------- */

function default_session_state(): array
{
    return [
        'is_logged_in' => false,
        'username' => '',
        'current_page' => 1,
        'uploaded_file_name' => '',
        'filter_query' => '',
        'min_rr_filter' => 'all',
        'capital' => 100000,
        'allocation_mode' => 'equal',
        'custom_allocations' => [],
        'workflow_completed' => false,
        'completed_at' => '',
    ];
}

function default_connections(): array
{
    return [
        'data_provider' => 'upstox',
        'upstox' => [
            'connected' => false,
            'skipped' => false,
            'api_key' => '',
            'api_secret' => '',
            'redirect_url' => 'https://127.0.0.1:3000/upstox/callback',
            'access_token' => '',
            'connected_at' => '',
        ],
        'execution_broker' => 'dhan',
        'dhan' => [
            'connected' => false,
            'skipped' => false,
            'client_id' => '',
            'access_token' => '',
            'connected_at' => '',
        ],
    ];
}

function load_session_state(): array
{
    $defaults = default_session_state();
    $raw = read_json_file(GTT_STATE_FILE, $defaults);
    $merged = array_merge($defaults, $raw);

    $merged['is_logged_in'] = (bool) $merged['is_logged_in'];
    $merged['username'] = (string) $merged['username'];
    $merged['current_page'] = (int) $merged['current_page'];
    $merged['uploaded_file_name'] = (string) $merged['uploaded_file_name'];
    $merged['filter_query'] = (string) $merged['filter_query'];
    $merged['min_rr_filter'] = in_array($merged['min_rr_filter'], ['all', '2.0', '2.5'], true) ? $merged['min_rr_filter'] : 'all';
    $merged['capital'] = max(0.0, (float) $merged['capital']);
    if ($merged['capital'] <= 0) {
        $merged['capital'] = 100000.0;
    }
    $merged['allocation_mode'] = $merged['allocation_mode'] === 'custom' ? 'custom' : 'equal';
    $merged['custom_allocations'] = is_array($merged['custom_allocations']) ? $merged['custom_allocations'] : [];
    $merged['workflow_completed'] = (bool) $merged['workflow_completed'];
    $merged['completed_at'] = (string) $merged['completed_at'];

    return $merged;
}

function save_session_state(array $state): bool
{
    return write_json_file(GTT_STATE_FILE, $state);
}

function load_connections(): array
{
    $defaults = default_connections();
    $raw = read_json_file(GTT_CONNECTIONS_FILE, $defaults);
    return [
        'data_provider' => ($raw['data_provider'] ?? 'upstox') === 'other' ? 'other' : 'upstox',
        'upstox' => array_merge($defaults['upstox'], is_array($raw['upstox'] ?? null) ? $raw['upstox'] : []),
        'execution_broker' => ($raw['execution_broker'] ?? 'dhan') === 'other' ? 'other' : 'dhan',
        'dhan' => array_merge($defaults['dhan'], is_array($raw['dhan'] ?? null) ? $raw['dhan'] : []),
    ];
}

function save_connections(array $connections): bool
{
    return write_json_file(GTT_CONNECTIONS_FILE, $connections);
}

function load_ranked_stocks(): array
{
    $rows = read_json_file(GTT_STOCKS_FILE, []);
    if (!is_array($rows)) {
        return [];
    }
    $clean = [];
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $clean[] = array_merge([
            'symbol' => '',
            'name' => '',
            'ltp' => 0.0,
            'triggerPrice' => 0.0,
            'pctChange' => 0.0,
            'volume' => 0,
            'targetPrice' => 0.0,
            'stopLoss' => 0.0,
            'estimatedProfit' => 0.0,
            'riskPerShare' => 0.0,
            'upsidePct' => 0.0,
            'riskRewardRatio' => 0.0,
            'score' => 0.0,
            'rank' => 0,
            'selected' => false,
        ], $row);
    }
    return $clean;
}

function save_ranked_stocks(array $stocks): bool
{
    return write_json_file(GTT_STOCKS_FILE, array_values($stocks));
}

function load_gtt_orders(): array
{
    $rows = read_json_file(GTT_ORDERS_FILE, []);
    return is_array($rows) ? array_values($rows) : [];
}

function save_gtt_orders(array $orders): bool
{
    return write_json_file(GTT_ORDERS_FILE, array_values($orders));
}

function get_selected_stocks(array $stocks): array
{
    return array_values(array_filter($stocks, static fn(array $s): bool => !empty($s['selected'])));
}

function compute_allocation_snapshot(array $selectedStocks, float $totalCapital, string $mode, array $customAllocations): array
{
    $totalCapital = max(0.0, $totalCapital);
    $count = count($selectedStocks);
    $equalShare = $count > 0 ? floor($totalCapital / $count) : 0.0;

    $rows = [];
    $totalAssigned = 0.0;
    $totalDeployed = 0.0;
    $totalExpectedProfit = 0.0;
    $totalRisk = 0.0;
    $totalQty = 0;

    foreach ($selectedStocks as $st) {
        $sym = (string) ($st['symbol'] ?? '');
        $ltp = (float) ($st['ltp'] ?? 0.0);
        $estProfit = (float) ($st['estimatedProfit'] ?? 0.0);
        $riskPerShare = (float) ($st['riskPerShare'] ?? 0.0);

        if ($mode === 'custom' && array_key_exists($sym, $customAllocations)) {
            $assigned = max(0.0, (float) $customAllocations[$sym]);
        } else {
            $assigned = $equalShare;
        }

        $qty = $ltp > 0 ? (int) floor($assigned / $ltp) : 0;
        $deployed = round($qty * $ltp, 2);
        $expProfit = round($qty * $estProfit, 2);
        $riskAmt = round($qty * $riskPerShare, 2);

        $totalAssigned += $assigned;
        $totalDeployed += $deployed;
        $totalExpectedProfit += $expProfit;
        $totalRisk += $riskAmt;
        $totalQty += $qty;

        $rows[] = [
            'stock' => $st,
            'assignedAmount' => $assigned,
            'qty' => $qty,
            'deployedAmount' => $deployed,
            'expectedProfit' => $expProfit,
            'riskAmount' => $riskAmt,
        ];
    }

    $remainingCash = round($totalCapital - $totalDeployed, 2);
    $overBudget = ($mode === 'custom' && $totalAssigned > $totalCapital);

    return [
        'totalCapital' => $totalCapital,
        'totalAssigned' => $totalAssigned,
        'totalDeployed' => round($totalDeployed, 2),
        'remainingCash' => $remainingCash,
        'totalExpectedProfit' => round($totalExpectedProfit, 2),
        'totalRisk' => round($totalRisk, 2),
        'totalQty' => $totalQty,
        'overBudget' => $overBudget,
        'rows' => $rows,
    ];
}

function reset_full_store(): void
{
    save_session_state(default_session_state());
    save_connections(default_connections());
    save_ranked_stocks([]);
    save_gtt_orders([]);
}

function reset_to_csv_store(array $currentState): void
{
    $currentState['workflow_completed'] = false;
    $currentState['completed_at'] = '';
    $currentState['uploaded_file_name'] = '';
    $currentState['custom_allocations'] = [];
    $currentState['filter_query'] = '';
    $currentState['min_rr_filter'] = 'all';
    $currentState['current_page'] = 4;

    save_session_state($currentState);
    save_ranked_stocks([]);
    save_gtt_orders([]);
}
