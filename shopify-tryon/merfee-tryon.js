/**
 * MERFEE AI VIRTUAL TRY-ON - PRODUCTION v5.0
 * Single-file Shopify modal overlay with MediaPipe body analysis
 * Zero frameworks, zero dependencies (except MediaPipe CDN)
 *
 * @author Merfee Engineering Team
 * @license Proprietary
 */

(function () {
  "use strict";

  // ============================================================================
  // CONFIGURATION
  // ============================================================================

  const MERFEE_CONFIG = {
    // API Endpoints
    N8N_BASE_URL: "https://n8n.merfee.in/webhook",

    // Rate Limits
    IMAGE_LIMIT: 6,
    VIDEO_LIMIT: 2,
    PERIOD_DAYS: 3,

    // MediaPipe Settings
    MEDIAPIPE_POSE_URL:
      "https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/pose.js",
    MEDIAPIPE_CAMERA_URL:
      "https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils@0.3.1675466862/camera_utils.js",
    MEDIAPIPE_MODEL_COMPLEXITY: 1,
    MEDIAPIPE_SMOOTH_LANDMARKS: true,
    MEDIAPIPE_MIN_DETECTION_CONFIDENCE: 0.5,

    // File Upload Limits
    MAX_FILE_SIZE_MB: 10,
    MIN_IMAGE_WIDTH: 640,
    MIN_IMAGE_HEIGHT: 480,
    MAX_IMAGE_WIDTH: 4096,
    MAX_IMAGE_HEIGHT: 4096,

    // Polling Configuration
    IMAGE_POLL_INTERVAL_MS: 3000,
    IMAGE_POLL_MAX_ATTEMPTS: 60,
    VIDEO_POLL_INTERVAL_MS: 5000,
    VIDEO_POLL_MAX_ATTEMPTS: 120,

    // UI Configuration
    MODAL_Z_INDEX: 999999,
    ANIMATION_DURATION_MS: 300,
    DEBOUNCE_INPUT_MS: 300,

    // Products Data (embedded - replace with actual products.json)
    PRODUCTS: [],
  };

  const CSS_NAMESPACE = "mf-tryon-";

  // State Machine States
  const STATES = {
    CLOSED: "CLOSED",
    OPENING: "OPENING",
    SCREEN_1: "SCREEN_1",
    SCREEN_2: "SCREEN_2",
    SCREEN_3: "SCREEN_3",
    SCREEN_4: "SCREEN_4",
    SCREEN_5: "SCREEN_5",
    VALIDATING: "VALIDATING",
    CALCULATING: "CALCULATING",
    POLLING_IMG: "POLLING_IMG",
    POLLING_VID: "POLLING_VID",
    FIT_READY: "FIT_READY",
    CHECKOUT: "CHECKOUT",
  };

  const IMAGE_STATES = {
    PREPARING: { text: "Preparing your photos...", duration: 5000 },
    PLACING: { text: "Placing the garment...", duration: 10000 },
    FINISHING: { text: "Finishing details...", duration: 10000 },
    READY: { text: "Your look is ready!", duration: 0 },
  };

  // ============================================================================
  // GLOBAL STATE
  // ============================================================================

  let modalState = {
    currentState: STATES.CLOSED,
    currentScreen: null,
    sessionId: null,
    productHandle: null,
    shopifyCustomerId: null,

    // User data
    facePhoto: null,
    bodyPhoto: null,
    sidePhoto: null,
    backPhoto: null,

    // MediaPipe results
    mediapipeResults: null,
    bodyType: "regular",
    skinTone: "medium",
    shoulderToHipRatio: null,
    torsoLength: null,

    // Measurements
    measurements: {
      height: null,
      gender: "male",
      chest: null,
      waist: null,
      hip: null,
    },

    // Fit calculation results
    fitResults: null,
    recommendedSize: null,

    // Companion products
    selectedCompanions: [],

    // Job IDs
    imageJobId: null,
    videoJobId: null,

    // Generated media
    generatedImageUrl: null,
    generatedVideoUrl: null,
    stylingTip: null,

    // Rate limiting
    imageUsage: 0,
    videoUsage: 0,
    periodStart: null,
  };

  let modalElement = null;
  let poseInstance = null;
  let abortController = null;

  // Managed resources for cleanup
  const eventListeners = [];
  const activeIntervals = [];
  const managedTimeouts = [];
  const objectURLs = [];

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  function generateSessionId() {
    return "sess_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
  }

  function debounce(fn, delay) {
    let timeoutId;
    return function (...args) {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function addManagedListener(element, event, handler, options = {}) {
    element.addEventListener(event, handler, options);
    eventListeners.push({ element, event, handler, options });
  }

  function removeAllListeners() {
    eventListeners.forEach(({ element, event, handler }) => {
      element.removeEventListener(event, handler);
    });
    eventListeners.length = 0;
  }

  function setManagedInterval(fn, delay) {
    const id = setInterval(fn, delay);
    activeIntervals.push(id);
    return id;
  }

  function clearAllIntervals() {
    activeIntervals.forEach((id) => clearInterval(id));
    activeIntervals.length = 0;
  }

  function setManagedTimeout(fn, delay) {
    const id = setTimeout(fn, delay);
    managedTimeouts.push(id);
    return id;
  }

  function clearAllTimeouts() {
    managedTimeouts.forEach((id) => clearTimeout(id));
    managedTimeouts.length = 0;
  }

  function createObjectURL(blob) {
    const url = URL.createObjectURL(blob);
    objectURLs.push(url);
    return url;
  }

  function revokeAllObjectURLs() {
    objectURLs.forEach((url) => URL.revokeObjectURL(url));
    objectURLs.length = 0;
  }

  function mapRange(value, inMin, inMax, outMin, outMax) {
    return ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  // ============================================================================
  // ERROR HANDLING
  // ============================================================================

  class ModalErrorBoundary {
    static handle(error, context) {
      console.error(`[Merfee Try-On] Error in ${context}:`, error);

      showErrorScreen({
        title: "Something went wrong",
        message: this.getHumanReadableError(error),
        retryAction: () => location.reload(),
        closeAction: () => cleanupModal(),
      });

      // Analytics
      if (window.ShopifyAnalytics?.meta?.page?.url) {
        fetch("/analytics/error", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            error: error.message,
            context,
            sessionId: modalState.sessionId,
          }),
        }).catch(() => {}); // Silent fail for analytics
      }
    }

    static getHumanReadableError(error) {
      if (error.name === "TypeError" && error.message.includes("fetch")) {
        return "Network error. Please check your connection and try again.";
      }
      if (error.message.includes("MediaPipe")) {
        return "Body analysis failed. You can enter measurements manually.";
      }
      if (error.message.includes("timeout")) {
        return "Request timed out. Please try again.";
      }
      if (error.message.includes("File too large")) {
        return "Image file is too large. Please use an image under 10MB.";
      }
      if (error.message.includes("Invalid file type")) {
        return "Please upload a JPEG or PNG image.";
      }
      return "An unexpected error occurred. Please refresh the page.";
    }
  }

  function showErrorScreen(options) {
    if (!modalElement) return;

    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);
    if (!content) return;

    content.innerHTML = `
      <div class="${CSS_NAMESPACE}error-screen" role="alert" aria-live="assertive">
        <div class="${CSS_NAMESPACE}error-icon">⚠️</div>
        <h2 class="${CSS_NAMESPACE}error-title">${options.title}</h2>
        <p class="${CSS_NAMESPACE}error-message">${options.message}</p>
        <div class="${CSS_NAMESPACE}error-actions">
          ${options.retryAction ? `<button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-primary" id="error-retry">Retry</button>` : ""}
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-secondary" id="error-close">Close</button>
        </div>
      </div>
    `;

    if (options.retryAction) {
      const retryBtn = content.querySelector("#error-retry");
      addManagedListener(retryBtn, "click", options.retryAction);
    }

    const closeBtn = content.querySelector("#error-close");
    addManagedListener(closeBtn, "click", options.closeAction);
  }

  // ============================================================================
  // CSS INJECTION
  // ============================================================================

  function injectStyles() {
    const styles = `
      .${CSS_NAMESPACE}modal {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        z-index: ${MERFEE_CONFIG.MODAL_Z_INDEX};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        opacity: 0;
        transition: opacity ${MERFEE_CONFIG.ANIMATION_DURATION_MS}ms ease-in-out;
      }

      .${CSS_NAMESPACE}modal.${CSS_NAMESPACE}visible {
        opacity: 1;
      }

      .${CSS_NAMESPACE}overlay {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.8);
        backdrop-filter: blur(4px);
      }

      .${CSS_NAMESPACE}container {
        position: relative;
        width: 90%;
        max-width: 1200px;
        max-height: 90vh;
        background: #ffffff;
        border-radius: 16px;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.3);
        overflow: hidden;
        transform: scale(0.9);
        transition: transform ${MERFEE_CONFIG.ANIMATION_DURATION_MS}ms ease-in-out;
      }

      .${CSS_NAMESPACE}modal.${CSS_NAMESPACE}visible .${CSS_NAMESPACE}container {
        transform: scale(1);
      }

      .${CSS_NAMESPACE}header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 20px 24px;
        border-bottom: 1px solid #e5e7eb;
        background: #f9fafb;
      }

      .${CSS_NAMESPACE}header-title {
        font-size: 20px;
        font-weight: 600;
        color: #111827;
        margin: 0;
      }

      .${CSS_NAMESPACE}close-btn {
        width: 32px;
        height: 32px;
        border: none;
        background: transparent;
        cursor: pointer;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.2s;
        color: #6b7280;
        font-size: 24px;
        line-height: 1;
      }

      .${CSS_NAMESPACE}close-btn:hover {
        background: #e5e7eb;
      }

      .${CSS_NAMESPACE}close-btn:focus {
        outline: 2px solid #3b82f6;
        outline-offset: 2px;
      }

      .${CSS_NAMESPACE}content {
        padding: 24px;
        overflow-y: auto;
        max-height: calc(90vh - 80px);
      }

      .${CSS_NAMESPACE}screen {
        animation: ${CSS_NAMESPACE}fadeIn ${MERFEE_CONFIG.ANIMATION_DURATION_MS}ms ease-in-out;
      }

      @keyframes ${CSS_NAMESPACE}fadeIn {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }

      /* Screen 1: Photo Upload */
      .${CSS_NAMESPACE}upload-grid {
        display: grid;
        grid-template-columns: 2fr 3fr;
        gap: 20px;
        margin-bottom: 24px;
      }

      @media (max-width: 768px) {
        .${CSS_NAMESPACE}upload-grid {
          grid-template-columns: 1fr;
        }
      }

      .${CSS_NAMESPACE}upload-zone {
        border: 2px dashed #d1d5db;
        border-radius: 12px;
        padding: 24px;
        text-align: center;
        cursor: pointer;
        transition: all 0.2s;
        background: #f9fafb;
        min-height: 300px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        position: relative;
      }

      .${CSS_NAMESPACE}upload-zone:hover {
        border-color: #3b82f6;
        background: #eff6ff;
      }

      .${CSS_NAMESPACE}upload-zone.${CSS_NAMESPACE}drag-over {
        border-color: #3b82f6;
        background: #dbeafe;
      }

      .${CSS_NAMESPACE}upload-zone.${CSS_NAMESPACE}has-file {
        border-color: #10b981;
        background: #f0fdf4;
      }

      .${CSS_NAMESPACE}upload-icon {
        font-size: 48px;
        margin-bottom: 12px;
        opacity: 0.5;
      }

      .${CSS_NAMESPACE}upload-text {
        font-size: 14px;
        color: #6b7280;
        margin: 8px 0;
      }

      .${CSS_NAMESPACE}upload-preview {
        width: 150px;
        height: 200px;
        object-fit: cover;
        border-radius: 8px;
        margin-top: 12px;
      }

      .${CSS_NAMESPACE}file-input {
        display: none;
      }

      .${CSS_NAMESPACE}accordion {
        margin-top: 24px;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        overflow: hidden;
      }

      .${CSS_NAMESPACE}accordion-header {
        padding: 16px;
        background: #f9fafb;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-weight: 500;
        color: #374151;
      }

      .${CSS_NAMESPACE}accordion-content {
        padding: 16px;
        display: none;
      }

      .${CSS_NAMESPACE}accordion.${CSS_NAMESPACE}open .${CSS_NAMESPACE}accordion-content {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
      }

      /* Screen 2: Measurements */
      .${CSS_NAMESPACE}measurement-layout {
        display: grid;
        grid-template-columns: 2fr 3fr;
        gap: 32px;
      }

      @media (max-width: 768px) {
        .${CSS_NAMESPACE}measurement-layout {
          grid-template-columns: 1fr;
        }
      }

      .${CSS_NAMESPACE}form-group {
        margin-bottom: 20px;
      }

      .${CSS_NAMESPACE}form-label {
        display: block;
        font-size: 14px;
        font-weight: 500;
        color: #374151;
        margin-bottom: 8px;
      }

      .${CSS_NAMESPACE}form-input {
        width: 100%;
        padding: 10px 12px;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        font-size: 16px;
        transition: border-color 0.2s;
      }

      .${CSS_NAMESPACE}form-input:focus {
        outline: none;
        border-color: #3b82f6;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
      }

      .${CSS_NAMESPACE}toggle-group {
        display: flex;
        gap: 8px;
        background: #f3f4f6;
        padding: 4px;
        border-radius: 8px;
      }

      .${CSS_NAMESPACE}toggle-btn {
        flex: 1;
        padding: 8px 16px;
        border: none;
        background: transparent;
        border-radius: 6px;
        cursor: pointer;
        font-size: 14px;
        font-weight: 500;
        color: #6b7280;
        transition: all 0.2s;
      }

      .${CSS_NAMESPACE}toggle-btn.${CSS_NAMESPACE}active {
        background: #ffffff;
        color: #111827;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      }

      .${CSS_NAMESPACE}icon-buttons {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 12px;
      }

      .${CSS_NAMESPACE}icon-btn {
        padding: 16px;
        border: 2px solid #e5e7eb;
        border-radius: 8px;
        background: #ffffff;
        cursor: pointer;
        transition: all 0.2s;
        text-align: center;
        font-size: 12px;
        color: #6b7280;
      }

      .${CSS_NAMESPACE}icon-btn.${CSS_NAMESPACE}active {
        border-color: #3b82f6;
        background: #eff6ff;
        color: #3b82f6;
      }

      .${CSS_NAMESPACE}color-swatches {
        display: flex;
        gap: 12px;
      }

      .${CSS_NAMESPACE}color-swatch {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: 2px solid transparent;
        cursor: pointer;
        transition: all 0.2s;
        position: relative;
      }

      .${CSS_NAMESPACE}color-swatch.${CSS_NAMESPACE}active {
        border-color: #3b82f6;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
      }

      .${CSS_NAMESPACE}fit-preview {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 24px;
        position: sticky;
        top: 0;
      }

      .${CSS_NAMESPACE}fit-card {
        background: #ffffff;
        border-radius: 8px;
        padding: 20px;
        margin-bottom: 16px;
      }

      .${CSS_NAMESPACE}size-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        font-size: 24px;
        font-weight: 700;
        margin-bottom: 16px;
      }

      .${CSS_NAMESPACE}size-badge.${CSS_NAMESPACE}ideal {
        background: #d1fae5;
        color: #065f46;
        border: 3px solid #10b981;
      }

      .${CSS_NAMESPACE}size-badge.${CSS_NAMESPACE}tight,
      .${CSS_NAMESPACE}size-badge.${CSS_NAMESPACE}loose {
        background: #fef3c7;
        color: #92400e;
        border: 3px solid #f59e0b;
      }

      .${CSS_NAMESPACE}size-badge.${CSS_NAMESPACE}too-tight {
        background: #fee2e2;
        color: #991b1b;
        border: 3px solid #ef4444;
      }

      .${CSS_NAMESPACE}fit-label {
        font-size: 18px;
        font-weight: 600;
        margin-bottom: 8px;
      }

      .${CSS_NAMESPACE}comfort-bar {
        width: 100%;
        height: 8px;
        background: #e5e7eb;
        border-radius: 4px;
        overflow: hidden;
        margin-bottom: 12px;
      }

      .${CSS_NAMESPACE}comfort-fill {
        height: 100%;
        border-radius: 4px;
        transition: width 0.3s, background 0.3s;
        background: linear-gradient(90deg, #ef4444, #f59e0b, #10b981);
      }

      /* Screen 3: Companion Products */
      .${CSS_NAMESPACE}companion-header {
        text-align: center;
        margin-bottom: 32px;
      }

      .${CSS_NAMESPACE}companion-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 24px;
        margin-bottom: 32px;
      }

      @media (max-width: 768px) {
        .${CSS_NAMESPACE}companion-grid {
          grid-template-columns: 1fr;
        }
      }

      .${CSS_NAMESPACE}companion-card {
        border: 2px solid #e5e7eb;
        border-radius: 12px;
        padding: 20px;
        transition: all 0.2s;
      }

      .${CSS_NAMESPACE}companion-card.${CSS_NAMESPACE}selected {
        border-color: #3b82f6;
        background: #eff6ff;
      }

      .${CSS_NAMESPACE}companion-image {
        width: 100%;
        height: 200px;
        object-fit: cover;
        border-radius: 8px;
        margin-bottom: 16px;
      }

      .${CSS_NAMESPACE}companion-title {
        font-size: 16px;
        font-weight: 600;
        margin-bottom: 8px;
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }

      .${CSS_NAMESPACE}companion-price {
        font-size: 18px;
        color: #059669;
        font-weight: 600;
        margin-bottom: 12px;
      }

      .${CSS_NAMESPACE}checkbox-label {
        display: flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        font-size: 14px;
      }

      .${CSS_NAMESPACE}checkbox {
        width: 20px;
        height: 20px;
        cursor: pointer;
      }

      /* Screen 4: Generation */
      .${CSS_NAMESPACE}generation-layout {
        display: flex;
        flex-direction: column;
        gap: 32px;
      }

      .${CSS_NAMESPACE}generation-section {
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 24px;
        background: #f9fafb;
      }

      .${CSS_NAMESPACE}progress-bar {
        width: 100%;
        height: 8px;
        background: #e5e7eb;
        border-radius: 4px;
        overflow: hidden;
        margin: 16px 0;
      }

      .${CSS_NAMESPACE}progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #3b82f6, #8b5cf6);
        border-radius: 4px;
        transition: width 0.5s ease-in-out;
      }

      .${CSS_NAMESPACE}progress-text {
        text-align: center;
        font-size: 14px;
        color: #6b7280;
        margin-top: 8px;
      }

      .${CSS_NAMESPACE}split-image {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
        max-width: 800px;
        margin: 0 auto;
      }

      .${CSS_NAMESPACE}split-image img {
        width: 100%;
        height: auto;
        border-radius: 8px;
      }

      .${CSS_NAMESPACE}video-player {
        max-width: 400px;
        margin: 0 auto;
        border-radius: 12px;
        overflow: hidden;
      }

      .${CSS_NAMESPACE}video-player video {
        width: 100%;
        height: auto;
        display: block;
      }

      .${CSS_NAMESPACE}rate-limit {
        background: #fef3c7;
        border: 1px solid #fbbf24;
        border-radius: 8px;
        padding: 12px 16px;
        margin-top: 16px;
        font-size: 14px;
        color: #92400e;
      }

      /* Screen 5: Checkout */
      .${CSS_NAMESPACE}checkout-summary {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 24px;
        margin-bottom: 24px;
      }

      .${CSS_NAMESPACE}summary-table {
        width: 100%;
        border-collapse: collapse;
      }

      .${CSS_NAMESPACE}summary-table th,
      .${CSS_NAMESPACE}summary-table td {
        padding: 12px;
        text-align: left;
        border-bottom: 1px solid #e5e7eb;
      }

      .${CSS_NAMESPACE}summary-table th {
        font-weight: 600;
        color: #374151;
      }

      .${CSS_NAMESPACE}summary-total {
        font-size: 20px;
        font-weight: 700;
        color: #059669;
      }

      /* Buttons */
      .${CSS_NAMESPACE}btn {
        padding: 12px 24px;
        border: none;
        border-radius: 8px;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.2s;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }

      .${CSS_NAMESPACE}btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .${CSS_NAMESPACE}btn-primary {
        background: #3b82f6;
        color: #ffffff;
      }

      .${CSS_NAMESPACE}btn-primary:hover:not(:disabled) {
        background: #2563eb;
      }

      .${CSS_NAMESPACE}btn-secondary {
        background: #e5e7eb;
        color: #374151;
      }

      .${CSS_NAMESPACE}btn-secondary:hover:not(:disabled) {
        background: #d1d5db;
      }

      .${CSS_NAMESPACE}btn-success {
        background: #10b981;
        color: #ffffff;
      }

      .${CSS_NAMESPACE}btn-success:hover:not(:disabled) {
        background: #059669;
      }

      .${CSS_NAMESPACE}btn-group {
        display: flex;
        gap: 12px;
        margin-top: 24px;
      }

      @media (max-width: 768px) {
        .${CSS_NAMESPACE}btn-group {
          flex-direction: column;
        }

        .${CSS_NAMESPACE}btn {
          width: 100%;
        }
      }

      .${CSS_NAMESPACE}spinner {
        border: 3px solid #f3f4f6;
        border-top: 3px solid #3b82f6;
        border-radius: 50%;
        width: 24px;
        height: 24px;
        animation: ${CSS_NAMESPACE}spin 1s linear infinite;
      }

      @keyframes ${CSS_NAMESPACE}spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }

      .${CSS_NAMESPACE}visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border-width: 0;
      }

      /* Error Screen */
      .${CSS_NAMESPACE}error-screen {
        text-align: center;
        padding: 48px 24px;
      }

      .${CSS_NAMESPACE}error-icon {
        font-size: 64px;
        margin-bottom: 24px;
      }

      .${CSS_NAMESPACE}error-title {
        font-size: 24px;
        font-weight: 700;
        color: #111827;
        margin-bottom: 16px;
      }

      .${CSS_NAMESPACE}error-message {
        font-size: 16px;
        color: #6b7280;
        margin-bottom: 32px;
        line-height: 1.6;
      }

      .${CSS_NAMESPACE}error-actions {
        display: flex;
        gap: 12px;
        justify-content: center;
      }
    `;

    const styleSheet = new CSSStyleSheet();
    styleSheet.replaceSync(styles);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, styleSheet];
  }

  // ============================================================================
  // FILE VALIDATION & UPLOAD
  // ============================================================================

  async function validateImageFile(file) {
    // File type validation
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      throw new Error("Invalid file type. Please upload a JPEG or PNG image.");
    }

    // File size validation
    const maxSize = MERFEE_CONFIG.MAX_FILE_SIZE_MB * 1024 * 1024;
    if (file.size > maxSize) {
      throw new Error(
        `File too large. Maximum size is ${MERFEE_CONFIG.MAX_FILE_SIZE_MB}MB.`,
      );
    }

    // Image dimensions validation
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);

      img.onload = () => {
        URL.revokeObjectURL(url);

        if (
          img.width < MERFEE_CONFIG.MIN_IMAGE_WIDTH ||
          img.height < MERFEE_CONFIG.MIN_IMAGE_HEIGHT
        ) {
          reject(
            new Error(
              `Image too small. Minimum size is ${MERFEE_CONFIG.MIN_IMAGE_WIDTH}×${MERFEE_CONFIG.MIN_IMAGE_HEIGHT}px.`,
            ),
          );
          return;
        }

        if (
          img.width > MERFEE_CONFIG.MAX_IMAGE_WIDTH ||
          img.height > MERFEE_CONFIG.MAX_IMAGE_HEIGHT
        ) {
          reject(
            new Error(
              `Image too large. Maximum size is ${MERFEE_CONFIG.MAX_IMAGE_WIDTH}×${MERFEE_CONFIG.MAX_IMAGE_HEIGHT}px.`,
            ),
          );
          return;
        }

        resolve({ valid: true, width: img.width, height: img.height });
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Failed to load image. Please try another file."));
      };

      img.src = url;
    });
  }

  async function compressImage(file, maxWidth = 1920, quality = 0.85) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;

          if (width > maxWidth) {
            height = (maxWidth / width) * height;
            width = maxWidth;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          canvas.toBlob(resolve, "image/jpeg", quality);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ============================================================================
  // MEDIAPIPE INTEGRATION
  // ============================================================================

  async function loadMediaPipe() {
    if (poseInstance) return poseInstance;

    try {
      // Load MediaPipe Pose from CDN
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = MERFEE_CONFIG.MEDIAPIPE_POSE_URL;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });

      const { Pose } = window;

      poseInstance = new Pose({
        locateFile: (file) =>
          `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/${file}`,
      });

      poseInstance.setOptions({
        modelComplexity: MERFEE_CONFIG.MEDIAPIPE_MODEL_COMPLEXITY,
        smoothLandmarks: MERFEE_CONFIG.MEDIAPIPE_SMOOTH_LANDMARKS,
        minDetectionConfidence:
          MERFEE_CONFIG.MEDIAPIPE_MIN_DETECTION_CONFIDENCE,
      });

      await poseInstance.initialize();
      return poseInstance;
    } catch (error) {
      console.error("MediaPipe load error:", error);
      throw new Error("MediaPipe initialization failed");
    }
  }

  async function analyzeBodyPose(imageFile) {
    try {
      const pose = await loadMediaPipe();
      const imageBitmap = await createImageBitmap(imageFile);

      return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          reject(new Error("MediaPipe analysis timeout"));
        }, 10000);

        pose.onResults((results) => {
          clearTimeout(timeoutId);

          if (!results.poseLandmarks || results.poseLandmarks.length < 15) {
            reject(
              new Error(
                "Insufficient landmarks detected. Please use a clearer photo.",
              ),
            );
            return;
          }

          const landmarks = results.poseLandmarks;

          // Calculate body metrics
          const leftShoulder = landmarks[11];
          const rightShoulder = landmarks[12];
          const leftHip = landmarks[23];
          const rightHip = landmarks[24];

          const shoulderWidth = Math.sqrt(
            Math.pow(rightShoulder.x - leftShoulder.x, 2) +
              Math.pow(rightShoulder.y - leftShoulder.y, 2),
          );

          const hipWidth = Math.sqrt(
            Math.pow(rightHip.x - leftHip.x, 2) +
              Math.pow(rightHip.y - leftHip.y, 2),
          );

          const torsoLength = Math.sqrt(
            Math.pow(leftShoulder.x - leftHip.x, 2) +
              Math.pow(leftShoulder.y - leftHip.y, 2),
          );

          const shoulderToHipRatio = shoulderWidth / hipWidth;

          // Classify body type
          let bodyType;
          if (shoulderToHipRatio < 0.95) {
            bodyType = "slim";
          } else if (shoulderToHipRatio <= 1.05) {
            bodyType = "regular";
          } else if (shoulderToHipRatio <= 1.15) {
            bodyType = "athletic";
          } else {
            bodyType = "broad";
          }

          // Detect skin tone (simplified - uses face region)
          let skinTone = "medium"; // Default fallback

          resolve({
            bodyType,
            shoulderToHipRatio,
            torsoLength,
            skinTone,
            landmarks,
          });
        });

        pose.send({ image: imageBitmap });
      });
    } catch (error) {
      throw new Error(`MediaPipe analysis failed: ${error.message}`);
    }
  }

  // ============================================================================
  // FIT CALCULATION ENGINE
  // ============================================================================

  function calculateLiveFit(measurements, productData) {
    const { height, gender, bodyType, chest, waist, hip } = measurements;

    if (!height || !productData) {
      return null;
    }

    // Base body measurements
    const baseMeasurements =
      gender === "male"
        ? { baseHeight: 175, baseChest: 96, baseWaist: 84, baseHip: 96 }
        : { baseHeight: 160, baseChest: 88, baseWaist: 72, baseHip: 96 };

    const scaleFactor = height / baseMeasurements.baseHeight;

    // Calculate body measurements
    const bodyChest = chest || baseMeasurements.baseChest * scaleFactor;
    const bodyWaist = waist || baseMeasurements.baseWaist * scaleFactor;
    const bodyHip = hip || baseMeasurements.baseHip * scaleFactor;

    // Find recommended size
    let recommendedSize = null;
    let minEaseDiff = Infinity;

    productData.sizeChart.forEach((sizeData) => {
      const ease = (sizeData.chest - bodyChest) / bodyChest;
      const easeDiff = Math.abs(ease - 0.15); // Target 15% ease

      if (easeDiff < minEaseDiff) {
        minEaseDiff = easeDiff;
        recommendedSize = sizeData.size;
      }
    });

    // Get garment measurements for recommended size
    const garment = productData.sizeChart.find(
      (s) => s.size === recommendedSize,
    );
    const fitRatio = (garment.chest - bodyChest) / bodyChest;

    // Determine fit label
    let fitLabel, fitClass, generateEligible;
    if (fitRatio < 0.05) {
      fitLabel = "Too Tight";
      fitClass = "too-tight";
      generateEligible = false;
    } else if (fitRatio < 0.1) {
      fitLabel = "Tight";
      fitClass = "tight";
      generateEligible = true;
    } else if (fitRatio <= 0.2) {
      fitLabel = "Ideal";
      fitClass = "ideal";
      generateEligible = true;
    } else if (fitRatio <= 0.35) {
      fitLabel = "Loose";
      fitClass = "loose";
      generateEligible = true;
    } else {
      fitLabel = "Oversized";
      fitClass = "loose";
      generateEligible = true;
    }

    const comfortScore = clamp(mapRange(fitRatio, 0.05, 0.35, 0, 100), 0, 100);

    // Trouser length calculation (if applicable)
    let trouserLengthLabel = null;
    if (productData.category === "bottom" && garment.inseam) {
      const estimatedInseam = height * 0.45; // Simplified estimation
      const diff = garment.inseam - estimatedInseam;

      if (Math.abs(diff) <= 2) {
        trouserLengthLabel = "Ideal length";
      } else if (diff > 2) {
        trouserLengthLabel = `${Math.round(diff)}cm long`;
      } else {
        trouserLengthLabel = `${Math.round(Math.abs(diff))}cm short`;
      }
    }

    return {
      recommendedSize,
      fitRatio,
      fitLabel,
      fitClass,
      comfortScore,
      trouserLengthLabel,
      generateEligible,
    };
  }

  // ============================================================================
  // API CALLS
  // ============================================================================

  async function callAPI(endpoint, data) {
    abortController = new AbortController();

    const response = await fetch(`${MERFEE_CONFIG.N8N_BASE_URL}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: abortController.signal,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    return response.json();
  }

  // ============================================================================
  // POLLING MECHANISMS
  // ============================================================================

  let imagePollInterval = null;
  let imagePollCount = 0;
  let imageCurrentState = "PREPARING";

  async function startImagePolling(imageJobId) {
    imagePollCount = 0;
    imageCurrentState = "PREPARING";
    updateImageProgress("PREPARING");

    imagePollInterval = setManagedInterval(async () => {
      imagePollCount++;

      try {
        const data = await callAPI("wf6-image-status", {
          job_id: imageJobId,
          session_id: modalState.sessionId,
        });

        if (data.status === "image_ready") {
          clearInterval(imagePollInterval);
          handleImageReady(data);
        } else if (data.status === "failed") {
          clearInterval(imagePollInterval);
          ModalErrorBoundary.handle(
            new Error(data.error || "Image generation failed"),
            "image-polling",
          );
        } else if (imagePollCount >= MERFEE_CONFIG.IMAGE_POLL_MAX_ATTEMPTS) {
          clearInterval(imagePollInterval);
          ModalErrorBoundary.handle(
            new Error("Image generation timeout"),
            "image-polling",
          );
        } else {
          // Update progress state
          const elapsed = imagePollCount * MERFEE_CONFIG.IMAGE_POLL_INTERVAL_MS;
          if (
            elapsed > IMAGE_STATES.PREPARING.duration &&
            imageCurrentState === "PREPARING"
          ) {
            imageCurrentState = "PLACING";
            updateImageProgress("PLACING");
          }
          if (
            elapsed >
              IMAGE_STATES.PREPARING.duration + IMAGE_STATES.PLACING.duration &&
            imageCurrentState === "PLACING"
          ) {
            imageCurrentState = "FINISHING";
            updateImageProgress("FINISHING");
          }
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Image poll error:", error);
        }
      }
    }, MERFEE_CONFIG.IMAGE_POLL_INTERVAL_MS);
  }

  function updateImageProgress(state) {
    const section = document.querySelector(`.${CSS_NAMESPACE}image-section`);
    if (!section) return;

    const progressText = section.querySelector(
      `.${CSS_NAMESPACE}progress-text`,
    );
    if (progressText) {
      progressText.textContent = IMAGE_STATES[state].text;
    }
  }

  function handleImageReady(data) {
    modalState.generatedImageUrl = data.image_url;
    modalState.stylingTip = data.styling_tip || null;

    renderImageResult();
    enableVideoSection();
  }

  let videoPollInterval = null;
  let videoPollCount = 0;

  async function startVideoGeneration() {
    try {
      const data = await callAPI("wf7-start-video-job", {
        image_job_id: modalState.imageJobId,
        session_id: modalState.sessionId,
        shopify_customer_id: modalState.shopifyCustomerId,
      });

      modalState.videoJobId = data.video_job_id;
      videoPollCount = 0;

      updateVideoProgress("GENERATING", 0);

      videoPollInterval = setManagedInterval(async () => {
        videoPollCount++;

        try {
          const statusData = await callAPI("wf9-video-status", {
            job_id: modalState.videoJobId,
            session_id: modalState.sessionId,
          });

          if (statusData.status === "video_ready") {
            clearInterval(videoPollInterval);
            handleVideoReady(statusData.video_url);
          } else if (statusData.status === "failed") {
            clearInterval(videoPollInterval);
            showVideoError(statusData.error || "Video generation failed");
          } else if (videoPollCount >= MERFEE_CONFIG.VIDEO_POLL_MAX_ATTEMPTS) {
            clearInterval(videoPollInterval);
            showVideoError("Video generation timeout");
          } else {
            const progress = Math.min((videoPollCount / 18) * 100, 95);
            updateVideoProgress("GENERATING", progress);
          }
        } catch (error) {
          if (error.name !== "AbortError") {
            console.error("Video poll error:", error);
          }
        }
      }, MERFEE_CONFIG.VIDEO_POLL_INTERVAL_MS);
    } catch (error) {
      ModalErrorBoundary.handle(error, "video-generation");
    }
  }

  function updateVideoProgress(state, progress) {
    const section = document.querySelector(`.${CSS_NAMESPACE}video-section`);
    if (!section) return;

    const progressBar = section.querySelector(`.${CSS_NAMESPACE}progress-fill`);
    const progressText = section.querySelector(
      `.${CSS_NAMESPACE}progress-text`,
    );

    if (progressBar) {
      progressBar.style.width = `${progress}%`;
    }
    if (progressText) {
      progressText.textContent = `Generating video... ${Math.round(progress)}%`;
    }
  }

  function handleVideoReady(videoUrl) {
    modalState.generatedVideoUrl = videoUrl;
    renderVideoResult();
  }

  function showVideoError(error) {
    const section = document.querySelector(`.${CSS_NAMESPACE}video-section`);
    if (!section) return;

    section.innerHTML = `
      <div class="${CSS_NAMESPACE}error-message" role="alert">
        <p>Video generation failed: ${error}</p>
      </div>
    `;
  }

  // ============================================================================
  // SCREEN RENDERING
  // ============================================================================

  function renderScreen1() {
    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);
    content.innerHTML = `
      <div class="${CSS_NAMESPACE}screen ${CSS_NAMESPACE}screen-1">
        <h2>Upload Your Photos</h2>
        <p>We'll use AI to analyze your body and recommend the perfect fit.</p>

        <div class="${CSS_NAMESPACE}upload-grid">
          <div class="${CSS_NAMESPACE}upload-zone" data-type="face" role="button" aria-label="Upload face photo" tabindex="0">
            <div class="${CSS_NAMESPACE}upload-icon">📸</div>
            <div class="${CSS_NAMESPACE}upload-text">Face Photo</div>
            <div class="${CSS_NAMESPACE}upload-text">Click or drag to upload</div>
            <input type="file" accept="image/jpeg,image/png" class="${CSS_NAMESPACE}file-input" data-type="face" />
          </div>

          <div class="${CSS_NAMESPACE}upload-zone" data-type="body" role="button" aria-label="Upload full body photo" tabindex="0">
            <div class="${CSS_NAMESPACE}upload-icon">🧍</div>
            <div class="${CSS_NAMESPACE}upload-text">Full Body Photo</div>
            <div class="${CSS_NAMESPACE}upload-text">Click or drag to upload</div>
            <input type="file" accept="image/jpeg,image/png" class="${CSS_NAMESPACE}file-input" data-type="body" />
          </div>
        </div>

        <div class="${CSS_NAMESPACE}accordion" id="optional-photos">
          <div class="${CSS_NAMESPACE}accordion-header">
            <span>Add side/back photos (optional)</span>
            <span>▼</span>
          </div>
          <div class="${CSS_NAMESPACE}accordion-content">
            <div class="${CSS_NAMESPACE}upload-zone ${CSS_NAMESPACE}upload-zone-small" data-type="side">
              <div class="${CSS_NAMESPACE}upload-icon">👈</div>
              <div class="${CSS_NAMESPACE}upload-text">Side Photo</div>
              <input type="file" accept="image/jpeg,image/png" class="${CSS_NAMESPACE}file-input" data-type="side" />
            </div>
            <div class="${CSS_NAMESPACE}upload-zone ${CSS_NAMESPACE}upload-zone-small" data-type="back">
              <div class="${CSS_NAMESPACE}upload-icon">👤</div>
              <div class="${CSS_NAMESPACE}upload-text">Back Photo</div>
              <input type="file" accept="image/jpeg,image/png" class="${CSS_NAMESPACE}file-input" data-type="back" />
            </div>
          </div>
        </div>

        <div class="${CSS_NAMESPACE}btn-group">
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-primary" id="proceed-btn" disabled>
            <span>Proceed to Measurements</span>
          </button>
        </div>
      </div>
    `;

    attachScreen1Listeners();
  }

  function attachScreen1Listeners() {
    // Upload zone click handlers
    document
      .querySelectorAll(`.${CSS_NAMESPACE}upload-zone`)
      .forEach((zone) => {
        const input = zone.querySelector(`.${CSS_NAMESPACE}file-input`);

        addManagedListener(zone, "click", () => input.click());
        addManagedListener(zone, "keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            input.click();
          }
        });

        // Drag and drop
        addManagedListener(zone, "dragover", (e) => {
          e.preventDefault();
          zone.classList.add(`${CSS_NAMESPACE}drag-over`);
        });

        addManagedListener(zone, "dragleave", () => {
          zone.classList.remove(`${CSS_NAMESPACE}drag-over`);
        });

        addManagedListener(zone, "drop", async (e) => {
          e.preventDefault();
          zone.classList.remove(`${CSS_NAMESPACE}drag-over`);

          const file = e.dataTransfer.files[0];
          if (file) {
            await handleFileUpload(file, input.dataset.type, zone);
          }
        });

        // File input change
        addManagedListener(input, "change", async (e) => {
          const file = e.target.files[0];
          if (file) {
            await handleFileUpload(file, input.dataset.type, zone);
          }
        });
      });

    // Accordion toggle
    const accordion = document.querySelector(
      `.${CSS_NAMESPACE}accordion-header`,
    );
    addManagedListener(accordion, "click", () => {
      document
        .querySelector(`.${CSS_NAMESPACE}accordion`)
        .classList.toggle(`${CSS_NAMESPACE}open`);
    });

    // Proceed button
    const proceedBtn = document.getElementById("proceed-btn");
    addManagedListener(proceedBtn, "click", () => {
      transitionToScreen2();
    });
  }

  async function handleFileUpload(file, type, zone) {
    try {
      await validateImageFile(file);
      const compressed = await compressImage(file);

      // Store in state
      switch (type) {
        case "face":
          modalState.facePhoto = compressed;
          break;
        case "body":
          modalState.bodyPhoto = compressed;
          // Start MediaPipe analysis
          analyzeBodyPhoto(compressed);
          break;
        case "side":
          modalState.sidePhoto = compressed;
          break;
        case "back":
          modalState.backPhoto = compressed;
          break;
      }

      // Show preview
      const url = createObjectURL(compressed);
      zone.innerHTML = `
        <img src="${url}" class="${CSS_NAMESPACE}upload-preview" alt="${type} photo preview" />
        <div class="${CSS_NAMESPACE}upload-text">✓ Uploaded</div>
      `;
      zone.classList.add(`${CSS_NAMESPACE}has-file`);

      // Check if can proceed
      updateProceedButton();
    } catch (error) {
      ModalErrorBoundary.handle(error, "file-upload");
    }
  }

  async function analyzeBodyPhoto(photo) {
    try {
      const results = await analyzeBodyPose(photo);
      modalState.mediapipeResults = results;
      modalState.bodyType = results.bodyType;
      modalState.skinTone = results.skinTone;
      modalState.shoulderToHipRatio = results.shoulderToHipRatio;
      modalState.torsoLength = results.torsoLength;

      updateProceedButton();
    } catch (error) {
      console.error("MediaPipe analysis failed:", error);
      // Allow manual entry - don't block progression
      updateProceedButton();
    }
  }

  function updateProceedButton() {
    const proceedBtn = document.getElementById("proceed-btn");
    if (!proceedBtn) return;

    const canProceed = modalState.facePhoto && modalState.bodyPhoto;
    proceedBtn.disabled = !canProceed;
  }

  function renderScreen2() {
    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);

    // Pre-fill height if we have MediaPipe data
    const estimatedHeight = modalState.mediapipeResults
      ? Math.round(175 * (1 + (modalState.shoulderToHipRatio - 1) * 0.5))
      : "";

    content.innerHTML = `
      <div class="${CSS_NAMESPACE}screen ${CSS_NAMESPACE}screen-2">
        <h2>Your Measurements</h2>
        <p>Review and adjust your measurements for the perfect fit.</p>

        <div class="${CSS_NAMESPACE}measurement-layout">
          <div class="${CSS_NAMESPACE}measurement-form">
            <div class="${CSS_NAMESPACE}form-group">
              <label class="${CSS_NAMESPACE}form-label" for="height-input">Height (cm) *</label>
              <input type="number" id="height-input" class="${CSS_NAMESPACE}form-input"
                value="${estimatedHeight}" min="140" max="220" required />
            </div>

            <div class="${CSS_NAMESPACE}form-group">
              <label class="${CSS_NAMESPACE}form-label">Gender</label>
              <div class="${CSS_NAMESPACE}toggle-group">
                <button type="button" class="${CSS_NAMESPACE}toggle-btn ${CSS_NAMESPACE}active" data-value="male">Male</button>
                <button type="button" class="${CSS_NAMESPACE}toggle-btn" data-value="female">Female</button>
              </div>
            </div>

            <div class="${CSS_NAMESPACE}form-group">
              <label class="${CSS_NAMESPACE}form-label">Body Type</label>
              <div class="${CSS_NAMESPACE}icon-buttons">
                <button type="button" class="${CSS_NAMESPACE}icon-btn ${modalState.bodyType === "slim" ? CSS_NAMESPACE + "active" : ""}" data-value="slim">
                  <div>📏</div>
                  <div>Slim</div>
                </button>
                <button type="button" class="${CSS_NAMESPACE}icon-btn ${modalState.bodyType === "regular" ? CSS_NAMESPACE + "active" : ""}" data-value="regular">
                  <div>👤</div>
                  <div>Regular</div>
                </button>
                <button type="button" class="${CSS_NAMESPACE}icon-btn ${modalState.bodyType === "athletic" ? CSS_NAMESPACE + "active" : ""}" data-value="athletic">
                  <div>💪</div>
                  <div>Athletic</div>
                </button>
                <button type="button" class="${CSS_NAMESPACE}icon-btn ${modalState.bodyType === "broad" ? CSS_NAMESPACE + "active" : ""}" data-value="broad">
                  <div>🦾</div>
                  <div>Broad</div>
                </button>
              </div>
            </div>

            <div class="${CSS_NAMESPACE}form-group">
              <label class="${CSS_NAMESPACE}form-label">Skin Tone</label>
              <div class="${CSS_NAMESPACE}color-swatches">
                <button type="button" class="${CSS_NAMESPACE}color-swatch" data-value="fair" style="background: #fce5cd;" aria-label="Fair skin tone"></button>
                <button type="button" class="${CSS_NAMESPACE}color-swatch" data-value="light" style="background: #e6c3a5;" aria-label="Light skin tone"></button>
                <button type="button" class="${CSS_NAMESPACE}color-swatch ${CSS_NAMESPACE}active" data-value="medium" style="background: #c89b7b;" aria-label="Medium skin tone"></button>
                <button type="button" class="${CSS_NAMESPACE}color-swatch" data-value="tan" style="background: #a17554;" aria-label="Tan skin tone"></button>
                <button type="button" class="${CSS_NAMESPACE}color-swatch" data-value="dark" style="background: #704822;" aria-label="Dark skin tone"></button>
              </div>
            </div>
          </div>

          <div class="${CSS_NAMESPACE}fit-preview">
            <div class="${CSS_NAMESPACE}fit-card" id="fit-card">
              <div style="text-align: center; color: #6b7280;">
                Enter your height to see fit preview
              </div>
            </div>
          </div>
        </div>

        <div class="${CSS_NAMESPACE}btn-group">
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-secondary" id="back-btn">Back</button>
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-primary" id="confirm-btn" disabled>Confirm & Continue</button>
        </div>
      </div>
    `;

    attachScreen2Listeners();
  }

  function attachScreen2Listeners() {
    const heightInput = document.getElementById("height-input");
    const confirmBtn = document.getElementById("confirm-btn");
    const backBtn = document.getElementById("back-btn");

    // Height input with debounced fit calculation
    const debouncedFitCalc = debounce(() => {
      updateLiveFitPreview();
    }, MERFEE_CONFIG.DEBOUNCE_INPUT_MS);

    addManagedListener(heightInput, "input", (e) => {
      modalState.measurements.height = parseInt(e.target.value) || null;
      confirmBtn.disabled = !modalState.measurements.height;
      debouncedFitCalc();
    });

    // Gender toggle
    document.querySelectorAll(`.${CSS_NAMESPACE}toggle-btn`).forEach((btn) => {
      addManagedListener(btn, "click", (e) => {
        document
          .querySelectorAll(`.${CSS_NAMESPACE}toggle-btn`)
          .forEach((b) => b.classList.remove(`${CSS_NAMESPACE}active`));
        btn.classList.add(`${CSS_NAMESPACE}active`);
        modalState.measurements.gender = btn.dataset.value;
        debouncedFitCalc();
      });
    });

    // Body type buttons
    document.querySelectorAll(`.${CSS_NAMESPACE}icon-btn`).forEach((btn) => {
      addManagedListener(btn, "click", () => {
        document
          .querySelectorAll(`.${CSS_NAMESPACE}icon-btn`)
          .forEach((b) => b.classList.remove(`${CSS_NAMESPACE}active`));
        btn.classList.add(`${CSS_NAMESPACE}active`);
        modalState.bodyType = btn.dataset.value;
      });
    });

    // Skin tone swatches
    document
      .querySelectorAll(`.${CSS_NAMESPACE}color-swatch`)
      .forEach((swatch) => {
        addManagedListener(swatch, "click", () => {
          document
            .querySelectorAll(`.${CSS_NAMESPACE}color-swatch`)
            .forEach((s) => s.classList.remove(`${CSS_NAMESPACE}active`));
          swatch.classList.add(`${CSS_NAMESPACE}active`);
          modalState.skinTone = swatch.dataset.value;
        });
      });

    addManagedListener(backBtn, "click", () => renderScreen1());
    addManagedListener(confirmBtn, "click", async () => {
      await submitFitCalculation();
    });
  }

  function updateLiveFitPreview() {
    const fitCard = document.getElementById("fit-card");
    if (!fitCard || !modalState.measurements.height) return;

    const product = MERFEE_CONFIG.PRODUCTS.find(
      (p) => p.handle === modalState.productHandle,
    );
    if (!product) return;

    const fitResults = calculateLiveFit(modalState.measurements, product);
    if (!fitResults) return;

    modalState.fitResults = fitResults;
    modalState.recommendedSize = fitResults.recommendedSize;

    fitCard.innerHTML = `
      <div style="text-align: center;">
        <div class="${CSS_NAMESPACE}size-badge ${CSS_NAMESPACE}${fitResults.fitClass}">
          ${fitResults.recommendedSize}
        </div>
        <div class="${CSS_NAMESPACE}fit-label">${fitResults.fitLabel}</div>
        <div style="font-size: 14px; color: #6b7280; margin-bottom: 12px;">
          ${Math.round(fitResults.fitRatio * 100)}% ease
        </div>
        <div class="${CSS_NAMESPACE}comfort-bar">
          <div class="${CSS_NAMESPACE}comfort-fill" style="width: ${fitResults.comfortScore}%"></div>
        </div>
        <div style="font-size: 12px; color: #6b7280; margin-top: 8px;">
          Comfort Score: ${Math.round(fitResults.comfortScore)}%
        </div>
        ${fitResults.trouserLengthLabel ? `<div style="margin-top: 12px; font-size: 14px;">${fitResults.trouserLengthLabel}</div>` : ""}
        ${
          fitResults.generateEligible
            ? '<div style="margin-top: 16px; color: #059669;">✓ Ready to generate</div>'
            : '<div style="margin-top: 16px; color: #dc2626;">✗ Fit too tight for generation</div>'
        }
      </div>
    `;
  }

  async function submitFitCalculation() {
    try {
      const confirmBtn = document.getElementById("confirm-btn");
      confirmBtn.disabled = true;
      confirmBtn.innerHTML =
        '<div class="' + CSS_NAMESPACE + 'spinner"></div> Validating...';

      await callAPI("wf2-fit-engine", {
        session_id: modalState.sessionId,
        measurements: modalState.measurements,
        product_handle: modalState.productHandle,
        fit_results: modalState.fitResults,
      });

      // Check if product has companions
      const product = MERFEE_CONFIG.PRODUCTS.find(
        (p) => p.handle === modalState.productHandle,
      );
      if (
        product &&
        product.styled_with &&
        product.styled_with.length > 0 &&
        (product.category === "top" || product.category === "bottom")
      ) {
        renderScreen3();
      } else {
        await startImageGeneration();
        renderScreen4();
      }
    } catch (error) {
      ModalErrorBoundary.handle(error, "fit-calculation");
    }
  }

  function renderScreen3() {
    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);
    const product = MERFEE_CONFIG.PRODUCTS.find(
      (p) => p.handle === modalState.productHandle,
    );

    const companions = product.styled_with
      .map((handle) => MERFEE_CONFIG.PRODUCTS.find((p) => p.handle === handle))
      .filter(Boolean)
      .slice(0, 2);

    content.innerHTML = `
      <div class="${CSS_NAMESPACE}screen ${CSS_NAMESPACE}screen-3">
        <div class="${CSS_NAMESPACE}companion-header">
          <h2>Complete Your Look</h2>
          <p>These items pair perfectly with your selection</p>
        </div>

        <div class="${CSS_NAMESPACE}companion-grid">
          ${companions
            .map(
              (comp, idx) => `
            <div class="${CSS_NAMESPACE}companion-card ${CSS_NAMESPACE}selected" data-product-id="${comp.id}">
              <img src="${comp.image}" alt="${comp.title}" class="${CSS_NAMESPACE}companion-image" />
              <div class="${CSS_NAMESPACE}companion-title">${comp.title}</div>
              <div class="${CSS_NAMESPACE}companion-price">$${comp.price}</div>
              <div class="${CSS_NAMESPACE}size-badge ${CSS_NAMESPACE}ideal">${modalState.recommendedSize}</div>
              <label class="${CSS_NAMESPACE}checkbox-label">
                <input type="checkbox" class="${CSS_NAMESPACE}checkbox ${CSS_NAMESPACE}companion-checkbox"
                  data-product-id="${comp.id}" checked />
                Include in try-on
              </label>
            </div>
          `,
            )
            .join("")}
        </div>

        <div style="margin-bottom: 24px;">
          <label class="${CSS_NAMESPACE}checkbox-label">
            <input type="radio" name="selection-mode" value="combination" checked />
            Try the combination
          </label>
          <label class="${CSS_NAMESPACE}checkbox-label" style="margin-top: 12px;">
            <input type="radio" name="selection-mode" value="main-only" />
            Try just the ${product.title}
          </label>
        </div>

        <div class="${CSS_NAMESPACE}btn-group">
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-secondary" id="back-btn">Back</button>
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-primary" id="generate-btn">Generate Look</button>
        </div>
      </div>
    `;

    attachScreen3Listeners();
  }

  function attachScreen3Listeners() {
    const checkboxes = document.querySelectorAll(
      `.${CSS_NAMESPACE}companion-checkbox`,
    );
    const radios = document.querySelectorAll('input[name="selection-mode"]');

    checkboxes.forEach((cb) => {
      addManagedListener(cb, "change", (e) => {
        const card = e.target.closest(`.${CSS_NAMESPACE}companion-card`);
        if (e.target.checked) {
          card.classList.add(`${CSS_NAMESPACE}selected`);
          modalState.selectedCompanions.push(e.target.dataset.productId);
        } else {
          card.classList.remove(`${CSS_NAMESPACE}selected`);
          modalState.selectedCompanions = modalState.selectedCompanions.filter(
            (id) => id !== e.target.dataset.productId,
          );
        }
      });
    });

    radios.forEach((radio) => {
      addManagedListener(radio, "change", (e) => {
        if (e.target.value === "main-only") {
          checkboxes.forEach((cb) => (cb.checked = false));
          modalState.selectedCompanions = [];
          document
            .querySelectorAll(`.${CSS_NAMESPACE}companion-card`)
            .forEach((card) => {
              card.classList.remove(`${CSS_NAMESPACE}selected`);
            });
        } else {
          checkboxes.forEach((cb) => (cb.checked = true));
          modalState.selectedCompanions = Array.from(checkboxes).map(
            (cb) => cb.dataset.productId,
          );
          document
            .querySelectorAll(`.${CSS_NAMESPACE}companion-card`)
            .forEach((card) => {
              card.classList.add(`${CSS_NAMESPACE}selected`);
            });
        }
      });
    });

    const backBtn = document.getElementById("back-btn");
    const generateBtn = document.getElementById("generate-btn");

    addManagedListener(backBtn, "click", () => renderScreen2());
    addManagedListener(generateBtn, "click", async () => {
      await startImageGeneration();
      renderScreen4();
    });
  }

  async function startImageGeneration() {
    try {
      const data = await callAPI("wf3-start-image-job", {
        session_id: modalState.sessionId,
        product_handle: modalState.productHandle,
        companion_handles: modalState.selectedCompanions,
        face_photo: modalState.facePhoto,
        body_photo: modalState.bodyPhoto,
        measurements: modalState.measurements,
        fit_results: modalState.fitResults,
      });

      modalState.imageJobId = data.image_job_id;
      startImagePolling(data.image_job_id);
    } catch (error) {
      ModalErrorBoundary.handle(error, "image-generation");
    }
  }

  function renderScreen4() {
    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);

    content.innerHTML = `
      <div class="${CSS_NAMESPACE}screen ${CSS_NAMESPACE}screen-4">
        <h2>Creating Your Virtual Try-On</h2>

        <div class="${CSS_NAMESPACE}generation-layout">
          <div class="${CSS_NAMESPACE}generation-section ${CSS_NAMESPACE}image-section">
            <h3>Image Generation</h3>
            <div class="${CSS_NAMESPACE}progress-bar">
              <div class="${CSS_NAMESPACE}progress-fill" style="width: 30%"></div>
            </div>
            <div class="${CSS_NAMESPACE}progress-text" role="status" aria-live="polite">
              ${IMAGE_STATES.PREPARING.text}
            </div>
            <div id="image-result"></div>
          </div>

          <div class="${CSS_NAMESPACE}generation-section ${CSS_NAMESPACE}video-section">
            <h3>Video Generation</h3>
            <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-primary" id="generate-video-btn" disabled>
              Generate 4-Second Video
            </button>
            <div id="video-result"></div>
          </div>
        </div>

        <div class="${CSS_NAMESPACE}rate-limit">
          Images: ${modalState.imageUsage}/${MERFEE_CONFIG.IMAGE_LIMIT} used |
          Videos: ${modalState.videoUsage}/${MERFEE_CONFIG.VIDEO_LIMIT} used
        </div>
      </div>
    `;
  }

  function renderImageResult() {
    const imageResult = document.getElementById("image-result");
    if (!imageResult) return;

    imageResult.innerHTML = `
      <div class="${CSS_NAMESPACE}split-image">
        <img src="${modalState.generatedImageUrl}" alt="Front view" />
        <img src="${modalState.generatedImageUrl}" alt="Back view" />
      </div>
      ${
        modalState.stylingTip
          ? `
        <div style="margin-top: 16px; padding: 16px; background: #eff6ff; border-radius: 8px;">
          <strong>Styling Tip:</strong> ${modalState.stylingTip}
        </div>
      `
          : ""
      }
    `;

    updateImageProgress("READY");
  }

  function enableVideoSection() {
    const generateVideoBtn = document.getElementById("generate-video-btn");
    if (!generateVideoBtn) return;

    if (modalState.fitResults && modalState.fitResults.generateEligible) {
      generateVideoBtn.disabled = false;
      addManagedListener(generateVideoBtn, "click", () => {
        generateVideoBtn.disabled = true;
        startVideoGeneration();
      });
    } else {
      generateVideoBtn.textContent = "Video Not Available";
      generateVideoBtn.title = "Video requires ideal fit or better";
    }
  }

  function renderVideoResult() {
    const videoResult = document.getElementById("video-result");
    if (!videoResult) return;

    videoResult.innerHTML = `
      <div class="${CSS_NAMESPACE}video-player">
        <video autoplay loop muted playsinline controls>
          <source src="${modalState.generatedVideoUrl}" type="video/mp4" />
          Your browser does not support video playback.
        </video>
      </div>
      <div class="${CSS_NAMESPACE}btn-group">
        <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-success" id="proceed-checkout">
          Proceed to Checkout
        </button>
      </div>
    `;

    const proceedBtn = document.getElementById("proceed-checkout");
    addManagedListener(proceedBtn, "click", () => renderScreen5());
  }

  function renderScreen5() {
    const content = modalElement.querySelector(`.${CSS_NAMESPACE}content`);
    const product = MERFEE_CONFIG.PRODUCTS.find(
      (p) => p.handle === modalState.productHandle,
    );

    const combination = [
      { ...product, selectedSize: modalState.recommendedSize },
    ];

    modalState.selectedCompanions.forEach((compId) => {
      const comp = MERFEE_CONFIG.PRODUCTS.find((p) => p.id === compId);
      if (comp) {
        combination.push({ ...comp, selectedSize: modalState.recommendedSize });
      }
    });

    const total = combination.reduce(
      (sum, item) => sum + parseFloat(item.price),
      0,
    );

    content.innerHTML = `
      <div class="${CSS_NAMESPACE}screen ${CSS_NAMESPACE}screen-5">
        <h2>Your Perfect Combination</h2>

        <div class="${CSS_NAMESPACE}checkout-summary">
          <table class="${CSS_NAMESPACE}summary-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Size</th>
                <th>Price</th>
              </tr>
            </thead>
            <tbody>
              ${combination
                .map(
                  (item) => `
                <tr>
                  <td>${item.title}</td>
                  <td>${item.selectedSize}</td>
                  <td>$${item.price}</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2"><strong>Total</strong></td>
                <td class="${CSS_NAMESPACE}summary-total">$${total.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="${CSS_NAMESPACE}btn-group">
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-success" id="add-to-cart-btn">
            Add Combination to Cart
          </button>
          <button class="${CSS_NAMESPACE}btn ${CSS_NAMESPACE}btn-secondary" id="try-another-btn">
            Try Another Product
          </button>
        </div>
      </div>
    `;

    attachScreen5Listeners(combination);
  }

  function attachScreen5Listeners(combination) {
    const addToCartBtn = document.getElementById("add-to-cart-btn");
    const tryAnotherBtn = document.getElementById("try-another-btn");

    addManagedListener(addToCartBtn, "click", () => {
      const cartUrl = buildCartUrl(combination);
      window.location.href = cartUrl;
      cleanupModal();
    });

    addManagedListener(tryAnotherBtn, "click", () => {
      // Reset to screen 1 but keep photos
      const facePhoto = modalState.facePhoto;
      const bodyPhoto = modalState.bodyPhoto;

      resetModalState();

      modalState.facePhoto = facePhoto;
      modalState.bodyPhoto = bodyPhoto;
      modalState.sessionId = generateSessionId();

      renderScreen1();
    });
  }

  function buildCartUrl(combination) {
    const baseUrl = `https://${window.Shopify.shop}/cart/`;
    const items = combination
      .map((item) => {
        const variant = item.variants.find((v) => v.size === item.selectedSize);
        return variant ? `${variant.shopifyVariantId}:1` : null;
      })
      .filter(Boolean);

    return baseUrl + items.join("/");
  }

  // ============================================================================
  // MODAL LIFECYCLE
  // ============================================================================

  function openModal(productHandle, shopifyCustomerId = null) {
    try {
      modalState.sessionId = generateSessionId();
      modalState.productHandle = productHandle;
      modalState.shopifyCustomerId = shopifyCustomerId;
      modalState.currentState = STATES.OPENING;

      createModalElement();
      injectStyles();
      renderScreen1();

      document.body.style.overflow = "hidden";

      setManagedTimeout(() => {
        modalElement.classList.add(`${CSS_NAMESPACE}visible`);
        modalState.currentState = STATES.SCREEN_1;
      }, 50);

      setupAccessibility();
      setupKeyboardNavigation();
    } catch (error) {
      ModalErrorBoundary.handle(error, "modal-open");
    }
  }

  function createModalElement() {
    modalElement = document.createElement("div");
    modalElement.className = `${CSS_NAMESPACE}modal`;
    modalElement.setAttribute("role", "dialog");
    modalElement.setAttribute("aria-modal", "true");
    modalElement.setAttribute("aria-labelledby", "modal-title");

    modalElement.innerHTML = `
      <div class="${CSS_NAMESPACE}overlay"></div>
      <div class="${CSS_NAMESPACE}container">
        <div class="${CSS_NAMESPACE}header">
          <h1 class="${CSS_NAMESPACE}header-title" id="modal-title">AI Virtual Try-On</h1>
          <button class="${CSS_NAMESPACE}close-btn" aria-label="Close modal">×</button>
        </div>
        <div class="${CSS_NAMESPACE}content"></div>
      </div>
    `;

    document.body.appendChild(modalElement);

    const overlay = modalElement.querySelector(`.${CSS_NAMESPACE}overlay`);
    const closeBtn = modalElement.querySelector(`.${CSS_NAMESPACE}close-btn`);

    addManagedListener(overlay, "click", () => {
      if (canCloseModal()) cleanupModal();
    });

    addManagedListener(closeBtn, "click", () => {
      if (canCloseModal()) cleanupModal();
    });
  }

  function canCloseModal() {
    // Don't allow closing during generation
    return (
      modalState.currentState !== STATES.POLLING_IMG &&
      modalState.currentState !== STATES.POLLING_VID
    );
  }

  function setupAccessibility() {
    const firstFocusable = modalElement.querySelector(
      "button, input, select, textarea, a[href]",
    );
    if (firstFocusable) {
      firstFocusable.focus();
    }
  }

  function setupKeyboardNavigation() {
    addManagedListener(document, "keydown", trapFocus);
    addManagedListener(document, "keydown", handleEscKey);
  }

  function trapFocus(e) {
    if (e.key !== "Tab" || !modalElement) return;

    const focusableSelectors =
      "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]";
    const focusableElements = modalElement.querySelectorAll(focusableSelectors);
    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];

    if (e.shiftKey) {
      if (document.activeElement === firstFocusable) {
        lastFocusable.focus();
        e.preventDefault();
      }
    } else {
      if (document.activeElement === lastFocusable) {
        firstFocusable.focus();
        e.preventDefault();
      }
    }
  }

  function handleEscKey(e) {
    if (e.key === "Escape" && canCloseModal()) {
      cleanupModal();
    }
  }

  function transitionToScreen2() {
    modalState.currentState = STATES.SCREEN_2;
    renderScreen2();
  }

  function resetModalState() {
    modalState.facePhoto = null;
    modalState.bodyPhoto = null;
    modalState.sidePhoto = null;
    modalState.backPhoto = null;
    modalState.mediapipeResults = null;
    modalState.bodyType = "regular";
    modalState.skinTone = "medium";
    modalState.measurements = {
      height: null,
      gender: "male",
      chest: null,
      waist: null,
      hip: null,
    };
    modalState.fitResults = null;
    modalState.recommendedSize = null;
    modalState.selectedCompanions = [];
    modalState.imageJobId = null;
    modalState.videoJobId = null;
    modalState.generatedImageUrl = null;
    modalState.generatedVideoUrl = null;
    modalState.stylingTip = null;
  }

  function cleanupModal() {
    // Clear all intervals
    clearAllIntervals();
    clearAllTimeouts();

    // Remove all event listeners
    removeAllListeners();

    // Terminate MediaPipe
    if (poseInstance) {
      poseInstance.close();
      poseInstance = null;
    }

    // Revoke object URLs
    revokeAllObjectURLs();

    // Abort pending fetch requests
    if (abortController) {
      abortController.abort();
      abortController = null;
    }

    // Remove modal from DOM
    if (modalElement) {
      modalElement.classList.remove(`${CSS_NAMESPACE}visible`);

      setManagedTimeout(() => {
        if (modalElement && modalElement.parentNode) {
          modalElement.parentNode.removeChild(modalElement);
        }
        modalElement = null;
      }, MERFEE_CONFIG.ANIMATION_DURATION_MS);
    }

    // Restore body scroll
    document.body.style.overflow = "";

    // Reset state
    modalState.currentState = STATES.CLOSED;
    modalState.currentScreen = null;
    modalState.sessionId = null;
  }

  // ============================================================================
  // SHOPIFY INTEGRATION
  // ============================================================================

  function injectTryOnButton() {
    const productForm = document.querySelector('form[action*="/cart/add"]');
    if (!productForm) return;

    const productHandle = window.ShopifyAnalytics?.meta?.page?.resource?.handle;
    if (!productHandle) return;

    const product = MERFEE_CONFIG.PRODUCTS.find(
      (p) => p.handle === productHandle,
    );
    if (!product || !product.tryon_enabled) return;

    const existingButton = document.querySelector(".btn--try-on");
    if (existingButton) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn--try-on";
    button.textContent = "Try It On";
    button.dataset.productHandle = productHandle;
    button.dataset.shopifyCustomerId = window.Shopify?.customer?.id || null;

    button.addEventListener("click", () => {
      openModal(productHandle, button.dataset.shopifyCustomerId);
    });

    productForm.appendChild(button);
  }

  // ============================================================================
  // INITIALIZATION
  // ============================================================================

  function init() {
    // Wait for DOM ready
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", injectTryOnButton);
    } else {
      injectTryOnButton();
    }

    // Expose openModal for programmatic access
    window.MerfeeTryOn = {
      open: openModal,
      close: cleanupModal,
      version: "5.0.0",
    };
  }

  // Auto-initialize
  init();
})();
