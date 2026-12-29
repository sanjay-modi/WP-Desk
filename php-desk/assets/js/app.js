/* ==========================================================================
   GTT Desk (PHP + JSON Edition) — Client-Side Interactivity (Vanilla JS)
   Matches original SPA UX, animations, formatting, and validation cleanly.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     Shared Utilities: CSRF, Formatting, Toast, Modal
     ------------------------------------------------------------------------ */

  function getCsrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  function postFormAjax(url, formData) {
    return fetch(url, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
      },
      body: formData,
      credentials: 'same-origin'
    }).then(function (resp) {
      return resp
        .json()
        .catch(function () {
          return { ok: false, error: 'Unexpected server response.' };
        })
        .then(function (data) {
          if (!resp.ok && data && data.ok !== false) {
            data.ok = false;
          }
          return data;
        });
    });
  }

  function formatINR(value, decimals) {
    var num = Number(value) || 0;
    var digits = typeof decimals === 'number' ? decimals : 2;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(num);
  }

  function formatIndianNumber(value) {
    var num = Number(value) || 0;
    return new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: 0
    }).format(num);
  }

  function formatLakhsCrores(value) {
    var num = Number(value) || 0;
    var abs = Math.abs(num);
    if (abs >= 10000000) {
      return '₹' + (num / 10000000).toFixed(2) + ' Cr';
    }
    if (abs >= 100000) {
      return '₹' + (num / 100000).toFixed(2) + ' L';
    }
    return formatINR(num, 0);
  }

  function showToast(message, type) {
    var region = document.getElementById('toast-region');
    if (!region || !message) return;
    var toast = document.createElement('div');
    toast.className = 'toast ' + (type === 'error' ? 'toast-error' : 'toast-success');
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(function () {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 3200);
  }

  function openModal(htmlContent, preventBackdropClose) {
    var backdrop = document.getElementById('modal-backdrop');
    var card = document.getElementById('modal-card');
    if (!backdrop || !card) return;
    card.innerHTML = htmlContent;
    backdrop.classList.remove('is-hidden');
    backdrop.dataset.locked = preventBackdropClose ? '1' : '0';
  }

  function openResetModal() {
    var template = document.getElementById('reset-modal-template');
    var backdrop = document.getElementById('modal-backdrop');
    var card = document.getElementById('modal-card');
    if (!template || !backdrop || !card) return;
    card.innerHTML = '';
    card.appendChild(template.content.cloneNode(true));
    backdrop.classList.remove('is-hidden');
    backdrop.dataset.locked = '0';

    var cancelBtn = document.getElementById('modal-cancel-reset');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', closeModal);
    }
  }

  function closeModal() {
    var backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('is-hidden');
    backdrop.dataset.locked = '0';
  }

  function initSharedChrome() {
    // Auto-show flash toast set by PHP redirects
    var toastRegion = document.getElementById('toast-region');
    if (toastRegion) {
      var flashMsg = toastRegion.getAttribute('data-flash-message');
      var flashType = toastRegion.getAttribute('data-flash-type') || 'success';
      if (flashMsg) {
        showToast(flashMsg, flashType);
        toastRegion.removeAttribute('data-flash-message');
      }
    }

    // Scroll active stepper item into horizontal view on tablet/mobile
    var stepper = document.getElementById('stepper-nav');
    if (stepper) {
      var activeStep = stepper.querySelector('.step-item.is-active');
      if (activeStep && typeof activeStep.scrollIntoView === 'function') {
        activeStep.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }

    // Topbar & summary reset triggers
    var topbarReset = document.getElementById('btn-topbar-reset');
    if (topbarReset) {
      topbarReset.addEventListener('click', openResetModal);
    }
    var summaryReset = document.getElementById('btn-reset-session');
    if (summaryReset) {
      summaryReset.addEventListener('click', openResetModal);
    }

    // Modal backdrop & Escape key handling
    var backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop && backdrop.dataset.locked !== '1') {
          closeModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && backdrop && !backdrop.classList.contains('is-hidden')) {
        if (backdrop.dataset.locked !== '1') {
          closeModal();
        }
      }
    });

    // Block navigation on proceed links until broker/provider is connected
    document.addEventListener('click', function (e) {
      var link = e.target && e.target.closest ? e.target.closest('a[data-requires-connected="1"]') : null;
      if (link) {
        e.preventDefault();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Page 1: Login (Show/Hide Password + Auto-fill Demo)
     ------------------------------------------------------------------------ */

  function initLoginPage() {
    var pwdInput = document.getElementById('login-password');
    var userInput = document.getElementById('login-username');
    var toggleBtn = document.getElementById('toggle-login-pwd');
    var fillBtn = document.getElementById('btn-fill-login');
    var errBox = document.getElementById('login-error');

    if (toggleBtn && pwdInput) {
      toggleBtn.addEventListener('click', function () {
        var isPwd = pwdInput.type === 'password';
        pwdInput.type = isPwd ? 'text' : 'password';
        toggleBtn.textContent = isPwd ? 'Hide' : 'Show';
      });
    }

    if (fillBtn && userInput && pwdInput) {
      fillBtn.addEventListener('click', function () {
        userInput.value = 'admin';
        pwdInput.value = 'admin';
        if (errBox) errBox.classList.add('is-hidden');
        userInput.focus();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Pages 2 & 3: Data Bridge Connect & Execution Connect
     ------------------------------------------------------------------------ */

  function initConnectionDropdown(selectId, primaryValue, primaryPanelId, otherPanelId, switchBtnId, actionName) {
    var selectEl = document.getElementById(selectId);
    if (!selectEl) return;

    var endpoint = selectEl.getAttribute('data-endpoint') || '';
    var paramName = selectEl.getAttribute('data-param') || 'provider';
    var primaryPanel = document.getElementById(primaryPanelId);
    var otherPanel = document.getElementById(otherPanelId);
    var switchBtn = document.getElementById(switchBtnId);

    function applyChoice(choice) {
      var isPrimary = choice === primaryValue;
      selectEl.value = isPrimary ? primaryValue : 'other';
      if (primaryPanel) primaryPanel.classList.toggle('is-hidden', !isPrimary);
      if (otherPanel) otherPanel.classList.toggle('is-hidden', isPrimary);

      if (endpoint) {
        var fd = new FormData();
        fd.append('csrf_token', getCsrfToken());
        fd.append('action', actionName);
        fd.append(paramName, selectEl.value);
        postFormAjax(endpoint, fd).catch(function () {
          // Non-fatal; UI already switched
        });
      }
    }

    selectEl.addEventListener('change', function () {
      applyChoice(this.value);
    });

    if (switchBtn) {
      switchBtn.addEventListener('click', function () {
        applyChoice(primaryValue);
      });
    }
  }

  function hasStoredSecretPlaceholder(inputEl) {
    return inputEl && (inputEl.getAttribute('placeholder') || '').indexOf('Stored on server') === 0;
  }

  function markConnectionSuccess(badgeId, subId, subText, connectBtnId, reconnectLabel, toastMsg) {
    var badge = document.getElementById(badgeId);
    if (badge) {
      badge.className = 'status-badge status-badge-connected';
      badge.innerHTML = '&#10003; Connected';
    }
    var sub = document.getElementById(subId);
    if (sub) {
      sub.textContent = subText;
    }
    var connectBtn = document.getElementById(connectBtnId);
    if (connectBtn) {
      connectBtn.disabled = false;
      connectBtn.className = 'btn btn-secondary';
      connectBtn.textContent = reconnectLabel;
    }

    // Remove skip buttons once connected
    var skipBtns = document.querySelectorAll('.btn-skip-action');
    for (var i = 0; i < skipBtns.length; i++) {
      skipBtns[i].parentNode.removeChild(skipBtns[i]);
    }
    var skipForms = document.querySelectorAll('.inline-action-form');
    for (var j = 0; j < skipForms.length; j++) {
      skipForms[j].parentNode.removeChild(skipForms[j]);
    }

    // Enable proceed links
    var proceedLinks = document.querySelectorAll('a[data-requires-connected]');
    for (var k = 0; k < proceedLinks.length; k++) {
      proceedLinks[k].setAttribute('data-requires-connected', '0');
      proceedLinks[k].classList.remove('btn-secondary', 'is-disabled-link');
      proceedLinks[k].classList.add('btn-success');
    }

    showToast(toastMsg, 'success');
  }

  function initDataBridgePage() {
    initConnectionDropdown(
      'data-provider-select',
      'upstox',
      'provider-panel-upstox',
      'provider-panel-other',
      'btn-switch-upstox',
      'select_provider'
    );

    var form = document.getElementById('upstox-form');
    if (!form) return;

    var keyEl = document.getElementById('upstox-key');
    var secretEl = document.getElementById('upstox-secret');
    var redirectEl = document.getElementById('upstox-redirect');
    var tokenEl = document.getElementById('upstox-token');
    var errEl = document.getElementById('upstox-error');
    var connectBtn = document.getElementById('btn-connect-upstox');
    var fillBtn = document.getElementById('btn-fill-upstox');
    var isConnecting = false;

    if (fillBtn) {
      fillBtn.addEventListener('click', function () {
        if (keyEl) keyEl.value = 'upsx_live_94f2c81a-40e7-4c19';
        if (secretEl) secretEl.value = 'sec_upstox_8821b0f9e71a42c';
        if (redirectEl) redirectEl.value = 'https://127.0.0.1:3000/upstox/callback';
        if (tokenEl) tokenEl.value = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.upstox_demo_session';
        if (errEl) errEl.classList.add('is-hidden');
      });
    }

    form.addEventListener('submit', function (e) {
      // Allow Skip button to submit normally without spinner
      if (e.submitter && e.submitter.getAttribute('value') === 'skip') {
        return;
      }

      e.preventDefault();
      if (isConnecting) return;

      var apiKey = keyEl ? keyEl.value.trim() : '';
      var apiSecret = secretEl ? secretEl.value.trim() : '';
      var redirectUrl = redirectEl ? redirectEl.value.trim() : '';
      var accessToken = tokenEl ? tokenEl.value.trim() : '';

      var secretOk = apiSecret !== '' || hasStoredSecretPlaceholder(secretEl);
      var tokenOk = accessToken !== '' || hasStoredSecretPlaceholder(tokenEl);

      if (!apiKey || !secretOk || !redirectUrl || !tokenOk) {
        if (errEl) {
          errEl.textContent = 'Please complete all four Upstox API fields, or click "Fill Sandbox Keys".';
          errEl.classList.remove('is-hidden');
        }
        return;
      }

      if (errEl) errEl.classList.add('is-hidden');
      isConnecting = true;
      var origLabel = connectBtn ? connectBtn.textContent : 'Connect Upstox';
      if (connectBtn) {
        connectBtn.disabled = true;
        connectBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Connecting Upstox...';
      }

      var fd = new FormData(form);
      fd.set('action', 'connect');

      var minWait = new Promise(function (resolve) {
        window.setTimeout(resolve, 850);
      });

      Promise.all([postFormAjax('data_bridge.php', fd), minWait])
        .then(function (results) {
          isConnecting = false;
          var data = results[0] || {};
          if (!data.ok) {
            if (connectBtn) {
              connectBtn.disabled = false;
              connectBtn.textContent = origLabel;
            }
            if (errEl) {
              errEl.textContent = data.error || 'Could not connect Upstox.';
              errEl.classList.remove('is-hidden');
            }
            return;
          }

          if (secretEl) {
            secretEl.value = '';
            secretEl.setAttribute('placeholder', 'Stored on server (leave blank to keep)');
          }
          if (tokenEl) {
            tokenEl.value = '';
            tokenEl.setAttribute('placeholder', 'Stored on server (leave blank to keep)');
          }

          markConnectionSuccess(
            'provider-status-badge',
            'upstox-sub-status',
            'Upstox feed authenticated at ' + (data.connected_at || ''),
            'btn-connect-upstox',
            'Reconnect Upstox',
            data.message || 'Data Bridge (Upstox) connected.'
          );
        })
        .catch(function () {
          isConnecting = false;
          if (connectBtn) {
            connectBtn.disabled = false;
            connectBtn.textContent = origLabel;
          }
          if (errEl) {
            errEl.textContent = 'Network error while connecting Upstox. Please try again.';
            errEl.classList.remove('is-hidden');
          }
        });
    });
  }

  function initExecutionConnectPage() {
    initConnectionDropdown(
      'execution-broker-select',
      'dhan',
      'broker-panel-dhan',
      'broker-panel-other',
      'btn-switch-dhan',
      'select_broker'
    );

    var form = document.getElementById('dhan-form');
    if (!form) return;

    var clientEl = document.getElementById('dhan-client-id');
    var tokenEl = document.getElementById('dhan-token');
    var errEl = document.getElementById('dhan-error');
    var connectBtn = document.getElementById('btn-connect-dhan');
    var fillBtn = document.getElementById('btn-fill-dhan');
    var isConnecting = false;

    if (fillBtn) {
      fillBtn.addEventListener('click', function () {
        if (clientEl) clientEl.value = '1100482910';
        if (tokenEl) tokenEl.value = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiJ9.dhan_hq_demo_token';
        if (errEl) errEl.classList.add('is-hidden');
      });
    }

    form.addEventListener('submit', function (e) {
      if (e.submitter && e.submitter.getAttribute('value') === 'skip') {
        return;
      }

      e.preventDefault();
      if (isConnecting) return;

      var clientId = clientEl ? clientEl.value.trim() : '';
      var accessToken = tokenEl ? tokenEl.value.trim() : '';
      var tokenOk = accessToken !== '' || hasStoredSecretPlaceholder(tokenEl);

      if (!clientId || !tokenOk) {
        if (errEl) {
          errEl.textContent = 'Please enter both Client ID and Access Token, or click "Fill Sandbox Keys".';
          errEl.classList.remove('is-hidden');
        }
        return;
      }

      if (errEl) errEl.classList.add('is-hidden');
      isConnecting = true;
      var origLabel = connectBtn ? connectBtn.textContent : 'Connect Dhan';
      if (connectBtn) {
        connectBtn.disabled = true;
        connectBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Connecting Dhan...';
      }

      var fd = new FormData(form);
      fd.set('action', 'connect');

      var minWait = new Promise(function (resolve) {
        window.setTimeout(resolve, 850);
      });

      Promise.all([postFormAjax('execution_connect.php', fd), minWait])
        .then(function (results) {
          isConnecting = false;
          var data = results[0] || {};
          if (!data.ok) {
            if (connectBtn) {
              connectBtn.disabled = false;
              connectBtn.textContent = origLabel;
            }
            if (errEl) {
              errEl.textContent = data.error || 'Could not connect Dhan.';
              errEl.classList.remove('is-hidden');
            }
            return;
          }

          if (tokenEl) {
            tokenEl.value = '';
            tokenEl.setAttribute('placeholder', 'Stored on server (leave blank to keep)');
          }

          markConnectionSuccess(
            'broker-status-badge',
            'dhan-sub-status',
            'Dhan HQ linked at ' + (data.connected_at || ''),
            'btn-connect-dhan',
            'Reconnect Dhan',
            data.message || 'Execution Connect (Dhan) linked.'
          );
        })
        .catch(function () {
          isConnecting = false;
          if (connectBtn) {
            connectBtn.disabled = false;
            connectBtn.textContent = origLabel;
          }
          if (errEl) {
            errEl.textContent = 'Network error while connecting Dhan. Please try again.';
            errEl.classList.remove('is-hidden');
          }
        });
    });
  }

  /* ------------------------------------------------------------------------
     Page 4: Upload Stock CSV (Drag & Drop + Animated Ranking Bar)
     ------------------------------------------------------------------------ */

  function initUploadCsvPage() {
    var dropzone = document.getElementById('csv-dropzone');
    var fileInput = document.getElementById('csv-file-input');
    var pickBtn = document.getElementById('btn-pick-csv');
    var sampleBtn = document.getElementById('btn-load-sample');
    var errBox = document.getElementById('csv-error');
    var progressWrap = document.getElementById('csv-progress-wrap');
    var progressLabel = document.getElementById('csv-progress-label');
    var progressPct = document.getElementById('csv-progress-pct');
    var progressFill = document.getElementById('csv-progress-fill');

    if (!dropzone || !fileInput || !pickBtn || !sampleBtn) return;

    var isProcessing = false;

    function showError(msg) {
      if (!errBox) return;
      errBox.textContent = msg;
      errBox.classList.remove('is-hidden');
    }

    function resetControls() {
      isProcessing = false;
      pickBtn.disabled = false;
      sampleBtn.disabled = false;
      if (progressWrap) progressWrap.classList.add('is-hidden');
      if (progressFill) progressFill.style.setProperty('--progress', '0%');
      if (progressPct) progressPct.textContent = '0%';
      fileInput.value = '';
    }

    function uploadAndAnimate(formData, fileName) {
      if (isProcessing) return;
      if (errBox) errBox.classList.add('is-hidden');

      isProcessing = true;
      pickBtn.disabled = true;
      sampleBtn.disabled = true;
      if (progressWrap) progressWrap.classList.remove('is-hidden');

      var progress = 0;
      var stockCountText = '';
      var serverResult = null;
      var serverDone = false;
      var serverFailed = false;

      var timer = window.setInterval(function () {
        if (serverFailed) {
          window.clearInterval(timer);
          return;
        }

        // Wait near 88% if server hasn't answered yet
        var cap = serverDone ? 100 : 88;
        progress = Math.min(progress + 8, cap);

        if (progressPct) progressPct.textContent = progress + '%';
        if (progressFill) progressFill.style.setProperty('--progress', progress + '%');

        var labelText = 'Extracting Stock Name, Symbol, close, %_change & volume from ' + fileName + '...';
        if (progress >= 100) {
          labelText = 'Ranking complete. Opening stock selection...';
        } else if (progress >= 78) {
          labelText = 'Scoring momentum & liquidity and assigning Rank #1' + (stockCountText ? '–#' + stockCountText : '') + '...';
        } else if (progress >= 48) {
          labelText = 'Computing simulated Target & Stop Loss brackets from close (LTP)...';
        }
        if (progressLabel) progressLabel.textContent = labelText;

        if (progress >= 100 && serverDone && serverResult && serverResult.ok) {
          window.clearInterval(timer);
          window.setTimeout(function () {
            window.location.href = serverResult.redirect || 'select_stocks.php';
          }, 260);
        }
      }, 75);

      postFormAjax('upload_csv.php', formData)
        .then(function (data) {
          if (!data || !data.ok) {
            serverFailed = true;
            window.clearInterval(timer);
            resetControls();
            showError((data && data.error) || 'Unable to parse CSV file.');
            return;
          }
          serverResult = data;
          stockCountText = data.count ? String(data.count) : '';
          serverDone = true;
        })
        .catch(function () {
          serverFailed = true;
          window.clearInterval(timer);
          resetControls();
          showError('Upload failed due to a network error. Please try again.');
        });
    }

    function handleSelectedFile(file) {
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.csv') && (file.type || '').indexOf('csv') === -1) {
        showError('Unsupported file type. Please select a valid .csv file.');
        return;
      }
      var fd = new FormData();
      fd.append('csrf_token', getCsrfToken());
      fd.append('action', 'upload');
      fd.append('csv_file', file);
      uploadAndAnimate(fd, file.name);
    }

    pickBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!isProcessing) fileInput.click();
    });

    dropzone.addEventListener('click', function () {
      if (!isProcessing) fileInput.click();
    });

    dropzone.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && !isProcessing) {
        e.preventDefault();
        fileInput.click();
      }
    });

    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });

    dropzone.addEventListener('dragleave', function () {
      dropzone.classList.remove('is-dragover');
    });

    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      if (isProcessing) return;
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) {
        handleSelectedFile(files[0]);
      }
    });

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleSelectedFile(fileInput.files[0]);
      }
    });

    sampleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isProcessing) return;
      var fd = new FormData();
      fd.append('csrf_token', getCsrfToken());
      fd.append('action', 'sample');
      uploadAndAnimate(fd, 'nse_sample_10_stocks.csv');
    });
  }

  /* ------------------------------------------------------------------------
     Page 5: Ranked Stock Selection (Live Filter + Server Sync)
     ------------------------------------------------------------------------ */

  function initSelectStocksPage() {
    var form = document.getElementById('select-stocks-form');
    if (!form) return;

    var searchInput = document.getElementById('stock-search');
    var minRRInput = document.getElementById('min-rr-input');
    var filterBtns = form.querySelectorAll('[data-rr-filter]');
    var headerCheck = document.getElementById('header-select-all');
    var toggleAllBtn = document.getElementById('btn-toggle-all');
    var rows = form.querySelectorAll('tr[data-stock-row]');
    var emptyRow = document.getElementById('stocks-empty-row');
    var topCount = document.getElementById('top-selected-count');
    var footerCount = document.getElementById('footer-selected-count');
    var proceedBtn = document.getElementById('btn-to-capital');
    var errBox = document.getElementById('select-error');
    var syncTimer = null;

    function getVisibleRows() {
      var list = [];
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i].classList.contains('is-hidden')) {
          list.push(rows[i]);
        }
      }
      return list;
    }

    function updateSummaryAndHeader() {
      var totalSelected = 0;
      for (var i = 0; i < rows.length; i++) {
        var cb = rows[i].querySelector('input[type="checkbox"]');
        var checked = cb ? cb.checked : false;
        rows[i].classList.toggle('is-selected', checked);
        if (checked) totalSelected++;
      }

      if (topCount) topCount.textContent = String(totalSelected);
      if (footerCount) footerCount.textContent = String(totalSelected);
      if (proceedBtn) proceedBtn.disabled = totalSelected === 0;

      var visible = getVisibleRows();
      var visibleSelected = 0;
      for (var j = 0; j < visible.length; j++) {
        var vcb = visible[j].querySelector('input[type="checkbox"]');
        if (vcb && vcb.checked) visibleSelected++;
      }

      var allVis = visible.length > 0 && visibleSelected === visible.length;
      var someVis = visibleSelected > 0 && !allVis;

      if (headerCheck) {
        headerCheck.checked = allVis;
        headerCheck.indeterminate = someVis;
      }
      if (toggleAllBtn) {
        toggleAllBtn.textContent = allVis ? 'Deselect Visible' : 'Select All';
      }
      if (emptyRow) {
        emptyRow.classList.toggle('is-hidden', visible.length > 0);
      }
      if (errBox && totalSelected > 0) {
        errBox.classList.add('is-hidden');
      }
    }

    function applyFilter() {
      var q = searchInput ? searchInput.value.trim().toLowerCase() : '';
      var rrKey = minRRInput ? minRRInput.value : 'all';
      var minRR = 0;
      if (rrKey === '2.0') minRR = 2.0;
      if (rrKey === '2.5') minRR = 2.5;

      for (var i = 0; i < rows.length; i++) {
        var sym = rows[i].getAttribute('data-symbol') || '';
        var name = rows[i].getAttribute('data-name') || '';
        var rr = parseFloat(rows[i].getAttribute('data-rr') || '0');
        var matchesQ = !q || sym.indexOf(q) !== -1 || name.indexOf(q) !== -1;
        var matchesRR = rr >= minRR;
        rows[i].classList.toggle('is-hidden', !(matchesQ && matchesRR));
      }

      updateSummaryAndHeader();
      scheduleSync();
    }

    function scheduleSync() {
      if (syncTimer) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(function () {
        var fd = new FormData(form);
        fd.set('action', 'save_state');
        postFormAjax('select_stocks.php', fd).catch(function () {
          // Ignore background sync errors; full form submit still persists
        });
      }, 220);
    }

    if (searchInput) {
      searchInput.addEventListener('input', applyFilter);
    }

    for (var f = 0; f < filterBtns.length; f++) {
      filterBtns[f].addEventListener('click', function () {
        var val = this.getAttribute('data-rr-filter') || 'all';
        if (minRRInput) minRRInput.value = val;
        for (var b = 0; b < filterBtns.length; b++) {
          filterBtns[b].classList.toggle('is-active', filterBtns[b] === this);
        }
        applyFilter();
      });
    }

    for (var r = 0; r < rows.length; r++) {
      rows[r].addEventListener('click', function (e) {
        if (e.target && e.target.matches('input[type="checkbox"]')) return;
        var cb = this.querySelector('input[type="checkbox"]');
        if (cb) {
          cb.checked = !cb.checked;
          updateSummaryAndHeader();
          scheduleSync();
        }
      });
      var rowCb = rows[r].querySelector('input[type="checkbox"]');
      if (rowCb) {
        rowCb.addEventListener('change', function () {
          updateSummaryAndHeader();
          scheduleSync();
        });
      }
    }

    function toggleVisible(flag) {
      var visible = getVisibleRows();
      for (var i = 0; i < visible.length; i++) {
        var cb = visible[i].querySelector('input[type="checkbox"]');
        if (cb) cb.checked = flag;
      }
      updateSummaryAndHeader();
      scheduleSync();
    }

    if (headerCheck) {
      headerCheck.indeterminate = headerCheck.getAttribute('data-indeterminate') === '1';
      headerCheck.addEventListener('change', function () {
        toggleVisible(this.checked);
      });
    }

    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', function () {
        var visible = getVisibleRows();
        var allVis = visible.length > 0;
        for (var i = 0; i < visible.length; i++) {
          var cb = visible[i].querySelector('input[type="checkbox"]');
          if (!cb || !cb.checked) {
            allVis = false;
            break;
          }
        }
        toggleVisible(!allVis);
      });
    }

    updateSummaryAndHeader();
  }

  /* ------------------------------------------------------------------------
     Page 6: Capital Allocation & GTT Order Placement
     ------------------------------------------------------------------------ */

  function initAllocateCapitalPage() {
    var form = document.getElementById('allocate-capital-form');
    if (!form) return;

    var capInput = document.getElementById('input-total-capital');
    var modeInput = document.getElementById('alloc-mode-input');
    var modeHint = document.getElementById('alloc-mode-hint');
    var presetBtns = form.querySelectorAll('[data-cap-preset]');
    var modeBtns = form.querySelectorAll('[data-alloc-mode]');
    var trs = form.querySelectorAll('tr[data-alloc-row]');
    var warningRegion = document.getElementById('alloc-warning-region');
    var footerSummary = document.getElementById('alloc-footer-summary');
    var confirmBtn = document.getElementById('btn-confirm-gtt');

    var customMap = {};
    var syncTimer = null;
    var isPlacing = false;

    // Seed customMap from any existing inputs
    for (var i = 0; i < trs.length; i++) {
      var sym = trs[i].getAttribute('data-alloc-row') || '';
      var existingInput = trs[i].querySelector('input[data-custom-alloc]');
      if (existingInput) {
        var parsed = parseFloat(existingInput.value);
        customMap[sym] = isNaN(parsed) || parsed < 0 ? 0 : parsed;
      }
    }

    function getTotalCapital() {
      var v = capInput ? parseFloat(capInput.value) : 0;
      return isNaN(v) || v < 0 ? 0 : v;
    }

    function getMode() {
      return modeInput && modeInput.value === 'custom' ? 'custom' : 'equal';
    }

    function computeSnapshot() {
      var totalCapital = getTotalCapital();
      var mode = getMode();
      var count = trs.length;
      var equalShare = count > 0 ? Math.floor(totalCapital / count) : 0;

      var rowsData = [];
      var totalAssigned = 0;
      var totalDeployed = 0;
      var totalExpectedProfit = 0;
      var totalQty = 0;

      for (var idx = 0; idx < trs.length; idx++) {
        var tr = trs[idx];
        var symKey = tr.getAttribute('data-alloc-row') || '';
        var ltp = parseFloat(tr.getAttribute('data-ltp') || '0');
        var estProfit = parseFloat(tr.getAttribute('data-est-profit') || '0');

        var assigned =
          mode === 'custom'
            ? Math.max(0, customMap[symKey] != null ? Number(customMap[symKey]) : equalShare)
            : equalShare;
        var qty = ltp > 0 ? Math.floor(assigned / ltp) : 0;
        var deployed = Number((qty * ltp).toFixed(2));
        var profit = Number((qty * estProfit).toFixed(2));

        totalAssigned += assigned;
        totalDeployed += deployed;
        totalExpectedProfit += profit;
        totalQty += qty;

        rowsData.push({
          tr: tr,
          symbol: symKey,
          assignedAmount: assigned,
          qty: qty,
          deployedAmount: deployed,
          expectedProfit: profit
        });
      }

      return {
        totalCapital: totalCapital,
        mode: mode,
        totalAssigned: totalAssigned,
        totalDeployed: Number(totalDeployed.toFixed(2)),
        remainingCash: Number((totalCapital - totalDeployed).toFixed(2)),
        totalExpectedProfit: Number(totalExpectedProfit.toFixed(2)),
        totalQty: totalQty,
        overBudget: mode === 'custom' && totalAssigned > totalCapital,
        rows: rowsData
      };
    }

    function renderAssignedCells(snap) {
      for (var idx = 0; idx < snap.rows.length; idx++) {
        var r = snap.rows[idx];
        var cell = r.tr.querySelector('[data-assigned-cell]');
        if (!cell) continue;

        if (snap.mode === 'custom') {
          var input = document.createElement('input');
          input.type = 'number';
          input.min = '0';
          input.step = '500';
          input.name = 'custom_allocations[' + r.symbol + ']';
          input.className = 'form-input inline-amount-input';
          input.setAttribute('data-custom-alloc', r.symbol);
          input.setAttribute('aria-label', 'Assigned amount for ' + r.symbol);
          input.value = String(Math.round(r.assignedAmount));
          input.addEventListener('input', onCustomAmountInput);
          cell.innerHTML = '';
          cell.appendChild(input);
        } else {
          cell.innerHTML = '<span class="tabular-nums">' + formatINR(r.assignedAmount, 0) + '</span>';
        }
      }
    }

    function onCustomAmountInput() {
      var symKey = this.getAttribute('data-custom-alloc') || '';
      var val = parseFloat(this.value);
      customMap[symKey] = isNaN(val) || val < 0 ? 0 : val;
      updateDynamicUI();
      scheduleSync();
    }

    function wireAutoBalance() {
      var btn = document.getElementById('btn-autobalance');
      if (!btn) return;
      btn.addEventListener('click', function () {
        var equalPer = trs.length > 0 ? Math.floor(getTotalCapital() / trs.length) : 0;
        for (var idx = 0; idx < trs.length; idx++) {
          var symKey = trs[idx].getAttribute('data-alloc-row') || '';
          customMap[symKey] = equalPer;
          var input = trs[idx].querySelector('input[data-custom-alloc]');
          if (input) input.value = String(equalPer);
        }
        updateDynamicUI();
        scheduleSync();
      });
    }

    function updateDynamicUI() {
      var snap = computeSnapshot();

      var lakhsHint = document.getElementById('capital-lakhs-hint');
      if (lakhsHint) lakhsHint.textContent = formatLakhsCrores(snap.totalCapital);

      var availCap = document.getElementById('kpi-avail-cap');
      if (availCap) availCap.textContent = formatINR(snap.totalCapital, 0);

      var availSub = document.getElementById('kpi-avail-sub');
      if (availSub) availSub.textContent = formatLakhsCrores(snap.totalCapital);

      var depCap = document.getElementById('kpi-deployed-cap');
      if (depCap) depCap.textContent = formatINR(snap.totalDeployed);

      var depSub = document.getElementById('kpi-deployed-sub');
      if (depSub) depSub.textContent = formatIndianNumber(snap.totalQty) + ' total shares';

      var remCash = document.getElementById('kpi-rem-cash');
      if (remCash) {
        remCash.textContent = formatINR(snap.remainingCash);
        remCash.className = 'kpi-value ' + (snap.remainingCash < 0 ? 'text-negative' : 'text-amber');
      }

      var expProfit = document.getElementById('kpi-exp-profit');
      if (expProfit) expProfit.textContent = '+' + formatINR(snap.totalExpectedProfit);

      var eligibleCount = 0;
      for (var idx = 0; idx < snap.rows.length; idx++) {
        var r = snap.rows[idx];
        if (r.qty > 0) eligibleCount++;

        if (snap.mode === 'equal') {
          var assignedCell = r.tr.querySelector('[data-assigned-cell]');
          if (assignedCell) {
            assignedCell.innerHTML = '<span class="tabular-nums">' + formatINR(r.assignedAmount, 0) + '</span>';
          }
        }
        var qtyCell = r.tr.querySelector('[data-qty-cell]');
        if (qtyCell) qtyCell.innerHTML = '<strong>' + formatIndianNumber(r.qty) + '</strong>';

        var depCell = r.tr.querySelector('[data-deployed-cell]');
        if (depCell) depCell.textContent = formatINR(r.deployedAmount);

        var profCell = r.tr.querySelector('[data-profit-cell]');
        if (profCell) profCell.textContent = '+' + formatINR(r.expectedProfit);
      }

      if (warningRegion) {
        if (snap.overBudget) {
          warningRegion.innerHTML =
            '<div class="form-error form-error-row" role="alert">' +
            '  <span>Custom allocated total (' +
            formatINR(snap.totalAssigned, 0) +
            ') exceeds Available Capital (' +
            formatINR(snap.totalCapital, 0) +
            ').</span>' +
            '  <button type="button" id="btn-autobalance" class="btn btn-secondary btn-sm">Auto-Balance Equally</button>' +
            '</div>';
          wireAutoBalance();
        } else if (snap.totalQty === 0) {
          warningRegion.innerHTML =
            '<div class="form-error" role="alert">' +
            '  Available capital is too low to purchase at least 1 share of any selected stock.' +
            '</div>';
        } else {
          warningRegion.innerHTML = '';
        }
      }

      if (confirmBtn) {
        confirmBtn.disabled = snap.overBudget || snap.totalQty === 0;
      }

      if (footerSummary) {
        footerSummary.innerHTML = 'Ready to place <strong>' + eligibleCount + '</strong> GTT bracket orders';
      }
    }

    function scheduleSync() {
      if (syncTimer) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(function () {
        var fd = new FormData(form);
        fd.set('action', 'save_state');
        postFormAjax('allocate_capital.php', fd).catch(function () {
          // Non-fatal; submit saves authoritatively
        });
      }, 240);
    }

    // Bind initial custom inputs if page rendered in custom mode
    var initialCustomInputs = form.querySelectorAll('input[data-custom-alloc]');
    for (var c = 0; c < initialCustomInputs.length; c++) {
      initialCustomInputs[c].addEventListener('input', onCustomAmountInput);
    }
    wireAutoBalance();

    if (capInput) {
      capInput.addEventListener('input', function () {
        updateDynamicUI();
        scheduleSync();
      });
    }

    for (var p = 0; p < presetBtns.length; p++) {
      presetBtns[p].addEventListener('click', function () {
        if (capInput) {
          capInput.value = this.getAttribute('data-cap-preset') || '100000';
        }
        updateDynamicUI();
        scheduleSync();
      });
    }

    for (var m = 0; m < modeBtns.length; m++) {
      modeBtns[m].addEventListener('click', function () {
        var nextMode = this.getAttribute('data-alloc-mode') === 'custom' ? 'custom' : 'equal';
        if (nextMode === getMode()) return;

        if (nextMode === 'custom') {
          var equalPer = trs.length > 0 ? Math.floor(getTotalCapital() / trs.length) : 0;
          for (var idx = 0; idx < trs.length; idx++) {
            var symKey = trs[idx].getAttribute('data-alloc-row') || '';
            if (customMap[symKey] == null) {
              customMap[symKey] = equalPer;
            }
          }
        }

        if (modeInput) modeInput.value = nextMode;
        for (var b = 0; b < modeBtns.length; b++) {
          modeBtns[b].classList.toggle('is-active', modeBtns[b] === this);
        }
        if (modeHint) {
          modeHint.textContent =
            nextMode === 'equal'
              ? 'Divides capital equally across ' + trs.length + ' selected stocks.'
              : 'Edit rupee allocation per stock directly in the table below.';
        }

        var snap = computeSnapshot();
        renderAssignedCells(snap);
        updateDynamicUI();
        scheduleSync();
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isPlacing) return;

      var snap = computeSnapshot();
      var activeCount = 0;
      for (var idx = 0; idx < snap.rows.length; idx++) {
        if (snap.rows[idx].qty > 0) activeCount++;
      }

      if (snap.overBudget || activeCount === 0) {
        showToast('Please verify capital allocation before placing orders.', 'error');
        return;
      }

      isPlacing = true;
      openModal(
        '<div class="modal-loading-body">' +
          '  <div class="spinner spinner-lg" aria-hidden="true"></div>' +
          '  <h2 id="modal-title" class="modal-title">Placing GTT Orders on NSE</h2>' +
          '  <p class="modal-body" id="gtt-modal-status">Staging Buy Trigger &amp; OCO Target/Stop-Loss legs for ' +
          activeCount +
          ' equities...</p>' +
          '</div>',
        true
      );

      window.setTimeout(function () {
        var statusEl = document.getElementById('gtt-modal-status');
        if (statusEl) {
          statusEl.textContent = 'Confirming order acknowledgements and locking session summary...';
        }
      }, 650);

      var fd = new FormData(form);
      fd.set('action', 'place_gtt');

      var minWait = new Promise(function (resolve) {
        window.setTimeout(resolve, 1450);
      });

      Promise.all([postFormAjax('allocate_capital.php', fd), minWait])
        .then(function (results) {
          var data = results[0] || {};
          if (!data.ok) {
            isPlacing = false;
            closeModal();
            showToast(data.error || 'Unable to place GTT orders.', 'error');
            return;
          }
          window.location.href = data.redirect || 'summary.php';
        })
        .catch(function () {
          isPlacing = false;
          closeModal();
          showToast('Network error while placing GTT orders. Please try again.', 'error');
        });
    });
  }

  /* ------------------------------------------------------------------------
     Boot Based on Current PHP Page
     ------------------------------------------------------------------------ */

  function init() {
    initSharedChrome();
    var page = Number(document.body.getAttribute('data-page') || '0');
    switch (page) {
      case 1:
        initLoginPage();
        break;
      case 2:
        initDataBridgePage();
        break;
      case 3:
        initExecutionConnectPage();
        break;
      case 4:
        initUploadCsvPage();
        break;
      case 5:
        initSelectStocksPage();
        break;
      case 6:
        initAllocateCapitalPage();
        break;
      default:
        break;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
