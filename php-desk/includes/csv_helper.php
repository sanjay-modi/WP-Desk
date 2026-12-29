<?php
/**
 * GTT Desk — 7-Column CSV Parser & Risk-Reward Ranking Engine
 * Matches exact schema: "Sr.","Stock Name","Symbol","close","%_change","volume","Add Column"
 * Extracts ONLY Stock Name, Symbol, close (LTP), %_change, and volume.
 */

declare(strict_types=1);

function round_tick(float $price): float
{
    return round(round($price * 20) / 20, 2);
}

function clamp_float(float $val, float $min, float $max): float
{
    return min($max, max($min, $val));
}

function find_csv_column(array $headers, array $candidates): int
{
    foreach ($candidates as $candidate) {
        $idx = array_search($candidate, $headers, true);
        if ($idx !== false) {
            return (int) $idx;
        }
    }
    return -1;
}

/**
 * Parses CSV string matching the 7-column NSE schema and ranks stocks.
 *
 * @throws InvalidArgumentException when header or rows are invalid.
 */
function parse_and_rank_stocks_csv(string $csvText): array
{
    // Strip UTF-8 BOM if present
    $csvText = preg_replace('/^\xEF\xBB\xBF/', '', $csvText) ?? $csvText;
    $csvText = str_replace(["\r\n", "\r"], "\n", $csvText);

    $handle = fopen('php://temp', 'r+');
    if ($handle === false) {
        throw new RuntimeException('Unable to initialize CSV stream.');
    }
    fwrite($handle, $csvText);
    rewind($handle);

    $rawRows = [];
    while (($row = fgetcsv($handle, 0, ',', '"', '\\')) !== false) {
        if (count($row) === 1 && trim((string) $row[0]) === '') {
            continue;
        }
        $rawRows[] = $row;
    }
    fclose($handle);

    if (count($rawRows) < 2) {
        throw new InvalidArgumentException('CSV must include a header row and at least one stock row.');
    }

    $headers = array_map(static function ($h): string {
        $cleaned = strtolower(trim((string) $h));
        $cleaned = trim($cleaned, "\"'");
        return preg_replace('/\s+/', '', $cleaned) ?? $cleaned;
    }, $rawRows[0]);

    // Explicitly ignore "Sr." and "Add Column" — extract only the 5 required columns
    $nameIdx = find_csv_column($headers, ['stockname', 'stock_name', 'companyname', 'company']);
    $symIdx = find_csv_column($headers, ['symbol', 'nsesymbol', 'ticker']);
    $closeIdx = find_csv_column($headers, ['close', 'ltp', 'closeprice']);
    $pctIdx = find_csv_column($headers, ['%_change', '%change', 'pctchange', 'percentchange', 'pchange', 'change%']);
    $volIdx = find_csv_column($headers, ['volume', 'vol', 'tradedvolume']);

    if ($nameIdx === -1 || $symIdx === -1 || $closeIdx === -1 || $pctIdx === -1 || $volIdx === -1) {
        throw new InvalidArgumentException(
            'CSV header mismatch. Expected columns: "Sr.","Stock Name","Symbol","close","%_change","volume","Add Column" (requires Stock Name, Symbol, close, %_change, volume).'
        );
    }

    $maxRequiredIdx = max($nameIdx, $symIdx, $closeIdx, $pctIdx, $volIdx);
    $parsedRows = [];

    for ($r = 1, $total = count($rawRows); $r < $total; $r++) {
        $cols = $rawRows[$r];
        if (count($cols) <= $maxRequiredIdx) {
            continue;
        }

        $stockName = trim((string) $cols[$nameIdx]);
        $symbol = strtoupper((string) (preg_replace('/[^A-Z0-9&-]/i', '', trim((string) $cols[$symIdx])) ?? ''));

        $closeRaw = preg_replace('/[₹,\s]/u', '', trim((string) $cols[$closeIdx])) ?? '';
        $pctRaw = preg_replace('/[%,\s+]/', '', trim((string) $cols[$pctIdx])) ?? '';
        $volRaw = preg_replace('/[,\s]/', '', trim((string) $cols[$volIdx])) ?? '';

        if ($symbol === '' || $stockName === '' || !is_numeric($closeRaw)) {
            continue;
        }

        $closePrice = (float) $closeRaw;
        if (!is_finite($closePrice) || $closePrice <= 0) {
            continue;
        }

        $pctChange = is_numeric($pctRaw) ? (float) $pctRaw : 0.0;
        if (!is_finite($pctChange)) {
            $pctChange = 0.0;
        }

        $volume = is_numeric($volRaw) ? (float) $volRaw : 0.0;
        if (!is_finite($volume) || $volume < 0) {
            $volume = 0.0;
        }

        // Simulated Target, Stop Loss, Risk-Reward Ratio & Estimated Profit
        // deterministic formula matching assets/js/app.js and original prototype
        $riskPct = clamp_float(2.2 + abs($pctChange) * 0.35, 2.2, 4.5);
        $volumeScore = $volume > 0 ? clamp_float(log10(max(1000.0, $volume)) / 7.5, 0.2, 1.0) : 0.35;
        $momentumBoost = clamp_float($pctChange * 0.28, -0.25, 1.35);
        $rrTargetMultiplier = clamp_float(1.65 + $momentumBoost + $volumeScore * 0.85, 1.5, 3.6);

        $stopLoss = round_tick($closePrice * (1 - $riskPct / 100));
        $riskPerShare = max(0.05, round($closePrice - $stopLoss, 2));
        $targetPrice = round_tick($closePrice + $riskPerShare * $rrTargetMultiplier);
        $rewardPerShare = max(0.05, round($targetPrice - $closePrice, 2));
        $rrRatio = round($rewardPerShare / $riskPerShare, 2);
        $upsidePct = round(($rewardPerShare / $closePrice) * 100, 2);

        $compositeScore = round($rrRatio * 40 + $pctChange * 8 + $volumeScore * 20, 2);

        $parsedRows[] = [
            'symbol' => $symbol,
            'name' => $stockName,
            'ltp' => round($closePrice, 2),
            'triggerPrice' => round($closePrice, 2),
            'pctChange' => round($pctChange, 2),
            'volume' => (int) round($volume),
            'targetPrice' => $targetPrice,
            'stopLoss' => $stopLoss,
            'estimatedProfit' => $rewardPerShare,
            'riskPerShare' => $riskPerShare,
            'upsidePct' => $upsidePct,
            'riskRewardRatio' => $rrRatio,
            'score' => $compositeScore,
            'rank' => 0,
            'selected' => false,
        ];
    }

    if (count($parsedRows) === 0) {
        throw new InvalidArgumentException('No valid stock rows found. Ensure Symbol, Stock Name, and numeric close price are populated.');
    }

    usort($parsedRows, static function (array $a, array $b): int {
        if ($b['score'] !== $a['score']) {
            return $b['score'] <=> $a['score'];
        }
        if ($b['riskRewardRatio'] !== $a['riskRewardRatio']) {
            return $b['riskRewardRatio'] <=> $a['riskRewardRatio'];
        }
        return $b['volume'] <=> $a['volume'];
    });

    foreach ($parsedRows as $idx => &$row) {
        $row['rank'] = $idx + 1;
        $row['selected'] = ($idx < 6);
    }
    unset($row);

    return $parsedRows;
}
