<?php
/**
 * GTT Desk — Shared HTML Head, Top Navigation & Dynamic Progress Stepper
 *
 * Expected variables before including:
 *   $currentPage (int 1..7)
 *   $pageTitle   (string, optional)
 *   $state       (array, from load_session_state / guard_workflow_page)
 *   $showTopbar  (bool, defaults to $currentPage !== 1)
 */

declare(strict_types=1);

$currentPage = isset($currentPage) ? (int) $currentPage : 1;
$pageTitle = isset($pageTitle) && $pageTitle !== ''
    ? $pageTitle
    : 'GTT Desk — NSE Equity GTT Terminal';
$showTopbar = isset($showTopbar) ? (bool) $showTopbar : ($currentPage !== 1);
$headerUsername = isset($_SESSION['username']) && is_string($_SESSION['username']) && $_SESSION['username'] !== ''
    ? $_SESSION['username']
    : (!empty($state['username']) ? (string) $state['username'] : 'admin');
$workflowCompleted = !empty($state['workflow_completed']);
$headerHasStocks = isset($stocks) && is_array($stocks) ? count($stocks) > 0 : count(load_ranked_stocks()) > 0;
$headerSelectedCount = isset($stocks) && is_array($stocks)
    ? count(get_selected_stocks($stocks))
    : count(get_selected_stocks(load_ranked_stocks()));
?>
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="csrf-token" content="<?= e(csrf_token()) ?>" />
    <title><?= e($pageTitle) ?></title>
    <meta
      name="description"
      content="Indian stock trading terminal specializing in Good Till Triggered (GTT) equity order ranking, capital allocation, and execution."
    />
    <meta property="og:title" content="GTT Desk — NSE Equity GTT Terminal" />
    <meta
      property="og:description"
      content="Indian stock trading terminal specializing in Good Till Triggered (GTT) equity order ranking, capital allocation, and execution."
    />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="./assets/css/style.css" />
  </head>
  <body data-page="<?= e($currentPage) ?>">
    <div id="app" class="app-shell">
      <header id="topbar" class="topbar<?= $showTopbar ? '' : ' is-hidden' ?>" aria-label="Primary Navigation">
        <div class="topbar-inner">
          <div class="topbar-brand">
            <span class="brand-wordmark">GTT Desk</span>
          </div>

          <nav id="stepper-nav" class="stepper" aria-label="Workflow Progress">
            <?php
            $stepKeys = array_keys(GTT_STEPS);
            $lastIndex = count($stepKeys) - 1;
            foreach ($stepKeys as $i => $stepNum):
                $stepMeta = GTT_STEPS[$stepNum];
                $isActive = ($currentPage === $stepNum);
                $isDone = $workflowCompleted ? ($stepNum < 7) : ($stepNum < $currentPage);

                $canClick = false;
                if (!$workflowCompleted) {
                    if ($stepNum <= 4) {
                        $canClick = true;
                    } elseif ($stepNum === 5 && $headerHasStocks) {
                        $canClick = true;
                    } elseif ($stepNum === 6 && $headerSelectedCount > 0) {
                        $canClick = true;
                    }
                }

                $cls = 'step-item';
                if ($isActive) {
                    $cls .= ' is-active';
                } elseif ($isDone) {
                    $cls .= ' is-done';
                }
                if ($canClick && !$isActive) {
                    $cls .= ' is-clickable';
                }
                $badgeContent = $isDone ? '&#10003;' : e($stepNum);
            ?>
              <?php if ($canClick && !$isActive): ?>
                <a class="<?= e($cls) ?>" href="<?= e($stepMeta['file']) ?>">
                  <span class="step-num"><?= $badgeContent ?></span>
                  <span><?= e($stepMeta['label']) ?></span>
                </a>
              <?php else: ?>
                <button type="button" class="<?= e($cls) ?>"<?= $isActive ? ' aria-current="step"' : ' disabled' ?>>
                  <span class="step-num"><?= $badgeContent ?></span>
                  <span><?= e($stepMeta['label']) ?></span>
                </button>
              <?php endif; ?>
              <?php if ($i < $lastIndex): ?>
                <span class="step-sep" aria-hidden="true">/</span>
              <?php endif; ?>
            <?php endforeach; ?>
          </nav>

          <div class="topbar-actions">
            <span id="topbar-user" class="topbar-user"><?= e($headerUsername) ?></span>
            <button
              type="button"
              id="btn-topbar-reset"
              class="btn btn-ghost btn-sm"
              title="Reset session and clear saved state"
            >
              Reset Session
            </button>
          </div>
        </div>
      </header>

      <main id="main-viewport" class="main-viewport">
