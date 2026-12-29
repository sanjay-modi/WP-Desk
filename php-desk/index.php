<?php
/**
 * GTT Desk — Entry Router
 * Automatically sends users to summary.php (if completed), login.php, or their active step.
 */

declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';

$state = load_session_state();
$orders = load_gtt_orders();

if (!empty($state['workflow_completed']) && count($orders) > 0) {
    redirect_to('summary.php');
}

if (!is_user_authenticated()) {
    redirect_to('login.php');
}

$targetPage = (int) ($state['current_page'] ?? 2);
if ($targetPage < 2 || $targetPage > 6) {
    $targetPage = 2;
}

if (($targetPage === 5 || $targetPage === 6) && count(load_ranked_stocks()) === 0) {
    $targetPage = 4;
}

redirect_to(GTT_STEPS[$targetPage]['file'] ?? 'data_bridge.php');
