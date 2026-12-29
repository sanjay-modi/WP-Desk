<?php
/**
 * GTT Desk — Auth Guard & Workflow Completion Lock
 * Enforces: once GTT orders are placed, every page redirects straight to summary.php.
 */

declare(strict_types=1);

require_once __DIR__ . '/json_store.php';

function is_workflow_locked(): bool
{
    $state = load_session_state();
    $orders = load_gtt_orders();
    return !empty($state['workflow_completed']) && count($orders) > 0;
}

function is_user_authenticated(): bool
{
    if (!empty($_SESSION['is_logged_in'])) {
        return true;
    }
    $state = load_session_state();
    if (!empty($state['is_logged_in']) && !empty($state['username'])) {
        $_SESSION['is_logged_in'] = true;
        $_SESSION['username'] = $state['username'];
        return true;
    }
    return false;
}

function guard_workflow_page(int $pageNumber): array
{
    $state = load_session_state();
    $orders = load_gtt_orders();
    $locked = !empty($state['workflow_completed']) && count($orders) > 0;

    // Crucial Rule: once completed, ALWAYS land on Page 7 (summary.php)
    if ($locked) {
        if ($pageNumber !== 7) {
            redirect_to('summary.php');
        }
        if (empty($_SESSION['is_logged_in'])) {
            $_SESSION['is_logged_in'] = true;
            $_SESSION['username'] = $state['username'] !== '' ? $state['username'] : 'admin';
        }
        return $state;
    }

    if ($pageNumber === 1) {
        if (is_user_authenticated()) {
            $target = $state['current_page'];
            if ($target < 2 || $target > 6) {
                $target = 2;
            }
            redirect_to(GTT_STEPS[$target]['file'] ?? 'data_bridge.php');
        }
        return $state;
    }

    if (!is_user_authenticated()) {
        redirect_to('login.php');
    }

    if ($pageNumber === 7 && !$locked) {
        $target = (count(load_ranked_stocks()) > 0) ? 'select_stocks.php' : 'upload_csv.php';
        redirect_to($target);
    }

    $stocks = load_ranked_stocks();
    if ($pageNumber === 5 && count($stocks) === 0) {
        redirect_to('upload_csv.php');
    }

    if ($pageNumber === 6) {
        if (count($stocks) === 0) {
            redirect_to('upload_csv.php');
        }
        if (count(get_selected_stocks($stocks)) === 0) {
            set_flash_toast('Please select at least one stock before allocating capital.', 'error');
            redirect_to('select_stocks.php');
        }
    }

    // Track latest active step in session_state.json
    if ($pageNumber >= 2 && $pageNumber <= 6 && $state['current_page'] !== $pageNumber) {
        $state['current_page'] = $pageNumber;
        save_session_state($state);
    }

    return $state;
}
