/*!
 * vto-modal.js — Virtual Try-On Modal
 * Production-ready · Zero dependencies (MediaPipe via CDN) · Shopify Asset-ready
 * @version 1.0.0
 */
(function (window, document) {
  'use strict';

  /* ==========================================================================
     CONFIGURATION — update endpoints before deploying
     ========================================================================== */

  /** @type {Readonly<Object>} */
  const CONFIG = Object.freeze({
    endpoints: {
      upload:      'https://YOUR_N8N_HOST/webhook/vto-upload',
      imageStatus: 'https://YOUR_N8N_HOST/webhook/vto-image-status',
      videoStatus: 'https://YOUR_N8N_HOST/webhook/vto-video-status',
    },
    polling: {
      imageIntervalMs:  3000,
      videoIntervalMs:  5000,
      maxImageAttempts: 40,   // ~2 min total
      maxVideoAttempts: 60,   // ~5 min total
    },
    retry: {
      maxAttempts: 3,
      baseDelayMs: 500,       // doubles each attempt: 500 -> 1000 -> 2000
    },
    network: {
      timeoutMs: 15000,
    },
    upload: {
      maxBytes:     10 * 1024 * 1024,
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    mediaPipe: {
      scriptUrl:              'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/pose.js',
      modelPath:              'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/',
      minDetectionConfidence: 0.65,
      minTrackingConfidence:  0.5,
      minVisibleLandmarks:    15,
    },
    dom: {
      overlayId: 'vto-overlay',
      triggerId: 'vto-trigger-btn',
      styleId:   'vto-styles',
    },
  });

  /* ==========================================================================
     STATE MACHINE
     ========================================================================== */

  const STATE = Object.freeze({
    IDLE:          'idle',
    OPEN:          'open',
    VALIDATING:    'validating',
    UPLOADING:     'uploading',
    POLLING_IMAGE: 'polling_image',
    POLLING_VIDEO: 'polling_video',
    COMPLETE:      'complete',
    ERROR:         'error',
  });

  /** @type {Record<string, string[]>} */
  const ALLOWED_TRANSITIONS = {
    [STATE.IDLE]:          [STATE.OPEN],
    [STATE.OPEN]:          [STATE.VALIDATING, STATE.IDLE, STATE.ERROR],
    [STATE.VALIDATING]:    [STATE.UPLOADING, STATE.OPEN, STATE.ERROR],
    [STATE.UPLOADING]:     [STATE.POLLING_IMAGE, STATE.ERROR],
    [STATE.POLLING_IMAGE]: [STATE.POLLING_VIDEO, STATE.ERROR],
    [STATE.POLLING_VIDEO]: [STATE.COMPLETE, STATE.ERROR],
    [STATE.COMPLETE]:      [STATE.OPEN, STATE.IDLE],
    [STATE.ERROR]:         [STATE.OPEN, STATE.IDLE],
  };

  const store = {
    state:    STATE.IDLE,
    jobId:    null,
    file:     null,
    poseData: null,
    imageUrl: null,
    videoUrl: null,
    productId: null,
  };

  /**
   * Advance the state machine and sync the UI.
   * @param {string} next
   * @param {Object} [payload={}]
   */
  function transition(next, payload = {}) {
    const permitted = ALLOWED_TRANSITIONS[store.state];
    if (!permitted || !permitted.includes(next)) return;
    store.state = next;
    if (payload.jobId     !== undefined) store.jobId     = payload.jobId;
    if (payload.file      !== undefined) store.file      = payload.file;
    if (payload.poseData  !== undefined) store.poseData  = payload.poseData;
    if (payload.imageUrl  !== undefined) store.imageUrl  = payload.imageUrl;
    if (payload.videoUrl  !== undefined) store.videoUrl  = payload.videoUrl;
    if (payload.productId !== undefined) store.productId = payload.productId;
    renderState(next, payload);
  }

  /* ==========================================================================
     CLEANUP REGISTRY — explicit memory management
     ========================================================================== */

  const _reg = {
    /** @type {Array<{target:EventTarget, type:string, fn:Function, opts:any}>} */
    listeners:  [],
    /** @type {number[]} */
    timers:     [],
    /** @type {AbortController[]} */
    aborts:     [],
    /** @type {string[]} */
    objectUrls: [],
    /** @type {any|null} */
    pose:       null,
  };

  /**
   * Attach an event listener and register it for cleanup.
   * @param {EventTarget} target
   * @param {string} type
   * @param {Function} fn
   * @param {boolean|AddEventListenerOptions} [opts]
   */
  function addListener(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    _reg.listeners.push({ target, type, fn, opts });
  }

  /** @param {number} id */
  function registerTimer(id) { _reg.timers.push(id); }

  /** @param {AbortController} ctrl */
  function registerAbort(ctrl) { _reg.aborts.push(ctrl); }

  /** @param {string} url */
  function registerObjectUrl(url) { _reg.objectUrls.push(url); }

  /**
   * Tear down all registered resources. Must be called on every modal close.
   */
  function cleanup() {
    _reg.listeners.forEach(({ target, type, fn, opts }) => {
      try { target.removeEventListener(type, fn, opts); } catch (_) {}
    });
    _reg.listeners.length = 0;

    _reg.timers.forEach(id => clearInterval(id));
    _reg.timers.length = 0;

    _reg.aborts.forEach(c => { try { c.abort(); } catch (_) {} });
    _reg.aborts.length = 0;

    _reg.objectUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (_) {} });
    _reg.objectUrls.length = 0;

    if (_reg.pose) {
      try { _reg.pose.close(); } catch (_) {}
      _reg.pose = null;
    }
  }

  /* ==========================================================================
     SECURITY UTILITIES
     ========================================================================== */

  /**
   * Length-bound string coercion for safe textContent assignment.
   * @param {unknown} val
   * @returns {string}
   */
  function sanitizeText(val) {
    if (val === null || val === undefined) return '';
    return String(val).slice(0, 500);
  }

  /**
   * Verify a value is a well-formed HTTPS URL before assigning to src.
   * @param {unknown} url
   * @returns {boolean}
   */
  function isHttpsUrl(url) {
    if (typeof url !== 'string' || !url.length) return false;
    try { return new URL(url).protocol === 'https:'; } catch (_) { return false; }
  }

  /**
   * Client-side file validation before any processing begins.
   * @param {File} file
   * @returns {{ ok: boolean, reason?: string }}
   */
  function validateFile(file) {
    if (!file) return { ok: false, reason: 'No file selected.' };
    if (!CONFIG.upload.allowedTypes.includes(file.type))
      return { ok: false, reason: 'Please upload a JPEG, PNG, or WebP image.' };
    if (file.size > CONFIG.upload.maxBytes)
      return { ok: false, reason: 'Image must be 10 MB or smaller.' };
    return { ok: true };
  }

  /**
   * Structural validation of n8n webhook responses before DOM use.
   * @param {unknown} data
   * @param {'upload'|'status'} shape
   * @returns {boolean}
   */
  function validateWebhookResponse(data, shape) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    if (shape === 'upload') return typeof data.jobId === 'string' && data.jobId.length > 0;
    if (shape === 'status') return typeof data.status === 'string' && data.status.length > 0;
    return false;
  }

  /* ==========================================================================
     CSS INJECTION — all rules scoped under #vto-overlay
     ========================================================================== */

  function injectStyles() {
    if (document.getElementById(CONFIG.dom.styleId)) return;

    const css = `
/* ── VTO Scoped Reset ──────────────────────────────────────── */
#vto-overlay,#vto-overlay *,
#vto-overlay *::before,#vto-overlay *::after{
  box-sizing:border-box;margin:0;padding:0;
}

/* ── Overlay ───────────────────────────────────────────────── */
#vto-overlay{
  position:fixed;inset:0;z-index:2147483647;
  background:rgba(0,0,0,.62);
  display:flex;align-items:center;justify-content:center;padding:16px;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased;
  opacity:0;transition:opacity .22s ease;will-change:opacity;
}
#vto-overlay.vto-visible{opacity:1;}

/* ── Dialog ────────────────────────────────────────────────── */
#vto-dialog{
  position:relative;background:#fff;border-radius:18px;
  width:100%;max-width:540px;max-height:92dvh;
  overflow-y:auto;overflow-x:hidden;padding:34px;
  box-shadow:0 24px 64px rgba(0,0,0,.22),0 4px 14px rgba(0,0,0,.08);
  transform:translateY(22px) scale(.97);
  transition:transform .3s cubic-bezier(.34,1.5,.64,1);
  scrollbar-width:thin;scrollbar-color:#d1d5db transparent;
}
#vto-overlay.vto-visible #vto-dialog{transform:translateY(0) scale(1);}
#vto-dialog::-webkit-scrollbar{width:5px;}
#vto-dialog::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:3px;}

/* ── Close button ──────────────────────────────────────────── */
#vto-close{
  position:absolute;top:14px;right:14px;
  width:34px;height:34px;border:none;background:#f3f4f6;border-radius:50%;
  cursor:pointer;display:flex;align-items:center;justify-content:center;
  color:#4b5563;font-size:15px;line-height:1;
  transition:background .15s,color .15s;
}
#vto-close:hover{background:#e5e7eb;color:#111827;}
#vto-close:focus-visible{outline:2px solid #6366f1;outline-offset:2px;}

/* ── Header ────────────────────────────────────────────────── */
#vto-overlay .vto-header{margin-bottom:24px;padding-right:48px;}
#vto-overlay .vto-title{font-size:20px;font-weight:700;color:#111827;line-height:1.3;}
#vto-overlay .vto-sub{font-size:13.5px;color:#6b7280;margin-top:5px;line-height:1.55;}

/* ── Drop zone ─────────────────────────────────────────────── */
#vto-drop-zone{
  position:relative;border:2px dashed #d1d5db;border-radius:14px;
  padding:28px 16px;text-align:center;cursor:pointer;
  transition:border-color .18s,background .18s;
  display:flex;flex-direction:column;align-items:center;gap:8px;
  min-height:130px;justify-content:center;
}
#vto-drop-zone:hover,#vto-drop-zone.vto-drag{border-color:#6366f1;background:#f5f3ff;}
#vto-drop-zone.vto-filed{border-color:#10b981;background:#f0fdf4;}
#vto-file-in{
  position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;
}
.vto-dz-icon{font-size:36px;pointer-events:none;line-height:1;}
.vto-dz-label{font-size:14px;color:#374151;font-weight:500;pointer-events:none;}
.vto-dz-hint{font-size:12px;color:#9ca3af;pointer-events:none;}

/* ── Preview ───────────────────────────────────────────────── */
#vto-preview{
  width:100%;max-height:220px;object-fit:contain;
  border-radius:10px;margin-top:14px;display:none;
}

/* ── Pose badge ────────────────────────────────────────────── */
#vto-pose-badge{
  display:none;align-items:center;gap:8px;
  padding:9px 13px;border-radius:8px;
  font-size:13px;font-weight:500;margin-top:12px;
}
#vto-pose-badge.vto-show{display:flex;}
#vto-pose-badge.vto-ok  {background:#f0fdf4;color:#059669;border:1px solid #6ee7b7;}
#vto-pose-badge.vto-warn{background:#fffbeb;color:#b45309;border:1px solid #fde68a;}
#vto-pose-badge.vto-bad {background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;}

/* ── Submit ────────────────────────────────────────────────── */
#vto-submit{
  display:block;width:100%;margin-top:18px;
  padding:13px;background:#111827;color:#fff;
  border:none;border-radius:10px;
  font-size:14.5px;font-weight:600;cursor:pointer;letter-spacing:.015em;
  transition:background .15s,transform .1s,opacity .15s;
}
#vto-submit:hover:not(:disabled){background:#1f2937;}
#vto-submit:active:not(:disabled){transform:scale(.98);}
#vto-submit:disabled{opacity:.42;cursor:not-allowed;}
#vto-submit:focus-visible{outline:2px solid #6366f1;outline-offset:3px;}

/* ── Status panel ──────────────────────────────────────────── */
#vto-status{
  display:none;flex-direction:column;
  align-items:center;gap:18px;padding:20px 0;text-align:center;
}
#vto-status.vto-show{display:flex;}

.vto-spinner{
  width:46px;height:46px;
  border:4px solid #e5e7eb;border-top-color:#6366f1;
  border-radius:50%;animation:vto-spin .75s linear infinite;flex-shrink:0;
}
@keyframes vto-spin{to{transform:rotate(360deg);}}

#vto-status-msg{font-size:14.5px;font-weight:500;color:#374151;}

.vto-steps{display:flex;flex-direction:column;gap:8px;width:100%;max-width:300px;}
.vto-step{
  display:flex;align-items:center;gap:10px;
  font-size:13.5px;color:#9ca3af;
  padding:9px 12px;border-radius:8px;background:#f9fafb;
  transition:color .2s,background .2s;
}
.vto-step.vto-active{color:#4f46e5;background:#eef2ff;font-weight:600;}
.vto-step.vto-done  {color:#059669;background:#f0fdf4;font-weight:500;}
.vto-step-ic{font-size:16px;min-width:20px;text-align:center;flex-shrink:0;}

/* ── Results ───────────────────────────────────────────────── */
#vto-results{display:none;}
#vto-results.vto-show{display:block;}
#vto-res-img{width:100%;border-radius:12px;display:block;margin-bottom:14px;}
#vto-res-vid{width:100%;border-radius:12px;display:none;margin-bottom:14px;}
#vto-res-vid.vto-show{display:block;}
.vto-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;}
.vto-actions button{
  flex:1;min-width:110px;padding:11px 12px;
  border-radius:8px;font-size:13.5px;font-weight:500;
  cursor:pointer;border:none;transition:background .15s,transform .1s;
}
.vto-actions button:active{transform:scale(.97);}
.vto-actions button:focus-visible{outline:2px solid #6366f1;outline-offset:2px;}
.vto-btn-dark {background:#111827;color:#fff;}
.vto-btn-dark:hover{background:#1f2937;}
.vto-btn-ghost{background:#f3f4f6;color:#374151;border:1px solid #e5e7eb !important;}
.vto-btn-ghost:hover{background:#e5e7eb;}

/* ── Error ─────────────────────────────────────────────────── */
#vto-err{
  display:none;padding:14px 16px;
  background:#fef2f2;border:1px solid #fecaca;border-radius:10px;
  color:#b91c1c;font-size:13.5px;line-height:1.55;margin-top:14px;
}
#vto-err.vto-show{display:block;}
#vto-err strong{display:block;font-size:14.5px;margin-bottom:3px;}
#vto-err-retry-btn{
  display:inline-block;margin-top:10px;padding:7px 14px;
  background:#fee2e2;border:none;border-radius:6px;
  color:#b91c1c;font-size:13px;font-weight:600;cursor:pointer;
  transition:background .15s;
}
#vto-err-retry-btn:hover{background:#fecaca;}

/* ── Responsive ────────────────────────────────────────────── */
@media(max-width:480px){
  #vto-dialog{padding:22px 16px;border-radius:14px;}
  #vto-overlay .vto-title{font-size:18px;}
  #vto-drop-zone{min-height:110px;}
}
    `;

    const styleEl = document.createElement('style');
    styleEl.id = CONFIG.dom.styleId;
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }

  /* ==========================================================================
     DOM CONSTRUCTION
     ========================================================================== */

  /**
   * Build the full modal overlay element with static inner HTML.
   * No user data is interpolated at build time — DOM mutations happen separately.
   * @returns {HTMLElement}
   */
  function buildModal() {
    const overlay = document.createElement('div');
    overlay.id = CONFIG.dom.overlayId;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'vto-title-el');
    overlay.setAttribute('aria-describedby', 'vto-sub-el');

    overlay.innerHTML = `
<div id="vto-dialog" tabindex="-1">

  <button id="vto-close" type="button" aria-label="Close virtual try-on">&#x2715;</button>

  <div class="vto-header">
    <h2 id="vto-title-el" class="vto-title">Virtual Try&#8209;On</h2>
    <p  id="vto-sub-el"   class="vto-sub">
      Upload a clear, full-body photo. Your pose is validated locally in your
      browser — nothing is sent until it passes.
    </p>
  </div>

  <!-- ── Upload panel ───────────────────────────────────── -->
  <div id="vto-upload-panel">
    <div id="vto-drop-zone"
         role="button" tabindex="0"
         aria-label="Photo upload area — click or drag and drop an image">
      <input id="vto-file-in" type="file"
             accept="image/jpeg,image/png,image/webp"
             aria-hidden="true" tabindex="-1" />
      <span class="vto-dz-icon"  aria-hidden="true">&#128247;</span>
      <span class="vto-dz-label">Click to browse or drag &amp; drop</span>
      <span class="vto-dz-hint">JPEG &middot; PNG &middot; WebP &nbsp;&ndash;&nbsp; max 10 MB</span>
    </div>
    <img id="vto-preview" alt="Preview of your selected photo" />
    <div id="vto-pose-badge" role="status" aria-live="polite" aria-atomic="true"></div>
    <button id="vto-submit" type="button" disabled aria-disabled="true">
      Try This On Me
    </button>
  </div>

  <!-- ── Processing / status ────────────────────────────── -->
  <div id="vto-status" role="status" aria-live="polite" aria-atomic="false">
    <div class="vto-spinner" aria-hidden="true"></div>
    <p id="vto-status-msg"></p>
    <div class="vto-steps" role="list" aria-label="Progress steps">
      <div class="vto-step" id="vto-s-validate" role="listitem">
        <span class="vto-step-ic" aria-hidden="true">&#128269;</span>Validating body pose
      </div>
      <div class="vto-step" id="vto-s-upload" role="listitem">
        <span class="vto-step-ic" aria-hidden="true">&#9729;&#65039;</span>Uploading securely
      </div>
      <div class="vto-step" id="vto-s-image" role="listitem">
        <span class="vto-step-ic" aria-hidden="true">&#128444;&#65039;</span>Generating try-on image
      </div>
      <div class="vto-step" id="vto-s-video" role="listitem">
        <span class="vto-step-ic" aria-hidden="true">&#127916;</span>Rendering video preview
      </div>
    </div>
  </div>

  <!-- ── Results ────────────────────────────────────────── -->
  <div id="vto-results" aria-label="Virtual try-on results">
    <img id="vto-res-img" alt="Virtual try-on result" />
    <video id="vto-res-vid" controls loop playsinline
           aria-label="Virtual try-on result video"></video>
    <div class="vto-actions">
      <button type="button" id="vto-dl-btn"    class="vto-btn-dark"
              aria-label="Download result image">&#11015; Download</button>
      <button type="button" id="vto-retry-btn" class="vto-btn-ghost"
              aria-label="Try a different photo">&#8617; Try Another</button>
    </div>
  </div>

  <!-- ── Error ──────────────────────────────────────────── -->
  <div id="vto-err" role="alert" aria-live="assertive">
    <strong id="vto-err-ttl"></strong>
    <span   id="vto-err-msg"></span>
    <button id="vto-err-retry-btn" type="button">Try Again</button>
  </div>

</div>`;

    return overlay;
  }

  /* ==========================================================================
     CONVENIENCE DOM HELPERS
     ========================================================================== */

  /** @param {string} id @returns {HTMLElement|null} */
  function $(id) { return document.getElementById(id); }

  /** @param {HTMLElement|null} el */
  function show(el) { if (el) el.classList.add('vto-show'); }

  /** @param {HTMLElement|null} el */
  function hide(el) { if (el) el.classList.remove('vto-show'); }

  /**
   * Assign a validated HTTPS URL to an element's src attribute.
   * @param {HTMLElement|null} el
   * @param {string} url
   */
  function safeSetSrc(el, url) {
    if (el && isHttpsUrl(url)) el.src = url;
  }

  /** @param {string} text */
  function setStatusMsg(text) {
    const el = $('vto-status-msg');
    if (el) el.textContent = sanitizeText(text);
  }

  /**
   * Update a progress step's visual state.
   * @param {string} step   'validate' | 'upload' | 'image' | 'video'
   * @param {string} status 'active' | 'done' | ''
   */
  function setStep(step, status) {
    const el = $(`vto-s-${step}`);
    if (!el) return;
    el.classList.remove('vto-active', 'vto-done');
    if (status === 'active') {
      el.classList.add('vto-active');
    } else if (status === 'done') {
      el.classList.add('vto-done');
      const ic = el.querySelector('.vto-step-ic');
      if (ic) ic.textContent = '\u2705';
    }
  }

  /** Restore all step indicators to their initial appearance. */
  function resetSteps() {
    const defaults = { validate: '\uD83D\uDD0D', upload: '\u2601\uFE0F', image: '\uD83D\uDDBC\uFE0F', video: '\uD83C\uDFAC' };
    Object.keys(defaults).forEach(step => {
      const el = $(`vto-s-${step}`);
      if (!el) return;
      el.classList.remove('vto-active', 'vto-done');
      const ic = el.querySelector('.vto-step-ic');
      if (ic) ic.textContent = defaults[step];
    });
  }

  /* ==========================================================================
     STATE → UI RENDERING
     ========================================================================== */

  /**
   * Map a state transition to concrete DOM changes.
   * @param {string} state
   * @param {Object} payload
   */
  function renderState(state, payload) {
    const uploadPanel  = $('vto-upload-panel');
    const statusPanel  = $('vto-status');
    const resultsPanel = $('vto-results');
    const errPanel     = $('vto-err');

    // Baseline — hide transient panels
    hide(statusPanel);
    hide(resultsPanel);
    hide(errPanel);
    if (uploadPanel) uploadPanel.style.display = '';

    switch (state) {

      case STATE.VALIDATING:
        if (uploadPanel) uploadPanel.style.display = 'none';
        show(statusPanel);
        setStatusMsg('Analysing pose in your browser\u2026');
        setStep('validate', 'active');
        break;

      case STATE.UPLOADING:
        if (uploadPanel) uploadPanel.style.display = 'none';
        show(statusPanel);
        setStatusMsg('Uploading securely\u2026');
        setStep('validate', 'done');
        setStep('upload', 'active');
        break;

      case STATE.POLLING_IMAGE:
        if (uploadPanel) uploadPanel.style.display = 'none';
        show(statusPanel);
        setStatusMsg('Generating your try-on image\u2026');
        setStep('validate', 'done');
        setStep('upload', 'done');
        setStep('image', 'active');
        break;

      case STATE.POLLING_VIDEO:
        if (uploadPanel) uploadPanel.style.display = 'none';
        show(resultsPanel);
        show(statusPanel);
        setStatusMsg('Rendering video preview\u2026');
        setStep('validate', 'done');
        setStep('upload', 'done');
        setStep('image', 'done');
        setStep('video', 'active');
        if (payload.imageUrl && isHttpsUrl(payload.imageUrl))
          safeSetSrc($('vto-res-img'), payload.imageUrl);
        break;

      case STATE.COMPLETE:
        if (uploadPanel) uploadPanel.style.display = 'none';
        hide(statusPanel);
        show(resultsPanel);
        if (store.imageUrl) safeSetSrc($('vto-res-img'), store.imageUrl);
        if (store.videoUrl) {
          const vid = $('vto-res-vid');
          if (vid) { safeSetSrc(vid, store.videoUrl); show(vid); }
        }
        break;

      case STATE.ERROR: {
        show(errPanel);
        const ttlEl = $('vto-err-ttl');
        const msgEl = $('vto-err-msg');
        if (ttlEl) ttlEl.textContent = sanitizeText(payload.title   || 'Something went wrong');
        if (msgEl) msgEl.textContent = sanitizeText(payload.message || 'Please try again.');
        const submitBtn = $('vto-submit');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.setAttribute('aria-disabled', 'false'); }
        break;
      }

      case
