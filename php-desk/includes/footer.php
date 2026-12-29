<?php
/**
 * GTT Desk — Shared Footer, Modal Overlay, Flash Toast Region & Script Loader
 */

declare(strict_types=1);

$flashToast = pop_flash_toast();
$footerLoggedIn = is_user_authenticated();
?>
      </main>

      <!-- Execution & Confirmation Modal Overlay -->
      <div id="modal-backdrop" class="modal-backdrop is-hidden" role="dialog" aria-modal="true" aria-labelledby="modal-title" data-locked="0">
        <div id="modal-card" class="modal-card"></div>
      </div>

      <!-- Hidden Reset Modal Template (CSRF-protected POST forms) -->
      <template id="reset-modal-template">
        <h2 id="modal-title" class="modal-title">Reset Trading Session?</h2>
        <p class="modal-body">
          Clearing your session removes the saved active GTT summary from server JSON storage so you can start a new trading workflow.
        </p>
        <div class="modal-actions">
          <button type="button" id="modal-cancel-reset" class="btn btn-ghost">Cancel</button>
          <?php if ($footerLoggedIn): ?>
            <form method="post" action="reset.php" class="inline-reset-form">
              <?= csrf_field() ?>
              <input type="hidden" name="mode" value="csv" />
              <button type="submit" class="btn btn-secondary">Upload New CSV (Step 4)</button>
            </form>
          <?php endif; ?>
          <form method="post" action="reset.php" class="inline-reset-form">
            <?= csrf_field() ?>
            <input type="hidden" name="mode" value="full" />
            <button type="submit" class="btn btn-danger">Clear Storage &amp; Restart</button>
          </form>
        </div>
      </template>

      <!-- Toast Notification Region -->
      <div
        id="toast-region"
        class="toast-region"
        aria-live="polite"
        <?php if ($flashToast !== null): ?>
          data-flash-message="<?= e($flashToast['message']) ?>"
          data-flash-type="<?= e($flashToast['type']) ?>"
        <?php endif; ?>
      ></div>
    </div>

    <script src="./assets/js/app.js"></script>
  </body>
</html>
