/* ==========================================================================
   GTT Desk — NSE Equity GTT Trading Prototype (Vanilla JS)
   Framework-free SPA for straightforward migration to PHP + HTML/CSS/JS
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'gtt_desk_app_state_v1';

  var STEP_DEFINITIONS = [
    { page: 2, label: 'Data Bridge Connect' },
    { page: 3, label: 'Execution Connect' },
    { page: 4, label: 'Upload CSV' },
    { page: 5, label: 'Rank & Select' },
    { page: 6, label: 'Capital & GTT' },
    { page: 7, label: 'Summary' }
  ];

  var SAMPLE_STOCKS_CSV = [
    '"Sr.","Stock Name","Symbol","close","%_change","volume","Add Column"',
    '"1","Reliance Industries Ltd","RELIANCE","2945.00","2.35","8425600",""',
    '"2","Tata Consultancy Services Ltd","TCS","4120.50","1.82","2148900",""',
    '"3","Infosys Ltd","INFY","1865.25","2.94","6892300",""',
    '"4","HDFC Bank Ltd","HDFCBANK","1740.80","0.95","11245000",""',
    '"5","Tata Motors Ltd","TATAMOTORS","985.40","3.68","15820400",""',
    '"6","ICICI Bank Ltd","ICICIBANK","1295.60","1.45","9654100",""',
    '"7","Bharti Airtel Ltd","BHARTIARTL","1620.15","2.18","4712800",""',
    '"8","Larsen & Toubro Ltd","LT","3680.00","-0.42","1984300",""',
    '"9","State Bank of India","SBIN","842.75","2.64","14380200",""',
    '"10","Bajaj Finance Ltd","BAJFINANCE","7180.20","1.12","1254600",""'
  ].join('\n');

  /* ------------------------------------------------------------------------
     State Management & localStorage Persistence
     ------------------------------------------------------------------------ */

  function createInitialState() {
    return {
      isLoggedIn: false,
      username: '',
      currentPage: 1,
      dataProvider: 'upstox',
      upstox: {
        connected: false,
        skipped: false,
        apiKey: '',
        apiSecret: '',
        redirectUrl: 'https://127.0.0.1:3000/upstox/callback',
        accessToken: '',
        connectedAt: ''
      },
      executionBroker: 'dhan',
      dhan: {
        connected: false,
        skipped: false,
        clientId: '',
        accessToken: '',
        connectedAt: ''
      },
      uploadedFileName: '',
      stocks: [],
      filterQuery: '',
      minRRFilter: 'all',
      capital: 100000,
      allocationMode: 'equal',
      customAllocations: {},
      placedOrders: [],
      workflowCompleted: false,
      completedAt: ''
    };
  }

  function loadState() {
    var fallback = createInitialState();
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;

      var merged = {
        isLoggedIn: Boolean(parsed.isLoggedIn),
        username: typeof parsed.username === 'string' ? parsed.username : '',
        currentPage: Number(parsed.currentPage) || 1,
        dataProvider: parsed.dataProvider === 'other' ? 'other' : 'upstox',
        upstox: Object.assign({}, fallback.upstox, parsed.upstox || {}),
        executionBroker: parsed.executionBroker === 'other' ? 'other' : 'dhan',
        dhan: Object.assign({}, fallback.dhan, parsed.dhan || {}),
        uploadedFileName: typeof parsed.uploadedFileName === 'string' ? parsed.uploadedFileName : '',
        stocks: Array.isArray(parsed.stocks)
          ? parsed.stocks.map(function (s) {
              return Object.assign(
                {
                  pctChange: 0,
                  volume: 0
                },
                s
              );
            })
          : [],
        filterQuery: typeof parsed.filterQuery === 'string' ? parsed.filterQuery : '',
        minRRFilter: typeof parsed.minRRFilter === 'string' ? parsed.minRRFilter : 'all',
        capital: Number(parsed.capital) > 0 ? Number(parsed.capital) : 100000,
        allocationMode: parsed.allocationMode === 'custom' ? 'custom' : 'equal',
        customAllocations: parsed.customAllocations && typeof parsed.customAllocations === 'object' ? parsed.customAllocations : {},
        placedOrders: Array.isArray(parsed.placedOrders)
          ? parsed.placedOrders.map(function (o) {
              return Object.assign(
                {
                  pctChange: 0,
                  volume: 0
                },
                o
              );
            })
          : [],
        workflowCompleted: Boolean(parsed.workflowCompleted),
        completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : ''
      };

      // CRUCIAL RULE: Once GTT orders are placed and workflow is completed,
      // refreshing or reopening ALWAYS lands directly on Page 7.
      if (merged.workflowCompleted && merged.placedOrders.length > 0) {
        merged.isLoggedIn = true;
        if (!merged.username) merged.username = 'admin';
        merged.currentPage = 7;
      } else if (!merged.isLoggedIn) {
        merged.currentPage = 1;
      } else {
        if (merged.currentPage < 2 || merged.currentPage > 6) {
          merged.currentPage = 2;
        }
        if ((merged.currentPage === 5 || merged.currentPage === 6) && merged.stocks.length === 0) {
          merged.currentPage = 4;
        }
      }

      return merged;
    } catch (_err) {
      return fallback;
    }
  }

  var state = loadState();
  var isConnectingBroker = false;
  var isProcessingCsv = false;

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage quota errors in private mode
    }
  }

  function clearSessionAndReset() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (_err) {
      // Ignore
    }
    state = createInitialState();
    saveState();
    closeModal();
    renderApp();
    showToast('Session cleared. Ready for a fresh trading setup.', 'success');
  }

  function resetToCsvUpload() {
    state.workflowCompleted = false;
    state.completedAt = '';
    state.placedOrders = [];
    state.stocks = [];
    state.uploadedFileName = '';
    state.customAllocations = {};
    state.filterQuery = '';
    state.minRRFilter = 'all';
    state.currentPage = 4;
    saveState();
    closeModal();
    renderApp();
    showToast('Previous order batch cleared. Upload a new stock CSV.', 'success');
  }

  /* ------------------------------------------------------------------------
     Formatting & Utility Helpers
     ------------------------------------------------------------------------ */

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  function formatVolume(value) {
    var num = Number(value) || 0;
    if (num >= 10000000) {
      return (num / 10000000).toFixed(2) + ' Cr';
    }
    if (num >= 100000) {
      return (num / 100000).toFixed(2) + ' L';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + ' K';
    }
    return formatIndianNumber(num);
  }

  function formatPctChange(value) {
    var num = Number(value) || 0;
    var sign = num > 0 ? '+' : '';
    return sign + num.toFixed(2) + '%';
  }

  function showToast(message, type) {
    var region = document.getElementById('toast-region');
    if (!region) return;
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

  function closeModal() {
    var backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('is-hidden');
    backdrop.dataset.locked = '0';
  }

  function navigateTo(pageNumber) {
    if (state.workflowCompleted) {
      state.currentPage = 7;
      saveState();
      renderApp();
      return;
    }
    state.currentPage = pageNumber;
    saveState();
    renderApp();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------------
     CSV Parsing & Ranking Logic
     ------------------------------------------------------------------------ */

  function parseCsvLine(line) {
    var result = [];
    var current = '';
    var inQuotes = false;

    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (ch === '"') {
        if (inQuotes && line.charAt(i + 1) === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  function roundTick(price) {
    return Number((Math.round(price * 20) / 20).toFixed(2));
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function parseAndRankStocks(csvText) {
    var lines = csvText
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map(function (line) {
        return line.trim();
      })
      .filter(function (line) {
        return line.length > 0;
      });

    if (lines.length < 2) {
      throw new Error('CSV must include a header row and at least one stock row.');
    }

    var rawHeaders = parseCsvLine(lines[0]);
    var headers = rawHeaders.map(function (h) {
      return h.trim().toLowerCase().replace(/^"|"$/g, '').replace(/\s+/g, '');
    });

    function findColExactOrAlias(candidates) {
      for (var i = 0; i < candidates.length; i++) {
        var idx = headers.indexOf(candidates[i]);
        if (idx !== -1) return idx;
      }
      return -1;
    }

    // Explicitly ignore "Sr." and "Add Column" — extract only the 5 required columns
    var nameIdx = findColExactOrAlias(['stockname', 'stock_name', 'companyname', 'company']);
    var symIdx = findColExactOrAlias(['symbol', 'nsesymbol', 'ticker']);
    var closeIdx = findColExactOrAlias(['close', 'ltp', 'closeprice']);
    var pctIdx = findColExactOrAlias(['%_change', '%change', 'pctchange', 'percentchange', 'pchange', 'change%']);
    var volIdx = findColExactOrAlias(['volume', 'vol', 'tradedvolume']);

    if (nameIdx === -1 || symIdx === -1 || closeIdx === -1 || pctIdx === -1 || volIdx === -1) {
      throw new Error(
        'CSV header mismatch. Expected columns: "Sr.","Stock Name","Symbol","close","%_change","volume","Add Column" (requires Stock Name, Symbol, close, %_change, volume).'
      );
    }

    var parsedRows = [];
    for (var r = 1; r < lines.length; r++) {
      var cols = parseCsvLine(lines[r]);
      if (cols.length <= Math.max(nameIdx, symIdx, closeIdx, pctIdx, volIdx)) continue;

      var stockName = (cols[nameIdx] || '').trim();
      var symbol = (cols[symIdx] || '').toUpperCase().replace(/[^A-Z0-9&-]/g, '');
      var closePrice = parseFloat((cols[closeIdx] || '').replace(/[₹,\s]/g, ''));
      var pctChange = parseFloat((cols[pctIdx] || '').replace(/[%,\s+]/g, ''));
      var volume = parseFloat((cols[volIdx] || '').replace(/[,\s]/g, ''));

      if (!symbol || !stockName || isNaN(closePrice) || closePrice <= 0) continue;
      if (isNaN(pctChange)) pctChange = 0;
      if (isNaN(volume) || volume < 0) volume = 0;

      // Simulated Target, Stop Loss, Risk-Reward Ratio & Estimated Profit
      // computed deterministically from close (LTP), %_change, and volume
      var riskPct = clamp(2.2 + Math.abs(pctChange) * 0.35, 2.2, 4.5);
      var volumeScore = volume > 0 ? clamp(Math.log10(Math.max(1000, volume)) / 7.5, 0.2, 1.0) : 0.35;
      var momentumBoost = clamp(pctChange * 0.28, -0.25, 1.35);
      var rrTargetMultiplier = clamp(1.65 + momentumBoost + volumeScore * 0.85, 1.5, 3.6);

      var stopLoss = roundTick(closePrice * (1 - riskPct / 100));
      var riskPerShare = Math.max(0.05, Number((closePrice - stopLoss).toFixed(2)));
      var targetPrice = roundTick(closePrice + riskPerShare * rrTargetMultiplier);
      var rewardPerShare = Math.max(0.05, Number((targetPrice - closePrice).toFixed(2)));
      var rrRatio = Number((rewardPerShare / riskPerShare).toFixed(2));
      var upsidePct = Number(((rewardPerShare / closePrice) * 100).toFixed(2));

      // Composite score using close, %_change, and volume for ranking tie-breaks
      var compositeScore = Number((rrRatio * 40 + pctChange * 8 + volumeScore * 20).toFixed(2));

      parsedRows.push({
        symbol: symbol,
        name: stockName,
        ltp: Number(closePrice.toFixed(2)),
        triggerPrice: Number(closePrice.toFixed(2)),
        pctChange: Number(pctChange.toFixed(2)),
        volume: Math.round(volume),
        targetPrice: targetPrice,
        stopLoss: stopLoss,
        estimatedProfit: rewardPerShare,
        riskPerShare: riskPerShare,
        upsidePct: upsidePct,
        riskRewardRatio: rrRatio,
        score: compositeScore,
        rank: 0,
        selected: false
      });
    }

    if (parsedRows.length === 0) {
      throw new Error('No valid stock rows found. Ensure Symbol, Stock Name, and numeric close price are populated.');
    }

    // Rank stocks by composite score (Risk-Reward + %_change momentum + volume liquidity)
    parsedRows.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.riskRewardRatio !== a.riskRewardRatio) return b.riskRewardRatio - a.riskRewardRatio;
      return b.volume - a.volume;
    });

    for (var idx = 0; idx < parsedRows.length; idx++) {
      parsedRows[idx].rank = idx + 1;
      // Pre-select top 6 opportunities so user can review and adjust
      parsedRows[idx].selected = idx < 6;
    }

    return parsedRows;
  }

  /* ------------------------------------------------------------------------
     Top Bar & Progress Stepper Rendering
     ------------------------------------------------------------------------ */

  function renderTopbar() {
    var topbar = document.getElementById('topbar');
    var stepper = document.getElementById('stepper-nav');
    var userEl = document.getElementById('topbar-user');

    if (!state.isLoggedIn || state.currentPage === 1) {
      topbar.classList.add('is-hidden');
      return;
    }

    topbar.classList.remove('is-hidden');
    userEl.textContent = state.username || 'admin';

    var html = '';
    for (var i = 0; i < STEP_DEFINITIONS.length; i++) {
      var step = STEP_DEFINITIONS[i];
      var isActive = state.currentPage === step.page;
      var isDone = state.workflowCompleted ? step.page < 7 : step.page < state.currentPage;

      var canClick = false;
      if (!state.workflowCompleted) {
        if (step.page <= 4) {
          canClick = true;
        } else if (step.page === 5 && state.stocks.length > 0) {
          canClick = true;
        } else if (step.page === 6 && getSelectedStocks().length > 0) {
          canClick = true;
        }
      }

      var cls = 'step-item';
      if (isActive) cls += ' is-active';
      else if (isDone) cls += ' is-done';
      if (canClick && !isActive) cls += ' is-clickable';

      var badgeNum = isDone ? '&#10003;' : String(step.page);
      html +=
        '<button type="button" class="' +
        cls +
        '" data-step-page="' +
        step.page +
        '" ' +
        (canClick ? '' : 'disabled') +
        '>' +
        '<span class="step-num">' +
        badgeNum +
        '</span>' +
        '<span>' +
        escapeHtml(step.label) +
        '</span>' +
        '</button>';

      if (i < STEP_DEFINITIONS.length - 1) {
        html += '<span class="step-sep" aria-hidden="true">/</span>';
      }
    }

    stepper.innerHTML = html;

    var stepButtons = stepper.querySelectorAll('[data-step-page]');
    for (var j = 0; j < stepButtons.length; j++) {
      stepButtons[j].addEventListener('click', function () {
        var targetPage = Number(this.getAttribute('data-step-page'));
        if (!this.disabled && targetPage >= 2 && targetPage <= 7) {
          navigateTo(targetPage);
        }
      });
    }

    var activeStepBtn = stepper.querySelector('.step-item.is-active');
    if (activeStepBtn && typeof activeStepBtn.scrollIntoView === 'function') {
      activeStepBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  /* ------------------------------------------------------------------------
     Page 1: Login View
     ------------------------------------------------------------------------ */

  function renderLoginPage(root) {
    root.innerHTML =
      '<section class="login-layout">' +
      '  <div class="login-hero">' +
      '    <p class="login-eyebrow">NSE Cash Equities &middot; Automated GTT Execution</p>' +
      '    <h1 class="login-title">Disciplined Good Till Triggered Orders for Indian Equities.</h1>' +
      '    <p class="login-lead">' +
      '      Connect your Data Bridge and Execution broker feeds, rank breakout watchlists using price momentum and volume, ' +
      '      allocate rupee capital with integer lot precision, and stage OCO GTT legs in one unified terminal.' +
      '    </p>' +
      '    <div class="login-specs">' +
      '      <div>' +
      '        <p class="spec-label">Market &amp; Execution</p>' +
      '        <p class="spec-value">Upstox &amp; Dhan</p>' +
      '      </div>' +
      '      <div>' +
      '        <p class="spec-label">Ranking Engine</p>' +
      '        <p class="spec-value">Risk-Reward Sorted</p>' +
      '      </div>' +
      '      <div>' +
      '        <p class="spec-label">Order Persistence</p>' +
      '        <p class="spec-value">Local Session Lock</p>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="login-card">' +
      '    <h2 class="login-card-title">Sign in to GTT Desk</h2>' +
      '    <p class="login-card-sub">Enter your terminal credentials to start today&rsquo;s GTT workflow.</p>' +
      '    <form id="login-form" class="login-form-stack" novalidate>' +
      '      <div class="form-field">' +
      '        <label class="form-label" for="login-username">Username</label>' +
      '        <input id="login-username" name="username" type="text" class="form-input" autocomplete="username" placeholder="Enter username" required />' +
      '      </div>' +
      '      <div class="form-field">' +
      '        <label class="form-label" for="login-password">Password</label>' +
      '        <div class="input-with-action">' +
      '          <input id="login-password" name="password" type="password" class="form-input" autocomplete="current-password" placeholder="Enter password" required />' +
      '          <button type="button" id="toggle-login-pwd" class="input-action-btn">Show</button>' +
      '        </div>' +
      '      </div>' +
      '      <div id="login-error" class="form-error is-hidden" role="alert"></div>' +
      '      <button type="submit" class="btn btn-primary btn-lg">Sign In &amp; Continue</button>' +
      '    </form>' +
      '    <div class="login-cred-note">' +
      '      <span>Demo credentials: <span class="login-cred-code">admin / admin</span></span>' +
      '      <button type="button" id="btn-fill-login" class="btn btn-ghost btn-sm">Auto-fill</button>' +
      '    </div>' +
      '  </div>' +
      '</section>';

    var form = document.getElementById('login-form');
    var userInput = document.getElementById('login-username');
    var pwdInput = document.getElementById('login-password');
    var toggleBtn = document.getElementById('toggle-login-pwd');
    var fillBtn = document.getElementById('btn-fill-login');
    var errBox = document.getElementById('login-error');

    toggleBtn.addEventListener('click', function () {
      var isPwd = pwdInput.type === 'password';
      pwdInput.type = isPwd ? 'text' : 'password';
      toggleBtn.textContent = isPwd ? 'Hide' : 'Show';
    });

    fillBtn.addEventListener('click', function () {
      userInput.value = 'admin';
      pwdInput.value = 'admin';
      errBox.classList.add('is-hidden');
      userInput.focus();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var u = userInput.value.trim();
      var p = pwdInput.value.trim();

      if (u === 'admin' && p === 'admin') {
        state.isLoggedIn = true;
        state.username = 'admin';
        state.currentPage = 2;
        saveState();
        renderApp();
        showToast('Signed in as admin.', 'success');
      } else {
        errBox.textContent = 'Invalid username or password. Use "admin" for both fields.';
        errBox.classList.remove('is-hidden');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Page 2: Data Bridge Connect View
     ------------------------------------------------------------------------ */

  function renderDataBridgePage(root) {
    var u = state.upstox;
    var selectedProvider = state.dataProvider === 'other' ? 'other' : 'upstox';
    var statusBadge = u.connected
      ? '<span class="status-badge status-badge-connected">&#10003; Connected</span>'
      : '<span class="status-badge status-badge-pending">Not Connected</span>';

    var providerBodyHtml = '';
    if (selectedProvider === 'upstox') {
      providerBodyHtml =
        '<div class="broker-card-header">' +
        '  <div>' +
        '    <h2 class="broker-title">Upstox Developer Credentials</h2>' +
        '    <p class="broker-sub">' +
        (u.connected ? 'Upstox feed authenticated at ' + escapeHtml(u.connectedAt) : 'Enter your Upstox App API keys or load sandbox test keys.') +
        '    </p>' +
        '  </div>' +
        '  <button type="button" id="btn-fill-upstox" class="btn btn-ghost btn-sm">Fill Sandbox Keys</button>' +
        '</div>' +
        '<form id="upstox-form" novalidate>' +
        '  <div class="form-grid">' +
        '    <div class="form-field">' +
        '      <label class="form-label" for="upstox-key">API Key</label>' +
        '      <input id="upstox-key" type="text" class="form-input form-input-mono" placeholder="e.g. 9f3c2a1b-4d7e-4821-9b10" value="' + escapeHtml(u.apiKey) + '" required />' +
        '    </div>' +
        '    <div class="form-field">' +
        '      <label class="form-label" for="upstox-secret">API Secret</label>' +
        '      <input id="upstox-secret" type="password" class="form-input form-input-mono" placeholder="Enter Upstox API secret" value="' + escapeHtml(u.apiSecret) + '" required />' +
        '    </div>' +
        '    <div class="form-field form-field-full">' +
        '      <label class="form-label" for="upstox-redirect">Redirect URL</label>' +
        '      <input id="upstox-redirect" type="url" class="form-input form-input-mono" placeholder="https://127.0.0.1:3000/upstox/callback" value="' + escapeHtml(u.redirectUrl) + '" required />' +
        '    </div>' +
        '    <div class="form-field form-field-full">' +
        '      <label class="form-label" for="upstox-token">Access Token</label>' +
        '      <input id="upstox-token" type="password" class="form-input form-input-mono" placeholder="Paste OAuth bearer access token" value="' + escapeHtml(u.accessToken) + '" required />' +
        '    </div>' +
        '  </div>' +
        '  <div id="upstox-error" class="form-error is-hidden" role="alert"></div>' +
        '  <div class="broker-actions">' +
        '    <div class="broker-actions-left">' +
        '      <button type="submit" id="btn-connect-upstox" class="btn ' + (u.connected ? 'btn-secondary' : 'btn-primary') + '">' +
        (u.connected ? 'Reconnect Upstox' : 'Connect Upstox') +
        '      </button>' +
        '    </div>' +
        '    <div class="broker-actions-right">' +
        (!u.connected
          ? '<button type="button" id="btn-skip-upstox" class="btn btn-ghost">Skip for Now</button>'
          : '') +
        '      <button type="button" id="btn-next-upstox" class="btn ' + (u.connected ? 'btn-success' : 'btn-secondary') + '" ' + (u.connected ? '' : 'disabled') + '>Proceed to Execution Connect &rarr;</button>' +
        '    </div>' +
        '  </div>' +
        '</form>';
    } else {
      providerBodyHtml =
        '<div class="coming-soon-panel" role="status">' +
        '  <h2 class="coming-soon-title">Additional Market Data Providers Coming Soon</h2>' +
        '  <p class="coming-soon-text">Other market data providers will be supported soon. Select Upstox from the dropdown above to connect an active NSE market data feed.</p>' +
        '  <button type="button" id="btn-switch-upstox" class="btn btn-primary btn-sm">Switch Back to Upstox</button>' +
        '</div>' +
        '<div class="broker-actions">' +
        '  <div class="broker-actions-left"></div>' +
        '  <div class="broker-actions-right">' +
        (!u.connected
          ? '<button type="button" id="btn-skip-upstox" class="btn btn-ghost">Skip for Now</button>'
          : '') +
        '    <button type="button" id="btn-next-upstox" class="btn ' + (u.connected ? 'btn-success' : 'btn-secondary') + '" ' + (u.connected ? '' : 'disabled') + '>Proceed to Execution Connect &rarr;</button>' +
        '  </div>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 2 of 7 &middot; Market Data Bridge</p>' +
      '    <h1 class="page-title">Data Bridge Connect</h1>' +
      '    <p class="page-subtitle">Choose a market data provider and authorize credentials for live NSE LTP quotes and intraday order-book validation.</p>' +
      '  </div>' +
      '  <div class="page-header-meta">' +
      statusBadge +
      '  </div>' +
      '</div>' +
      '<div class="broker-layout">' +
      '  <div class="surface-card">' +
      '    <div class="provider-selector-row">' +
      '      <div class="form-field">' +
      '        <label class="form-label" for="data-provider-select">Select Provider</label>' +
      '        <select id="data-provider-select" class="form-select">' +
      '          <option value="upstox"' + (selectedProvider === 'upstox' ? ' selected' : '') + '>Upstox</option>' +
      '          <option value="other"' + (selectedProvider === 'other' ? ' selected' : '') + '>Other (Coming Soon)</option>' +
      '        </select>' +
      '      </div>' +
      '    </div>' +
      providerBodyHtml +
      '  </div>' +
      '  <aside class="checklist-panel">' +
      '    <h3 class="checklist-title">Connection Scope</h3>' +
      '    <ul class="checklist-items">' +
      '      <li class="checklist-item">' +
      '        <strong>Real-Time NSE Quotes</strong>' +
      '        Validates Last Traded Price (LTP) before calculating integer GTT share quantities.' +
      '      </li>' +
      '      <li class="checklist-item">' +
      '        <strong>Token Persistence</strong>' +
      '        Credentials are stored locally in your browser session for rapid workflow resumption.' +
      '      </li>' +
      '      <li class="checklist-item">' +
      '        <strong>Optional Fallback</strong>' +
      '        You can skip Data Bridge Connect and proceed directly to Execution Connect if using your execution broker for quotes.' +
      '      </li>' +
      '    </ul>' +
      '  </aside>' +
      '</div>';

    var providerSelect = document.getElementById('data-provider-select');
    providerSelect.addEventListener('change', function () {
      state.dataProvider = this.value === 'other' ? 'other' : 'upstox';
      saveState();
      renderDataBridgePage(root);
    });

    var switchUpstoxBtn = document.getElementById('btn-switch-upstox');
    if (switchUpstoxBtn) {
      switchUpstoxBtn.addEventListener('click', function () {
        state.dataProvider = 'upstox';
        saveState();
        renderDataBridgePage(root);
      });
    }

    var skipBtn = document.getElementById('btn-skip-upstox');
    if (skipBtn) {
      skipBtn.addEventListener('click', function () {
        state.upstox.skipped = true;
        saveState();
        navigateTo(3);
      });
    }

    var nextBtn = document.getElementById('btn-next-upstox');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (state.upstox.connected) {
          navigateTo(3);
        }
      });
    }

    if (selectedProvider === 'upstox') {
      var form = document.getElementById('upstox-form');
      var keyEl = document.getElementById('upstox-key');
      var secretEl = document.getElementById('upstox-secret');
      var redirectEl = document.getElementById('upstox-redirect');
      var tokenEl = document.getElementById('upstox-token');
      var errEl = document.getElementById('upstox-error');
      var connectBtn = document.getElementById('btn-connect-upstox');
      var fillBtn = document.getElementById('btn-fill-upstox');

      fillBtn.addEventListener('click', function () {
        keyEl.value = 'upsx_live_94f2c81a-40e7-4c19';
        secretEl.value = 'sec_upstox_8821b0f9e71a42c';
        redirectEl.value = 'https://127.0.0.1:3000/upstox/callback';
        tokenEl.value = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.upstox_demo_session';
        errEl.classList.add('is-hidden');
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (isConnectingBroker) return;

        var apiKey = keyEl.value.trim();
        var apiSecret = secretEl.value.trim();
        var redirectUrl = redirectEl.value.trim();
        var accessToken = tokenEl.value.trim();

        if (!apiKey || !apiSecret || !redirectUrl || !accessToken) {
          errEl.textContent = 'Please complete all four Upstox API fields, or click "Fill Sandbox Keys".';
          errEl.classList.remove('is-hidden');
          return;
        }

        errEl.classList.add('is-hidden');
        isConnectingBroker = true;
        connectBtn.disabled = true;
        connectBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Connecting Upstox...';

        window.setTimeout(function () {
          isConnectingBroker = false;
          state.upstox = {
            connected: true,
            skipped: false,
            apiKey: apiKey,
            apiSecret: apiSecret,
            redirectUrl: redirectUrl,
            accessToken: accessToken,
            connectedAt: new Date().toLocaleTimeString('en-IN')
          };
          saveState();
          renderApp();
          showToast('Data Bridge (Upstox) connected.', 'success');
        }, 850);
      });
    }
  }

  /* ------------------------------------------------------------------------
     Page 3: Execution Connect View
     ------------------------------------------------------------------------ */

  function renderExecutionConnectPage(root) {
    var d = state.dhan;
    var selectedBroker = state.executionBroker === 'other' ? 'other' : 'dhan';
    var statusBadge = d.connected
      ? '<span class="status-badge status-badge-connected">&#10003; Connected</span>'
      : '<span class="status-badge status-badge-pending">Not Connected</span>';

    var brokerBodyHtml = '';
    if (selectedBroker === 'dhan') {
      brokerBodyHtml =
        '<div class="broker-card-header">' +
        '  <div>' +
        '    <h2 class="broker-title">Dhan HQ API Credentials</h2>' +
        '    <p class="broker-sub">' +
        (d.connected ? 'Dhan HQ linked at ' + escapeHtml(d.connectedAt) : 'Provide your Dhan Client ID and active JWT Access Token.') +
        '    </p>' +
        '  </div>' +
        '  <button type="button" id="btn-fill-dhan" class="btn btn-ghost btn-sm">Fill Sandbox Keys</button>' +
        '</div>' +
        '<form id="dhan-form" novalidate>' +
        '  <div class="form-grid">' +
        '    <div class="form-field form-field-full">' +
        '      <label class="form-label" for="dhan-client-id">Client ID</label>' +
        '      <input id="dhan-client-id" type="text" class="form-input form-input-mono" placeholder="e.g. 1100482910" value="' + escapeHtml(d.clientId) + '" required />' +
        '    </div>' +
        '    <div class="form-field form-field-full">' +
        '      <label class="form-label" for="dhan-token">Access Token</label>' +
        '      <input id="dhan-token" type="password" class="form-input form-input-mono" placeholder="Paste Dhan HQ API access token" value="' + escapeHtml(d.accessToken) + '" required />' +
        '    </div>' +
        '  </div>' +
        '  <div id="dhan-error" class="form-error is-hidden" role="alert"></div>' +
        '  <div class="broker-actions">' +
        '    <div class="broker-actions-left">' +
        '      <button type="button" id="btn-back-dhan" class="btn btn-ghost">&larr; Back</button>' +
        '      <button type="submit" id="btn-connect-dhan" class="btn ' + (d.connected ? 'btn-secondary' : 'btn-primary') + '">' +
        (d.connected ? 'Reconnect Dhan' : 'Connect Dhan') +
        '      </button>' +
        '    </div>' +
        '    <div class="broker-actions-right">' +
        (!d.connected
          ? '<button type="button" id="btn-skip-dhan" class="btn btn-ghost">Skip for Now</button>'
          : '') +
        '      <button type="button" id="btn-next-dhan" class="btn ' + (d.connected ? 'btn-success' : 'btn-secondary') + '" ' + (d.connected ? '' : 'disabled') + '>Proceed to CSV Upload &rarr;</button>' +
        '    </div>' +
        '  </div>' +
        '</form>';
    } else {
      brokerBodyHtml =
        '<div class="coming-soon-panel" role="status">' +
        '  <h2 class="coming-soon-title">More Execution Brokers Coming Soon</h2>' +
        '  <p class="coming-soon-text">More execution brokers will be supported soon. Select Dhan from the dropdown above to connect your active GTT execution account.</p>' +
        '  <button type="button" id="btn-switch-dhan" class="btn btn-primary btn-sm">Switch Back to Dhan</button>' +
        '</div>' +
        '<div class="broker-actions">' +
        '  <div class="broker-actions-left">' +
        '    <button type="button" id="btn-back-dhan" class="btn btn-ghost">&larr; Back</button>' +
        '  </div>' +
        '  <div class="broker-actions-right">' +
        (!d.connected
          ? '<button type="button" id="btn-skip-dhan" class="btn btn-ghost">Skip for Now</button>'
          : '') +
        '    <button type="button" id="btn-next-dhan" class="btn ' + (d.connected ? 'btn-success' : 'btn-secondary') + '" ' + (d.connected ? '' : 'disabled') + '>Proceed to CSV Upload &rarr;</button>' +
        '  </div>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 3 of 7 &middot; Order Execution Routing</p>' +
      '    <h1 class="page-title">Execution Connect</h1>' +
      '    <p class="page-subtitle">Choose an execution broker and link your API credentials for NSE GTT order routing and margin verification.</p>' +
      '  </div>' +
      '  <div class="page-header-meta">' +
      statusBadge +
      '  </div>' +
      '</div>' +
      '<div class="broker-layout">' +
      '  <div class="surface-card">' +
      '    <div class="provider-selector-row">' +
      '      <div class="form-field">' +
      '        <label class="form-label" for="execution-broker-select">Select Broker</label>' +
      '        <select id="execution-broker-select" class="form-select">' +
      '          <option value="dhan"' + (selectedBroker === 'dhan' ? ' selected' : '') + '>Dhan</option>' +
      '          <option value="other"' + (selectedBroker === 'other' ? ' selected' : '') + '>Other (Coming Soon)</option>' +
      '        </select>' +
      '      </div>' +
      '    </div>' +
      brokerBodyHtml +
      '  </div>' +
      '  <aside class="checklist-panel">' +
      '    <h3 class="checklist-title">GTT Order Routing</h3>' +
      '    <ul class="checklist-items">' +
      '      <li class="checklist-item">' +
      '        <strong>Forever / GTT Support</strong>' +
      '        Supports single-leg entry triggers paired with OCO Target &amp; Stop Loss conditions.' +
      '      </li>' +
      '      <li class="checklist-item">' +
      '        <strong>Data Bridge Status</strong>' +
      (state.upstox.connected ? 'Data Bridge (Upstox) is active and synced.' : 'Data Bridge skipped &mdash; Execution broker will serve as primary quote source.') +
      '      </li>' +
      '      <li class="checklist-item">' +
      '        <strong>Next Step</strong>' +
      '        Upload your NSE candidate watchlist CSV for automated ranking.' +
      '      </li>' +
      '    </ul>' +
      '  </aside>' +
      '</div>';

    var brokerSelect = document.getElementById('execution-broker-select');
    brokerSelect.addEventListener('change', function () {
      state.executionBroker = this.value === 'other' ? 'other' : 'dhan';
      saveState();
      renderExecutionConnectPage(root);
    });

    var switchDhanBtn = document.getElementById('btn-switch-dhan');
    if (switchDhanBtn) {
      switchDhanBtn.addEventListener('click', function () {
        state.executionBroker = 'dhan';
        saveState();
        renderExecutionConnectPage(root);
      });
    }

    var backBtn = document.getElementById('btn-back-dhan');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        navigateTo(2);
      });
    }

    var skipBtn = document.getElementById('btn-skip-dhan');
    if (skipBtn) {
      skipBtn.addEventListener('click', function () {
        state.dhan.skipped = true;
        saveState();
        navigateTo(4);
      });
    }

    var nextBtn = document.getElementById('btn-next-dhan');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (state.dhan.connected) {
          navigateTo(4);
        }
      });
    }

    if (selectedBroker === 'dhan') {
      var form = document.getElementById('dhan-form');
      var clientEl = document.getElementById('dhan-client-id');
      var tokenEl = document.getElementById('dhan-token');
      var errEl = document.getElementById('dhan-error');
      var connectBtn = document.getElementById('btn-connect-dhan');
      var fillBtn = document.getElementById('btn-fill-dhan');

      fillBtn.addEventListener('click', function () {
        clientEl.value = '1100482910';
        tokenEl.value = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiJ9.dhan_hq_demo_token';
        errEl.classList.add('is-hidden');
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (isConnectingBroker) return;

        var clientId = clientEl.value.trim();
        var accessToken = tokenEl.value.trim();

        if (!clientId || !accessToken) {
          errEl.textContent = 'Please enter both Client ID and Access Token, or click "Fill Sandbox Keys".';
          errEl.classList.remove('is-hidden');
          return;
        }

        errEl.classList.add('is-hidden');
        isConnectingBroker = true;
        connectBtn.disabled = true;
        connectBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Connecting Dhan...';

        window.setTimeout(function () {
          isConnectingBroker = false;
          state.dhan = {
            connected: true,
            skipped: false,
            clientId: clientId,
            accessToken: accessToken,
            connectedAt: new Date().toLocaleTimeString('en-IN')
          };
          saveState();
          renderApp();
          showToast('Execution Connect (Dhan) linked.', 'success');
        }, 850);
      });
    }
  }

  /* ------------------------------------------------------------------------
     Page 4: Upload Stock CSV View
     ------------------------------------------------------------------------ */

  function renderUploadCsvPage(root) {
    var existingNotice =
      state.stocks.length > 0
        ? '<p class="form-hint">Previously loaded: <strong>' +
          escapeHtml(state.uploadedFileName || 'Sample NSE Watchlist') +
          '</strong> (' +
          state.stocks.length +
          ' ranked stocks). <button type="button" id="btn-jump-ranked" class="btn btn-ghost btn-sm">View Ranked List &rarr;</button></p>'
        : '';

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 4 of 7 &middot; Watchlist Ingestion &amp; Scoring</p>' +
      '    <h1 class="page-title">Upload Stock CSV</h1>' +
      '    <p class="page-subtitle">Upload an NSE equity watchlist CSV or load the 10-stock benchmark set to compute Risk-Reward rankings.</p>' +
      '  </div>' +
      '  <div class="page-header-meta">' +
      '    <button type="button" id="btn-download-sample" class="btn btn-ghost btn-sm">Download Sample CSV</button>' +
      '  </div>' +
      '</div>' +
      '<div class="upload-layout">' +
      '  <div class="surface-card">' +
      '    <div id="csv-dropzone" class="dropzone" tabindex="0" role="button" aria-label="Upload CSV file">' +
      '      <svg class="dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
      '        <path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />' +
      '      </svg>' +
      '      <h2 class="dropzone-title">Drop your .csv watchlist here</h2>' +
      '      <p class="dropzone-sub">Accepts the 7-column NSE CSV format and extracts Stock Name, Symbol, close, %_change, and volume.</p>' +
      '      <div class="dropzone-actions">' +
      '        <button type="button" id="btn-pick-csv" class="btn btn-secondary">Choose CSV File</button>' +
      '        <button type="button" id="btn-load-sample" class="btn btn-primary">Load Sample CSV (10 NSE Stocks)</button>' +
      '      </div>' +
      '      <input id="csv-file-input" type="file" accept=".csv,text/csv" class="is-hidden" />' +
      '    </div>' +
      '    <div id="csv-error" class="form-error is-hidden" role="alert"></div>' +
      '    <div id="csv-progress-wrap" class="upload-progress-wrap is-hidden">' +
      '      <div class="upload-progress-head">' +
      '        <span id="csv-progress-label">Parsing watchlist rows...</span>' +
      '        <span id="csv-progress-pct" class="tabular-nums">0%</span>' +
      '      </div>' +
      '      <div class="progress-track">' +
      '        <div id="csv-progress-fill" class="progress-fill"></div>' +
      '      </div>' +
      '    </div>' +
      (existingNotice ? '<div class="upload-existing-notice">' + existingNotice + '</div>' : '') +
      '  </div>' +
      '  <aside class="checklist-panel">' +
      '    <h3 class="checklist-title">Expected CSV Format</h3>' +
      '    <p class="form-hint">Header must match the 7-column schema below. <strong>Sr.</strong> and <strong>Add Column</strong> are automatically ignored.</p>' +
      '    <pre class="csv-schema-box">"Sr.","Stock Name","Symbol","close","%_change","volume","Add Column"\n"1","Reliance Industries Ltd","RELIANCE","2945.00","2.35","8425600",""\n"2","Tata Motors Ltd","TATAMOTORS","985.40","3.68","15820400",""</pre>' +
      '    <ul class="checklist-items">' +
      '      <li class="checklist-item">' +
      '        <strong>Extracted Columns (5)</strong>' +
      '        Stock Name, Symbol, close (used as LTP &#8377;), %_change, and volume.' +
      '      </li>' +
      '      <li class="checklist-item">' +
      '        <strong>Simulated GTT Bracket Ranking</strong>' +
      '        Computes Target, Stop Loss, Risk-Reward Ratio, and Estimated Profit from close price, % change momentum, and trading volume.' +
      '      </li>' +
      '    </ul>' +
      '  </aside>' +
      '</div>';

    var dropzone = document.getElementById('csv-dropzone');
    var fileInput = document.getElementById('csv-file-input');
    var pickBtn = document.getElementById('btn-pick-csv');
    var sampleBtn = document.getElementById('btn-load-sample');
    var downloadBtn = document.getElementById('btn-download-sample');
    var jumpBtn = document.getElementById('btn-jump-ranked');
    var errBox = document.getElementById('csv-error');

    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        navigateTo(5);
      });
    }

    downloadBtn.addEventListener('click', function () {
      var blob = new Blob([SAMPLE_STOCKS_CSV], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'nse_gtt_sample_watchlist.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    pickBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!isProcessingCsv) fileInput.click();
    });

    dropzone.addEventListener('click', function () {
      if (!isProcessingCsv) fileInput.click();
    });

    dropzone.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && !isProcessingCsv) {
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
      if (isProcessingCsv) return;
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) {
        handleCsvFile(files[0]);
      }
    });

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleCsvFile(fileInput.files[0]);
      }
    });

    sampleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isProcessingCsv) return;
      processCsvText(SAMPLE_STOCKS_CSV, 'nse_sample_10_stocks.csv');
    });

    function handleCsvFile(file) {
      if (!file.name.toLowerCase().endsWith('.csv') && file.type.indexOf('csv') === -1) {
        errBox.textContent = 'Unsupported file type. Please select a valid .csv file.';
        errBox.classList.remove('is-hidden');
        return;
      }
      var reader = new FileReader();
      reader.onload = function (evt) {
        var content = evt.target && evt.target.result ? String(evt.target.result) : '';
        processCsvText(content, file.name);
      };
      reader.onerror = function () {
        errBox.textContent = 'Could not read the selected file.';
        errBox.classList.remove('is-hidden');
      };
      reader.readAsText(file);
    }

    function processCsvText(csvContent, fileName) {
      errBox.classList.add('is-hidden');
      var ranked;
      try {
        ranked = parseAndRankStocks(csvContent);
      } catch (err) {
        errBox.textContent = err.message || 'Unable to parse CSV file.';
        errBox.classList.remove('is-hidden');
        return;
      }

      isProcessingCsv = true;
      pickBtn.disabled = true;
      sampleBtn.disabled = true;

      var wrap = document.getElementById('csv-progress-wrap');
      var label = document.getElementById('csv-progress-label');
      var pctEl = document.getElementById('csv-progress-pct');
      var fillEl = document.getElementById('csv-progress-fill');
      wrap.classList.remove('is-hidden');

      var progress = 0;
      var phases = [
        { at: 15, text: 'Extracting Stock Name, Symbol, close, %_change & volume from ' + fileName + '...' },
        { at: 48, text: 'Computing simulated Target & Stop Loss brackets from close (LTP)...' },
        { at: 78, text: 'Scoring momentum & liquidity and assigning Rank #1–#' + ranked.length + '...' },
        { at: 100, text: 'Ranking complete. Opening stock selection...' }
      ];

      var timer = window.setInterval(function () {
        progress = Math.min(progress + 8, 100);
        pctEl.textContent = progress + '%';
        fillEl.style.setProperty('--progress', progress + '%');

        for (var i = phases.length - 1; i >= 0; i--) {
          if (progress >= phases[i].at) {
            label.textContent = phases[i].text;
            break;
          }
        }

        if (progress >= 100) {
          window.clearInterval(timer);
          isProcessingCsv = false;
          state.uploadedFileName = fileName;
          state.stocks = ranked;
          state.customAllocations = {};
          state.filterQuery = '';
          state.minRRFilter = 'all';
          state.currentPage = 5;
          saveState();

          window.setTimeout(function () {
            renderApp();
            showToast('Ranked ' + ranked.length + ' NSE stocks from CSV.', 'success');
          }, 260);
        }
      }, 75);
    }
  }

  /* ------------------------------------------------------------------------
     Page 5: Ranked Stock Selection View
     ------------------------------------------------------------------------ */

  function getSelectedStocks() {
    return state.stocks.filter(function (s) {
      return Boolean(s.selected);
    });
  }

  function getFilteredStocksForPage5() {
    var q = (state.filterQuery || '').trim().toLowerCase();
    var minRR = 0;
    if (state.minRRFilter === '2.0') minRR = 2.0;
    if (state.minRRFilter === '2.5') minRR = 2.5;

    return state.stocks.filter(function (s) {
      var matchesQuery =
        !q ||
        s.symbol.toLowerCase().indexOf(q) !== -1 ||
        s.name.toLowerCase().indexOf(q) !== -1;
      var matchesRR = s.riskRewardRatio >= minRR;
      return matchesQuery && matchesRR;
    });
  }

  function renderRankedSelectionPage(root) {
    if (state.stocks.length === 0) {
      navigateTo(4);
      return;
    }

    var filtered = getFilteredStocksForPage5();
    var selectedAllCount = getSelectedStocks().length;
    var allVisibleSelected =
      filtered.length > 0 &&
      filtered.every(function (s) {
        return s.selected;
      });
    var someVisibleSelected =
      filtered.some(function (s) {
        return s.selected;
      }) && !allVisibleSelected;

    var rowsHtml = '';
    if (filtered.length === 0) {
      rowsHtml =
        '<tr>' +
        '  <td colspan="10" class="text-center table-empty-cell">' +
        '    No stocks match your current search or Risk-Reward filter.' +
        '  </td>' +
        '</tr>';
    } else {
      for (var i = 0; i < filtered.length; i++) {
        var st = filtered[i];
        var chgClass = st.pctChange >= 0 ? 'text-positive' : 'text-negative';
        rowsHtml +=
          '<tr class="is-selectable ' +
          (st.selected ? 'is-selected' : '') +
          '" data-stock-row="' +
          escapeHtml(st.symbol) +
          '">' +
          '  <td class="checkbox-cell">' +
          '    <input type="checkbox" class="custom-checkbox" data-stock-check="' +
          escapeHtml(st.symbol) +
          '" aria-label="Select ' +
          escapeHtml(st.symbol) +
          '" ' +
          (st.selected ? 'checked' : '') +
          ' />' +
          '  </td>' +
          '  <td><span class="rank-index">#' +
          st.rank +
          '</span></td>' +
          '  <td>' +
          '    <span class="stock-name-primary">' +
          escapeHtml(st.name) +
          '</span>' +
          '    <span class="stock-symbol">' +
          escapeHtml(st.symbol) +
          '</span>' +
          '  </td>' +
          '  <td class="text-right tabular-nums">' +
          formatINR(st.ltp) +
          '</td>' +
          '  <td class="text-right tabular-nums ' +
          chgClass +
          '"><strong>' +
          formatPctChange(st.pctChange) +
          '</strong></td>' +
          '  <td class="text-right tabular-nums">' +
          formatVolume(st.volume) +
          '<span class="stock-meta">' +
          formatIndianNumber(st.volume) +
          '</span></td>' +
          '  <td class="text-right tabular-nums text-positive">' +
          formatINR(st.targetPrice) +
          '</td>' +
          '  <td class="text-right tabular-nums text-negative">' +
          formatINR(st.stopLoss) +
          '</td>' +
          '  <td class="text-right tabular-nums">' +
          '    <strong>1:' +
          st.riskRewardRatio.toFixed(2) +
          '</strong>' +
          '  </td>' +
          '  <td class="text-right tabular-nums text-positive">' +
          '    +' +
          formatINR(st.estimatedProfit) +
          '<span class="stock-meta">+' +
          st.upsidePct.toFixed(1) +
          '% / sh</span>' +
          '  </td>' +
          '</tr>';
      }
    }

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 5 of 7 &middot; ' +
      escapeHtml(state.uploadedFileName || 'Watchlist') +
      ' &middot; ' +
      state.stocks.length +
      ' Stocks Ranked</p>' +
      '    <h1 class="page-title">Ranked Stock Selection</h1>' +
      '    <p class="page-subtitle">Stocks are ranked using close (LTP), % change momentum, and trading volume with simulated GTT bracket projections.</p>' +
      '  </div>' +
      '  <div class="page-header-meta">' +
      '    <span class="selection-summary"><strong>' +
      selectedAllCount +
      '</strong> of ' +
      state.stocks.length +
      ' selected</span>' +
      '  </div>' +
      '</div>' +
      '<div class="table-toolbar">' +
      '  <div class="toolbar-left">' +
      '    <input id="stock-search" type="search" class="form-input search-input" placeholder="Filter by stock name or symbol..." value="' +
      escapeHtml(state.filterQuery) +
      '" />' +
      '    <div class="segmented-control" role="group" aria-label="Minimum Risk-Reward Filter">' +
      '      <button type="button" class="segmented-btn ' +
      (state.minRRFilter === 'all' ? 'is-active' : '') +
      '" data-rr-filter="all">All</button>' +
      '      <button type="button" class="segmented-btn ' +
      (state.minRRFilter === '2.0' ? 'is-active' : '') +
      '" data-rr-filter="2.0">1:2.0+</button>' +
      '      <button type="button" class="segmented-btn ' +
      (state.minRRFilter === '2.5' ? 'is-active' : '') +
      '" data-rr-filter="2.5">1:2.5+</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="toolbar-right">' +
      '    <button type="button" id="btn-toggle-all" class="btn btn-secondary btn-sm">' +
      (allVisibleSelected ? 'Deselect Visible' : 'Select All') +
      '</button>' +
      '  </div>' +
      '</div>' +
      '<div class="table-container">' +
      '  <table class="data-table">' +
      '    <thead>' +
      '      <tr>' +
      '        <th class="checkbox-cell">' +
      '          <input id="header-select-all" type="checkbox" class="custom-checkbox" aria-label="Select all visible stocks" ' +
      (allVisibleSelected ? 'checked' : '') +
      ' />' +
      '        </th>' +
      '        <th>Rank #</th>' +
      '        <th>Stock Name / Symbol</th>' +
      '        <th class="text-right">LTP / Close (&#8377;)</th>' +
      '        <th class="text-right">% Change</th>' +
      '        <th class="text-right">Volume</th>' +
      '        <th class="text-right">Target (&#8377;)</th>' +
      '        <th class="text-right">Stop Loss (&#8377;)</th>' +
      '        <th class="text-right">Risk-Reward</th>' +
      '        <th class="text-right">Est. Profit (&#8377;)</th>' +
      '      </tr>' +
      '    </thead>' +
      '    <tbody>' +
      rowsHtml +
      '    </tbody>' +
      '  </table>' +
      '</div>' +
      '<div class="table-footer-bar">' +
      '  <div class="selection-summary">' +
      '    <strong>' +
      selectedAllCount +
      '</strong> of ' +
      state.stocks.length +
      ' stocks selected for GTT staging' +
      '  </div>' +
      '  <div class="broker-actions-right">' +
      '    <button type="button" id="btn-back-upload" class="btn btn-ghost">&larr; Upload Different CSV</button>' +
      '    <button type="button" id="btn-to-capital" class="btn btn-primary" ' +
      (selectedAllCount === 0 ? 'disabled' : '') +
      '>Proceed to Capital Allocation &rarr;</button>' +
      '  </div>' +
      '</div>';

    var headerCheck = document.getElementById('header-select-all');
    if (headerCheck) {
      headerCheck.indeterminate = someVisibleSelected;
      headerCheck.addEventListener('change', function () {
        toggleVisibleStocks(filtered, this.checked);
      });
    }

    document.getElementById('btn-toggle-all').addEventListener('click', function () {
      toggleVisibleStocks(filtered, !allVisibleSelected);
    });

    var searchEl = document.getElementById('stock-search');
    searchEl.addEventListener('input', function () {
      state.filterQuery = this.value;
      saveState();
      renderRankedSelectionPage(root);
      var refocused = document.getElementById('stock-search');
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(refocused.value.length, refocused.value.length);
      }
    });

    var filterBtns = root.querySelectorAll('[data-rr-filter]');
    for (var f = 0; f < filterBtns.length; f++) {
      filterBtns[f].addEventListener('click', function () {
        state.minRRFilter = this.getAttribute('data-rr-filter');
        saveState();
        renderRankedSelectionPage(root);
      });
    }

    var rowEls = root.querySelectorAll('[data-stock-row]');
    for (var r = 0; r < rowEls.length; r++) {
      rowEls[r].addEventListener('click', function (e) {
        if (e.target && e.target.matches('input[type="checkbox"]')) return;
        var sym = this.getAttribute('data-stock-row');
        toggleSingleStock(sym);
      });
    }

    var checkEls = root.querySelectorAll('[data-stock-check]');
    for (var c = 0; c < checkEls.length; c++) {
      checkEls[c].addEventListener('change', function () {
        var sym = this.getAttribute('data-stock-check');
        toggleSingleStock(sym);
      });
    }

    document.getElementById('btn-back-upload').addEventListener('click', function () {
      navigateTo(4);
    });

    document.getElementById('btn-to-capital').addEventListener('click', function () {
      if (getSelectedStocks().length > 0) {
        navigateTo(6);
      }
    });

    function toggleSingleStock(symbol) {
      for (var i = 0; i < state.stocks.length; i++) {
        if (state.stocks[i].symbol === symbol) {
          state.stocks[i].selected = !state.stocks[i].selected;
          break;
        }
      }
      saveState();
      renderRankedSelectionPage(root);
    }

    function toggleVisibleStocks(visibleList, selectFlag) {
      var visibleSymbols = {};
      for (var i = 0; i < visibleList.length; i++) {
        visibleSymbols[visibleList[i].symbol] = true;
      }
      for (var j = 0; j < state.stocks.length; j++) {
        if (visibleSymbols[state.stocks[j].symbol]) {
          state.stocks[j].selected = selectFlag;
        }
      }
      saveState();
      renderRankedSelectionPage(root);
    }
  }

  /* ------------------------------------------------------------------------
     Page 6: Capital Allocation & GTT Order Confirmation View
     ------------------------------------------------------------------------ */

  function computeAllocationSnapshot() {
    var selected = getSelectedStocks();
    var totalCapital = Math.max(0, Number(state.capital) || 0);
    var count = selected.length;
    var equalShare = count > 0 ? Math.floor(totalCapital / count) : 0;

    var rows = [];
    var totalAssigned = 0;
    var totalDeployed = 0;
    var totalExpectedProfit = 0;
    var totalRisk = 0;
    var totalQty = 0;

    for (var i = 0; i < selected.length; i++) {
      var st = selected[i];
      var assigned =
        state.allocationMode === 'custom'
          ? Math.max(0, Number(state.customAllocations[st.symbol] != null ? state.customAllocations[st.symbol] : equalShare) || 0)
          : equalShare;

      var qty = st.ltp > 0 ? Math.floor(assigned / st.ltp) : 0;
      var deployed = Number((qty * st.ltp).toFixed(2));
      var expProfit = Number((qty * st.estimatedProfit).toFixed(2));
      var riskAmt = Number((qty * st.riskPerShare).toFixed(2));

      totalAssigned += assigned;
      totalDeployed += deployed;
      totalExpectedProfit += expProfit;
      totalRisk += riskAmt;
      totalQty += qty;

      rows.push({
        stock: st,
        assignedAmount: assigned,
        qty: qty,
        deployedAmount: deployed,
        expectedProfit: expProfit,
        riskAmount: riskAmt
      });
    }

    var remainingCash = Number((totalCapital - totalDeployed).toFixed(2));
    var overBudget = state.allocationMode === 'custom' && totalAssigned > totalCapital;

    return {
      totalCapital: totalCapital,
      totalAssigned: totalAssigned,
      totalDeployed: Number(totalDeployed.toFixed(2)),
      remainingCash: remainingCash,
      totalExpectedProfit: Number(totalExpectedProfit.toFixed(2)),
      totalRisk: Number(totalRisk.toFixed(2)),
      totalQty: totalQty,
      overBudget: overBudget,
      rows: rows
    };
  }

  function renderCapitalAllocationPage(root) {
    var selected = getSelectedStocks();
    if (selected.length === 0) {
      navigateTo(5);
      return;
    }

    var snap = computeAllocationSnapshot();
    var canSubmit = !snap.overBudget && snap.totalQty > 0;

    var rowsHtml = '';
    for (var i = 0; i < snap.rows.length; i++) {
      var row = snap.rows[i];
      var st = row.stock;
      var assignedCell =
        state.allocationMode === 'custom'
          ? '<input type="number" min="0" step="500" class="form-input inline-amount-input" data-custom-alloc="' +
            escapeHtml(st.symbol) +
            '" value="' +
            Math.round(row.assignedAmount) +
            '" aria-label="Assigned amount for ' +
            escapeHtml(st.symbol) +
            '" />'
          : '<span class="tabular-nums">' + formatINR(row.assignedAmount, 0) + '</span>';

      var chgClass = st.pctChange >= 0 ? 'text-positive' : 'text-negative';
      rowsHtml +=
        '<tr>' +
        '  <td><span class="rank-index">#' +
        st.rank +
        '</span></td>' +
        '  <td>' +
        '    <span class="stock-name-primary">' +
        escapeHtml(st.name) +
        '</span>' +
        '    <span class="stock-meta"><span class="stock-symbol">' +
        escapeHtml(st.symbol) +
        '</span> &middot; <span class="' +
        chgClass +
        '">' +
        formatPctChange(st.pctChange) +
        '</span> &middot; Vol ' +
        formatVolume(st.volume) +
        '</span>' +
        '  </td>' +
        '  <td class="text-right tabular-nums">' +
        formatINR(st.triggerPrice) +
        '</td>' +
        '  <td class="text-right tabular-nums text-positive">' +
        formatINR(st.targetPrice) +
        '</td>' +
        '  <td class="text-right tabular-nums text-negative">' +
        formatINR(st.stopLoss) +
        '</td>' +
        '  <td class="text-right">' +
        assignedCell +
        '</td>' +
        '  <td class="text-right tabular-nums"><strong>' +
        formatIndianNumber(row.qty) +
        '</strong></td>' +
        '  <td class="text-right tabular-nums">' +
        formatINR(row.deployedAmount) +
        '</td>' +
        '  <td class="text-right tabular-nums text-positive">+' +
        formatINR(row.expectedProfit) +
        '</td>' +
        '</tr>';
    }

    var warningHtml = getAllocationWarningHtml(snap);

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 6 of 7 &middot; Position Sizing &amp; OCO Brackets</p>' +
      '    <h1 class="page-title">Capital Allocation &amp; GTT Confirmation</h1>' +
      '    <p class="page-subtitle">Set your trading capital, verify integer share quantities (floor(Assigned / LTP)), and dispatch GTT orders.</p>' +
      '  </div>' +
      '</div>' +
      '<div class="capital-bar">' +
      '  <div class="capital-input-group">' +
      '    <label class="form-label" for="input-total-capital">' +
      '      <span>Total Available Capital (&#8377;)</span>' +
      '      <span id="capital-lakhs-hint" class="tabular-nums text-positive">' +
      formatLakhsCrores(snap.totalCapital) +
      '</span>' +
      '    </label>' +
      '    <input id="input-total-capital" type="number" min="1000" step="5000" class="form-input form-input-mono" value="' +
      Math.round(snap.totalCapital) +
      '" />' +
      '    <div class="capital-presets">' +
      '      <button type="button" class="preset-btn" data-cap-preset="50000">&#8377;50,000</button>' +
      '      <button type="button" class="preset-btn" data-cap-preset="100000">&#8377;1,00,000</button>' +
      '      <button type="button" class="preset-btn" data-cap-preset="250000">&#8377;2,50,000</button>' +
      '      <button type="button" class="preset-btn" data-cap-preset="500000">&#8377;5,00,000</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="allocation-mode-group">' +
      '    <span class="form-label">Allocation Strategy</span>' +
      '    <div class="segmented-control" role="group" aria-label="Allocation Mode">' +
      '      <button type="button" class="segmented-btn ' +
      (state.allocationMode === 'equal' ? 'is-active' : '') +
      '" data-alloc-mode="equal">Equal Allocation</button>' +
      '      <button type="button" class="segmented-btn ' +
      (state.allocationMode === 'custom' ? 'is-active' : '') +
      '" data-alloc-mode="custom">Custom Allocation</button>' +
      '    </div>' +
      '    <span class="form-hint">' +
      (state.allocationMode === 'equal'
        ? 'Divides capital equally across ' + selected.length + ' selected stocks.'
        : 'Edit rupee allocation per stock directly in the table below.') +
      '    </span>' +
      '  </div>' +
      '</div>' +
      '<div class="kpi-strip" id="alloc-kpi-strip">' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Available Capital</p>' +
      '    <p class="kpi-value" id="kpi-avail-cap">' +
      formatINR(snap.totalCapital, 0) +
      '</p>' +
      '    <p class="kpi-sub" id="kpi-avail-sub">' +
      formatLakhsCrores(snap.totalCapital) +
      '</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Total Allocated Capital</p>' +
      '    <p class="kpi-value" id="kpi-deployed-cap">' +
      formatINR(snap.totalDeployed) +
      '</p>' +
      '    <p class="kpi-sub" id="kpi-deployed-sub">' +
      formatIndianNumber(snap.totalQty) +
      ' total shares</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Remaining Cash</p>' +
      '    <p class="kpi-value ' +
      (snap.remainingCash < 0 ? 'text-negative' : 'text-amber') +
      '" id="kpi-rem-cash">' +
      formatINR(snap.remainingCash) +
      '</p>' +
      '    <p class="kpi-sub" id="kpi-rem-sub">Unallocated / fractional residue</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Projected Target Profit</p>' +
      '    <p class="kpi-value text-positive" id="kpi-exp-profit">+' +
      formatINR(snap.totalExpectedProfit) +
      '</p>' +
      '    <p class="kpi-sub" id="kpi-exp-sub">If all targets trigger</p>' +
      '  </div>' +
      '</div>' +
      '<div class="table-container">' +
      '  <table class="data-table">' +
      '    <thead>' +
      '      <tr>' +
      '        <th>Rank #</th>' +
      '        <th>Stock Name / Symbol</th>' +
      '        <th class="text-right">LTP / Trigger (&#8377;)</th>' +
      '        <th class="text-right">Target (&#8377;)</th>' +
      '        <th class="text-right">Stop Loss (&#8377;)</th>' +
      '        <th class="text-right">Assigned Amount (&#8377;)</th>' +
      '        <th class="text-right">Qty</th>' +
      '        <th class="text-right">Deployed (&#8377;)</th>' +
      '        <th class="text-right">Est. Profit (&#8377;)</th>' +
      '      </tr>' +
      '    </thead>' +
      '    <tbody id="alloc-table-body">' +
      rowsHtml +
      '    </tbody>' +
      '  </table>' +
      '</div>' +
      '<div id="alloc-warning-region">' +
      warningHtml +
      '</div>' +
      '<div class="table-footer-bar">' +
      '  <div class="selection-summary">' +
      '    Ready to place <strong>' +
      snap.rows.filter(function (r) {
        return r.qty > 0;
      }).length +
      '</strong> GTT bracket orders' +
      '  </div>' +
      '  <div class="broker-actions-right">' +
      '    <button type="button" id="btn-back-select" class="btn btn-ghost">&larr; Edit Selection</button>' +
      '    <button type="button" id="btn-confirm-gtt" class="btn btn-success btn-lg" ' +
      (canSubmit ? '' : 'disabled') +
      '>Confirm &amp; Place GTT Orders</button>' +
      '  </div>' +
      '</div>';

    function getAllocationWarningHtml(currentSnap) {
      if (currentSnap.overBudget) {
        return (
          '<div class="form-error form-error-row" role="alert">' +
          '  <span>Custom allocated total (' +
          formatINR(currentSnap.totalAssigned, 0) +
          ') exceeds Available Capital (' +
          formatINR(currentSnap.totalCapital, 0) +
          ').</span>' +
          '  <button type="button" id="btn-autobalance" class="btn btn-secondary btn-sm">Auto-Balance Equally</button>' +
          '</div>'
        );
      }
      if (currentSnap.totalQty === 0) {
        return (
          '<div class="form-error" role="alert">' +
          '  Available capital is too low to purchase at least 1 share of any selected stock.' +
          '</div>'
        );
      }
      return '';
    }

    function wireAutoBalance() {
      var autoBalBtn = document.getElementById('btn-autobalance');
      if (autoBalBtn) {
        autoBalBtn.addEventListener('click', function () {
          var equalPer = Math.floor(state.capital / selected.length);
          for (var i = 0; i < selected.length; i++) {
            state.customAllocations[selected[i].symbol] = equalPer;
          }
          saveState();
          renderCapitalAllocationPage(root);
        });
      }
    }

    var capInput = document.getElementById('input-total-capital');
    capInput.addEventListener('input', function () {
      var val = parseFloat(this.value);
      state.capital = isNaN(val) || val < 0 ? 0 : val;
      saveState();
      updateCapitalDynamicUI();
    });

    var presetBtns = root.querySelectorAll('[data-cap-preset]');
    for (var p = 0; p < presetBtns.length; p++) {
      presetBtns[p].addEventListener('click', function () {
        state.capital = Number(this.getAttribute('data-cap-preset'));
        saveState();
        renderCapitalAllocationPage(root);
      });
    }

    var modeBtns = root.querySelectorAll('[data-alloc-mode]');
    for (var m = 0; m < modeBtns.length; m++) {
      modeBtns[m].addEventListener('click', function () {
        var nextMode = this.getAttribute('data-alloc-mode');
        if (nextMode === state.allocationMode) return;
        if (nextMode === 'custom') {
          var equalPer = Math.floor(state.capital / selected.length);
          for (var i = 0; i < selected.length; i++) {
            var sym = selected[i].symbol;
            if (state.customAllocations[sym] == null) {
              state.customAllocations[sym] = equalPer;
            }
          }
        }
        state.allocationMode = nextMode;
        saveState();
        renderCapitalAllocationPage(root);
      });
    }

    var customInputs = root.querySelectorAll('[data-custom-alloc]');
    for (var k = 0; k < customInputs.length; k++) {
      customInputs[k].addEventListener('input', function () {
        var sym = this.getAttribute('data-custom-alloc');
        var v = parseFloat(this.value);
        state.customAllocations[sym] = isNaN(v) || v < 0 ? 0 : v;
        saveState();
        updateCapitalDynamicUI();
      });
    }

    wireAutoBalance();

    document.getElementById('btn-back-select').addEventListener('click', function () {
      navigateTo(5);
    });

    document.getElementById('btn-confirm-gtt').addEventListener('click', function () {
      executeGttPlacement();
    });

    function updateCapitalDynamicUI() {
      var nextSnap = computeAllocationSnapshot();
      document.getElementById('capital-lakhs-hint').textContent = formatLakhsCrores(nextSnap.totalCapital);
      document.getElementById('kpi-avail-cap').textContent = formatINR(nextSnap.totalCapital, 0);
      document.getElementById('kpi-avail-sub').textContent = formatLakhsCrores(nextSnap.totalCapital);
      document.getElementById('kpi-deployed-cap').textContent = formatINR(nextSnap.totalDeployed);
      document.getElementById('kpi-deployed-sub').textContent = formatIndianNumber(nextSnap.totalQty) + ' total shares';

      var remEl = document.getElementById('kpi-rem-cash');
      remEl.textContent = formatINR(nextSnap.remainingCash);
      remEl.className = 'kpi-value ' + (nextSnap.remainingCash < 0 ? 'text-negative' : 'text-amber');
      document.getElementById('kpi-exp-profit').textContent = '+' + formatINR(nextSnap.totalExpectedProfit);

      var tbody = document.getElementById('alloc-table-body');
      var trs = tbody.querySelectorAll('tr');
      for (var i = 0; i < nextSnap.rows.length; i++) {
        var r = nextSnap.rows[i];
        var cells = trs[i].querySelectorAll('td');
        if (state.allocationMode === 'equal') {
          cells[5].innerHTML = '<span class="tabular-nums">' + formatINR(r.assignedAmount, 0) + '</span>';
        }
        cells[6].innerHTML = '<strong>' + formatIndianNumber(r.qty) + '</strong>';
        cells[7].textContent = formatINR(r.deployedAmount);
        cells[8].textContent = '+' + formatINR(r.expectedProfit);
      }

      var warningRegion = document.getElementById('alloc-warning-region');
      if (warningRegion) {
        warningRegion.innerHTML = getAllocationWarningHtml(nextSnap);
        wireAutoBalance();
      }

      var confirmBtn = document.getElementById('btn-confirm-gtt');
      var eligibleCount = nextSnap.rows.filter(function (r) {
        return r.qty > 0;
      }).length;
      confirmBtn.disabled = nextSnap.overBudget || nextSnap.totalQty === 0;
      var summaryEl = root.querySelector('.table-footer-bar .selection-summary');
      if (summaryEl) {
        summaryEl.innerHTML = 'Ready to place <strong>' + eligibleCount + '</strong> GTT bracket orders';
      }
    }
  }

  function executeGttPlacement() {
    var snap = computeAllocationSnapshot();
    var activeRows = snap.rows.filter(function (r) {
      return r.qty > 0;
    });

    if (snap.overBudget || activeRows.length === 0) {
      showToast('Please verify capital allocation before placing orders.', 'error');
      return;
    }

    openModal(
      '<div class="modal-loading-body">' +
        '  <div class="spinner spinner-lg" aria-hidden="true"></div>' +
        '  <h2 id="modal-title" class="modal-title">Placing GTT Orders on NSE</h2>' +
        '  <p class="modal-body" id="gtt-modal-status">Staging Buy Trigger &amp; OCO Target/Stop-Loss legs for ' +
        activeRows.length +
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

    window.setTimeout(function () {
      var nowIso = new Date().toLocaleString('en-IN');
      var orders = [];

      for (var i = 0; i < activeRows.length; i++) {
        var r = activeRows[i];
        var st = r.stock;
        var orderId = 'GTT-' + String(Math.floor(10000000 + Math.random() * 89999999));
        orders.push({
          orderId: orderId,
          symbol: st.symbol,
          name: st.name,
          rank: st.rank,
          qty: r.qty,
          ltp: st.ltp,
          pctChange: st.pctChange || 0,
          volume: st.volume || 0,
          triggerPrice: st.triggerPrice,
          targetPrice: st.targetPrice,
          stopLoss: st.stopLoss,
          allocatedAmount: r.deployedAmount,
          expectedProfit: r.expectedProfit,
          riskAmount: r.riskAmount,
          riskRewardRatio: st.riskRewardRatio,
          status: 'GTT Active',
          placedAt: nowIso
        });
      }

      state.placedOrders = orders;
      state.workflowCompleted = true;
      state.completedAt = nowIso;
      state.currentPage = 7;
      saveState();

      closeModal();
      renderApp();
      showToast(orders.length + ' GTT orders placed and locked to session.', 'success');
    }, 1450);
  }

  /* ------------------------------------------------------------------------
     Page 7: Final Trading Stock List & Summary View
     ------------------------------------------------------------------------ */

  function renderFinalSummaryPage(root) {
    var orders = state.placedOrders || [];
    if (orders.length === 0) {
      state.workflowCompleted = false;
      state.currentPage = 4;
      saveState();
      renderApp();
      return;
    }

    var totalDeployed = 0;
    var totalExpectedProfit = 0;
    var totalRisk = 0;
    var totalQty = 0;

    for (var i = 0; i < orders.length; i++) {
      totalDeployed += Number(orders[i].allocatedAmount) || 0;
      totalExpectedProfit += Number(orders[i].expectedProfit) || 0;
      totalRisk += Number(orders[i].riskAmount) || 0;
      totalQty += Number(orders[i].qty) || 0;
    }

    var overallRR = totalRisk > 0 ? totalExpectedProfit / totalRisk : 0;
    var upsidePct = totalDeployed > 0 ? (totalExpectedProfit / totalDeployed) * 100 : 0;
    var capitalUtilPct = state.capital > 0 ? (totalDeployed / state.capital) * 100 : 100;

    var rowsHtml = '';
    for (var j = 0; j < orders.length; j++) {
      var ord = orders[j];
      var ordChgClass = (Number(ord.pctChange) || 0) >= 0 ? 'text-positive' : 'text-negative';
      rowsHtml +=
        '<tr>' +
        '  <td><span class="rank-index">#' +
        ord.rank +
        '</span></td>' +
        '  <td>' +
        '    <span class="stock-name-primary">' +
        escapeHtml(ord.name) +
        '</span>' +
        '    <span class="stock-meta"><span class="stock-symbol">' +
        escapeHtml(ord.symbol) +
        '</span> &middot; ' +
        escapeHtml(ord.orderId) +
        '</span>' +
        '  </td>' +
        '  <td class="text-right tabular-nums ' +
        ordChgClass +
        '">' +
        formatPctChange(ord.pctChange) +
        '<span class="stock-meta">Vol ' +
        formatVolume(ord.volume) +
        '</span></td>' +
        '  <td class="text-right tabular-nums"><strong>' +
        formatIndianNumber(ord.qty) +
        '</strong></td>' +
        '  <td class="text-right tabular-nums">' +
        formatINR(ord.triggerPrice) +
        '</td>' +
        '  <td class="text-right tabular-nums text-positive">' +
        formatINR(ord.targetPrice) +
        '</td>' +
        '  <td class="text-right tabular-nums text-negative">' +
        formatINR(ord.stopLoss) +
        '</td>' +
        '  <td class="text-right tabular-nums">' +
        formatINR(ord.allocatedAmount) +
        '</td>' +
        '  <td class="text-right">' +
        '    <span class="status-badge status-badge-active">&#10003; ' +
        escapeHtml(ord.status) +
        '</span>' +
        '  </td>' +
        '</tr>';
    }

    root.innerHTML =
      '<div class="page-header">' +
      '  <div>' +
      '    <p class="page-kicker">Step 7 of 7 &middot; Active NSE GTT Portfolio &middot; Placed ' +
      escapeHtml(state.completedAt || '') +
      '</p>' +
      '    <h1 class="page-title">Final Trading Stock List &amp; Summary</h1>' +
      '    <p class="page-subtitle">Your Good Till Triggered orders are active. Reloading this browser tab will always return directly to this summary.</p>' +
      '  </div>' +
      '  <div class="page-header-meta">' +
      '    <button type="button" id="btn-export-gtt" class="btn btn-secondary">Export Orders CSV</button>' +
      '    <button type="button" id="btn-reset-session" class="btn btn-danger">Reset / Start New Trading Session</button>' +
      '  </div>' +
      '</div>' +
      '<div class="kpi-strip">' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Total GTT Orders Placed</p>' +
      '    <p class="kpi-value">' +
      orders.length +
      '</p>' +
      '    <p class="kpi-sub">' +
      formatIndianNumber(totalQty) +
      ' total shares &middot; GTT Active</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Total Capital Deployed</p>' +
      '    <p class="kpi-value">' +
      formatINR(totalDeployed) +
      '</p>' +
      '    <p class="kpi-sub">' +
      formatLakhsCrores(totalDeployed) +
      ' &middot; ' +
      capitalUtilPct.toFixed(1) +
      '% of capital</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Expected Total Profit</p>' +
      '    <p class="kpi-value text-positive">+' +
      formatINR(totalExpectedProfit) +
      '</p>' +
      '    <p class="kpi-sub">+' +
      upsidePct.toFixed(2) +
      '% target upside</p>' +
      '  </div>' +
      '  <div class="kpi-cell">' +
      '    <p class="kpi-label">Overall Risk-Reward Ratio</p>' +
      '    <p class="kpi-value">1:' +
      overallRR.toFixed(2) +
      '</p>' +
      '    <p class="kpi-sub">Max risk ' +
      formatINR(totalRisk) +
      '</p>' +
      '  </div>' +
      '</div>' +
      '<div class="table-container">' +
      '  <table class="data-table">' +
      '    <thead>' +
      '      <tr>' +
      '        <th>Rank #</th>' +
      '        <th>Stock Name / Symbol</th>' +
      '        <th class="text-right">% Chg / Vol</th>' +
      '        <th class="text-right">Qty</th>' +
      '        <th class="text-right">Buy Trigger / LTP (&#8377;)</th>' +
      '        <th class="text-right">Target GTT (&#8377;)</th>' +
      '        <th class="text-right">Stop Loss GTT (&#8377;)</th>' +
      '        <th class="text-right">Allocated Amount (&#8377;)</th>' +
      '        <th class="text-right">Order Status</th>' +
      '      </tr>' +
      '    </thead>' +
      '    <tbody>' +
      rowsHtml +
      '    </tbody>' +
      '  </table>' +
      '</div>';

    document.getElementById('btn-export-gtt').addEventListener('click', function () {
      var csvLines = ['OrderID,Rank,StockName,Symbol,PctChange,Volume,Qty,BuyTriggerLTPINR,TargetGTTINR,StopLossGTTINR,AllocatedAmountINR,ExpectedProfitINR,Status'];
      for (var i = 0; i < orders.length; i++) {
        var o = orders[i];
        csvLines.push(
          [
            o.orderId,
            o.rank,
            '"' + o.name.replace(/"/g, '""') + '"',
            o.symbol,
            o.pctChange || 0,
            o.volume || 0,
            o.qty,
            o.triggerPrice,
            o.targetPrice,
            o.stopLoss,
            o.allocatedAmount,
            o.expectedProfit,
            o.status
          ].join(',')
        );
      }
      var blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'active_gtt_orders_summary.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Exported active GTT orders CSV.', 'success');
    });

    document.getElementById('btn-reset-session').addEventListener('click', promptResetSessionModal);
  }

  function promptResetSessionModal() {
    openModal(
      '<h2 id="modal-title" class="modal-title">Reset Trading Session?</h2>' +
        '<p class="modal-body">' +
        '  Clearing your session removes the saved active GTT summary from browser storage so you can start a new trading workflow.' +
        '</p>' +
        '<div class="modal-actions">' +
        '  <button type="button" id="modal-cancel-reset" class="btn btn-ghost">Cancel</button>' +
        (state.isLoggedIn
          ? '<button type="button" id="modal-new-csv" class="btn btn-secondary">Upload New CSV (Step 4)</button>'
          : '') +
        '  <button type="button" id="modal-full-reset" class="btn btn-danger">Clear Storage &amp; Restart</button>' +
        '</div>',
      false
    );

    document.getElementById('modal-cancel-reset').addEventListener('click', closeModal);
    var newCsvBtn = document.getElementById('modal-new-csv');
    if (newCsvBtn) {
      newCsvBtn.addEventListener('click', resetToCsvUpload);
    }
    document.getElementById('modal-full-reset').addEventListener('click', clearSessionAndReset);
  }

  /* ------------------------------------------------------------------------
     Main View Router & Boot
     ------------------------------------------------------------------------ */

  function renderApp() {
    renderTopbar();
    var viewport = document.getElementById('main-viewport');
    if (!viewport) return;

    if (state.workflowCompleted && state.placedOrders.length > 0) {
      state.currentPage = 7;
      renderFinalSummaryPage(viewport);
      return;
    }

    if (!state.isLoggedIn || state.currentPage === 1) {
      renderLoginPage(viewport);
      return;
    }

    switch (state.currentPage) {
      case 2:
        renderDataBridgePage(viewport);
        break;
      case 3:
        renderExecutionConnectPage(viewport);
        break;
      case 4:
        renderUploadCsvPage(viewport);
        break;
      case 5:
        renderRankedSelectionPage(viewport);
        break;
      case 6:
        renderCapitalAllocationPage(viewport);
        break;
      case 7:
        renderFinalSummaryPage(viewport);
        break;
      default:
        renderDataBridgePage(viewport);
        break;
    }
  }

  function init() {
    var topbarReset = document.getElementById('btn-topbar-reset');
    if (topbarReset) {
      topbarReset.addEventListener('click', promptResetSessionModal);
    }

    var modalBackdrop = document.getElementById('modal-backdrop');
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', function (e) {
        if (e.target === modalBackdrop && modalBackdrop.dataset.locked !== '1') {
          closeModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalBackdrop && !modalBackdrop.classList.contains('is-hidden')) {
        if (modalBackdrop.dataset.locked !== '1') {
          closeModal();
        }
      }
    });

    renderApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
