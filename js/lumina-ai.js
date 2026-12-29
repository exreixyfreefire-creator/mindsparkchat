/* ============================================================
   LUMINA AI v5.7 — PURE GEMINI-STYLE LIQUID GLASS + ADMIN AGENT
   Built exclusively for Lumina Edu LK (Zero unrelated changes)
   - Fixed iPhone Top-Bar spacing (zero overlap)
   - Pure Gemini Chat UI (subtle dark user pill + borderless AI editorial stream)
   - Smooth word-by-word typing animation with glowing prism cursor
   - Copy & Edit/Resend on every user message
   - Direct Gallery / Files download for Photo, Video, Music, PDF, ZIP, HTML
   - Completion Notification Banner + Browser/PWA OS Notification
   - Admin-Only Live Site Control (Firebase Instant + GitHub Surgical Code Editor)
   ============================================================ */

(() => {
  if (window.LuminaAI) return;

  const API_BASE = "https://lumina-edu-lk-core.onrender.com";
  function getActiveUid() {
    return (
      window.LuminaFirebase?.profile?.uid ||
      window.firebase?.auth?.()?.currentUser?.uid ||
      localStorage.getItem("lumina_last_uid") ||
      "guest"
    );
  }
  const keyChats = () => `lumina_ai_sessions_v61_${getActiveUid()}`;
  const keyNotebooks = () => `lumina_ai_notebooks_v61_${getActiveUid()}`;
  const keyLibrary = () => `lumina_ai_library_v61_${getActiveUid()}`;
  const keyScheduled = () => `lumina_ai_scheduled_v61_${getActiveUid()}`;
  const keyPrefs = () => `lumina_ai_prefs_v61_${getActiveUid()}`;
  const keyMemory = () => `lumina_ai_memory_v61_${getActiveUid()}`;

  const KATEX_CSS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
  const KATEX_JS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
  const KATEX_AUTO = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js";

  const STYLES = `
    @keyframes laiFloat {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
      50% { transform: translate3d(0, -4px, 0) scale(1.03); }
    }
    @keyframes laiPrismSpin {
      0% { transform: rotate(0deg) scale(1); }
      50% { transform: rotate(180deg) scale(1.06); }
      100% { transform: rotate(360deg) scale(1); }
    }
    @keyframes laiPulse {
      0% { transform: scale(0.95); opacity: 0.75; }
      75% { transform: scale(1.26); opacity: 0; }
      100% { transform: scale(1.26); opacity: 0; }
    }
    @keyframes laiFadeUp {
      from { opacity: 0; transform: translate3d(0, 8px, 0); }
      to { opacity: 1; transform: translate3d(0, 0, 0); }
    }
    @keyframes laiCaretBlink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0.15; }
    }
    @keyframes laiNotifDrop {
      from { opacity: 0; transform: translate3d(-50%, -18px, 0) scale(0.96); }
      to { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    }

    /* Exclusive Lumina AI Floating Logo Button + Label (Hidden on Splash & Chat) */
    .lai-fab-wrap {
      position: fixed;
      right: 16px;
      bottom: calc(84px + env(safe-area-inset-bottom, 0px));
      z-index: 9990;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      will-change: transform, opacity;
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease, visibility 0.22s ease;
      animation: laiFloat 3.8s ease-in-out infinite;
    }
    .lai-fab-wrap.lai-hidden {
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
      transform: translate3d(0, 18px, 0) scale(0.75) !important;
      animation: none !important;
    }
    .lai-fab {
      width: 58px;
      height: 58px;
      padding: 4px;
      border-radius: 50%;
      border: 1.5px solid color-mix(in srgb, var(--accent, #38bdf8) 82%, white);
      background: radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--accent, #38bdf8) 28%, #071222), #020612 78%);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      box-shadow:
        0 0 22px color-mix(in srgb, var(--accent, #38bdf8) 58%, transparent),
        0 10px 28px color-mix(in srgb, var(--accent-2, var(--accent, #38bdf8)) 42%, transparent),
        inset 0 0 14px color-mix(in srgb, var(--accent, #38bdf8) 38%, transparent);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      overflow: hidden;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s ease, border-color 0.3s ease;
    }
    .lai-fab img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
      display: block;
    }
    .lai-fab:hover {
      transform: scale(1.08);
      box-shadow:
        0 0 30px color-mix(in srgb, var(--accent, #38bdf8) 82%, transparent),
        0 12px 34px color-mix(in srgb, var(--accent-2, var(--accent, #38bdf8)) 55%, transparent);
    }
    .lai-fab:active { transform: scale(0.93); }
    .lai-fab-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.3px;
      color: #f8fafc;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(5, 10, 22, 0.84);
      border: 1px solid color-mix(in srgb, var(--accent, #38bdf8) 55%, transparent);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
      pointer-events: none;
      white-space: nowrap;
    }

    /* Interactive UI Color Switcher Card */
    .lai-color-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 10px;
    }
    .lai-color-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 13px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.06);
      color: #f8fafc;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
    }
    .lai-color-btn:hover { transform: translateY(-1px); border-color: rgba(255, 255, 255, 0.42); background: rgba(255, 255, 255, 0.12); }
    .lai-color-btn.selected { border-color: #38bdf8; box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.35); }
    .lai-color-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      flex-shrink: 0;
      box-shadow: 0 0 10px currentColor;
    }

    /* @ Mention Autocomplete Popup & DM Pill */
    .lai-mention-menu {
      position: absolute;
      left: 14px;
      right: 14px;
      bottom: calc(100% + 8px);
      max-height: 230px;
      overflow-y: auto;
      border-radius: 18px;
      background: rgba(12, 16, 28, 0.96);
      border: 1px solid rgba(56, 189, 248, 0.35);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
      padding: 6px;
      display: none;
      z-index: 50;
    }
    .lai-mention-menu.open { display: block; animation: laiFadeUp 0.15s ease; }
    .lai-mention-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 12px;
      border: none;
      background: transparent;
      color: #f8fafc;
      text-align: left;
      cursor: pointer;
    }
    .lai-mention-item:hover { background: rgba(56, 189, 248, 0.16); }
    .lai-mention-ava {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: linear-gradient(135deg, #38bdf8, #6366f1);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }
    .lai-mention-ava img { width: 100%; height: 100%; object-fit: cover; }
    .lai-dm-banner {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 12px;
      margin-bottom: 6px;
      border-radius: 14px;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(56, 189, 248, 0.4);
      color: #e0f2fe;
      font-size: 12.5px;
      font-weight: 600;
    }
    .lai-dm-banner.open { display: flex; }
    .lai-dm-banner button {
      border: none;
      background: rgba(255,255,255,0.14);
      color: #fff;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 11px;
    }

    /* Full-Screen Lumina AI Shell */
    .lai-shell {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translate3d(0, 16px, 0) scale(0.985);
      transition: opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1), transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.24s ease;
      will-change: transform, opacity;
      contain: layout style;
      background:
        radial-gradient(ellipse 85% 42% at 50% 100%, rgba(79, 70, 229, 0.28), transparent 68%),
        radial-gradient(circle at 14% 8%, rgba(56, 189, 248, 0.14), transparent 38%),
        radial-gradient(circle at 86% 12%, rgba(192, 38, 211, 0.12), transparent 40%),
        #05070d;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Noto Sans Sinhala', 'Segoe UI', sans-serif;
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
      overflow: hidden;
    }
    .lai-shell.open {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translate3d(0, 0, 0) scale(1);
    }

    /* Completion Notification Banner (Works even after closing Lumina AI) */
    .lai-notif-banner {
      position: fixed;
      top: calc(14px + env(safe-area-inset-top, 0px));
      left: 50%;
      transform: translate3d(-50%, 0, 0);
      z-index: 100020;
      max-width: min(92vw, 420px);
      display: none;
      align-items: center;
      gap: 10px;
      padding: 11px 16px;
      border-radius: 18px;
      border: 1px solid rgba(125, 211, 252, 0.45);
      background: rgba(11, 17, 32, 0.94);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      color: #f8fafc;
      cursor: pointer;
    }
    .lai-notif-banner.show { display: flex; animation: laiNotifDrop 0.25s ease both; }
    .lai-notif-dot {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: linear-gradient(135deg, #38bdf8, #8b5cf6);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      flex-shrink: 0;
    }

    /* Top Bar — Clean Non-Overlapping Mobile Layout */
    .lai-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 10px 12px;
      background: rgba(10, 14, 24, 0.54);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      flex-shrink: 0;
    }
    .lai-top-left {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .lai-back-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid rgba(125, 211, 252, 0.32);
      background: rgba(56, 189, 248, 0.14);
      color: #e0f2fe;
      font-size: 11.5px;
      font-weight: 700;
      padding: 6px 10px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
    }
    .lai-back-btn:hover { background: rgba(56, 189, 248, 0.26); }

    .lai-circle-btn {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.07);
      color: #f8fafc;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      font-size: 14px;
    }
    .lai-circle-btn:hover { background: rgba(255, 255, 255, 0.15); }

    .lai-model-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.06);
      color: #f1f5f9;
      font-size: 12.5px;
      font-weight: 600;
      padding: 6px 10px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lai-model-pill span.lai-tier { color: #7dd3fc; font-weight: 500; }

    .lai-top-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .lai-avatar {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 1.5px solid rgba(168, 85, 247, 0.65);
      background: linear-gradient(135deg, #38bdf8, #8b5cf6);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }
    .lai-avatar img { width: 100%; height: 100%; object-fit: cover; }

    /* Main Stage */
    .lai-messages {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 18px 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      max-width: 820px;
      width: 100%;
      margin: 0 auto;
    }

    /* Welcome Hero */
    .lai-welcome {
      margin: auto;
      width: 100%;
      max-width: 500px;
      text-align: center;
      padding: 18px 6px 8px;
      animation: laiFadeUp 0.28s ease both;
    }
    .lai-prism-star {
      width: 58px;
      height: 58px;
      margin: 0 auto 16px;
      border-radius: 50%;
      background: conic-gradient(from 0deg, #38bdf8, #818cf8, #e879f9, #22d3ee, #38bdf8);
      padding: 2.5px;
      box-shadow: 0 0 36px rgba(56, 189, 248, 0.42);
      animation: laiPrismSpin 9s linear infinite;
    }
    .lai-prism-star-inner {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background: rgba(6, 10, 20, 0.88);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #7dd3fc;
    }
    .lai-welcome-title {
      font-size: 26px;
      font-weight: 800;
      line-height: 1.24;
      letter-spacing: -0.025em;
      margin: 0 0 6px;
      background: linear-gradient(95deg, #ffffff 10%, #bae6fd 52%, #d8b4fe 92%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .lai-welcome-name {
      font-size: 15.5px;
      font-weight: 600;
      color: #7dd3fc;
      margin: 0 0 22px;
    }
    .lai-suggest-list { display: flex; flex-direction: column; gap: 9px; text-align: left; }
    .lai-suggest-btn {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 13px 15px;
      border-radius: 18px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.055);
      color: #e2e8f0;
      font-size: 13.8px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .lai-suggest-btn:hover {
      background: rgba(56, 189, 248, 0.14);
      border-color: rgba(125, 211, 252, 0.36);
    }

    /* PURE GEMINI-STYLE MESSAGES (No WhatsApp Two-Color Bubbles!) */
    .lai-turn-user {
      align-self: flex-end;
      max-width: 86%;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 5px;
      animation: laiFadeUp 0.18s ease both;
    }
    .lai-user-pill {
      padding: 11px 16px;
      border-radius: 22px;
      border-bottom-right-radius: 6px;
      background: rgba(255, 255, 255, 0.105);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #f8fafc;
      font-size: 14.8px;
      line-height: 1.55;
      word-break: break-word;
    }
    .lai-user-actions {
      display: flex;
      gap: 6px;
      opacity: 0.78;
    }
    .lai-user-actions button {
      border: none;
      background: rgba(255, 255, 255, 0.07);
      color: #cbd5e1;
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 999px;
      cursor: pointer;
    }
    .lai-user-actions button:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }

    /* Pure Gemini Borderless Editorial AI Response */
    .lai-turn-model {
      align-self: stretch;
      display: flex;
      gap: 11px;
      align-items: flex-start;
      animation: laiFadeUp 0.2s ease both;
    }
    .lai-model-spark {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: linear-gradient(135deg, rgba(56,189,248,0.22), rgba(168,85,247,0.28));
      border: 1px solid rgba(125, 211, 252, 0.38);
      color: #7dd3fc;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .lai-model-spark.thinking { animation: laiPrismSpin 2.4s linear infinite; }
    .lai-model-body {
      flex: 1;
      min-width: 0;
      color: #eef2f6;
      font-size: 15px;
      line-height: 1.66;
      word-break: break-word;
    }
    .lai-model-body pre {
      background: rgba(12, 16, 28, 0.85);
      padding: 12px;
      border-radius: 14px;
      overflow-x: auto;
      font-size: 12.5px;
      margin: 10px 0;
      border: 1px solid rgba(255, 255, 255, 0.1);
    }
    .lai-model-body .katex-display { overflow-x: auto; padding: 6px 0; }
    .lai-typing-caret {
      display: inline-block;
      width: 7px;
      height: 15px;
      margin-left: 3px;
      border-radius: 2px;
      vertical-align: -2px;
      background: linear-gradient(180deg, #38bdf8, #c084fc);
      animation: laiCaretBlink 0.75s infinite;
    }

    .lai-msg-tools {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }
    .lai-mini-btn {
      font-size: 11.5px;
      font-weight: 600;
      color: #bae6fd;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(125, 211, 252, 0.28);
      border-radius: 999px;
      padding: 4px 10px;
      cursor: pointer;
      text-decoration: none;
    }
    .lai-mini-btn:hover { background: rgba(56, 189, 248, 0.24); }

    /* Action & Admin Approval Cards */
    .lai-action-card {
      margin-top: 12px;
      padding: 13px 15px;
      border-radius: 16px;
      background: linear-gradient(135deg, rgba(56,189,248,0.14), rgba(168,85,247,0.14));
      border: 1px solid rgba(125, 211, 252, 0.38);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lai-action-title { font-weight: 700; font-size: 13.5px; color: #e0f2fe; }
    .lai-action-sub { font-size: 12.5px; color: #cbd5e1; line-height: 1.45; }
    .lai-diff-box {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      background: rgba(0, 0, 0, 0.52);
      padding: 9px;
      border-radius: 10px;
      max-height: 160px;
      overflow: auto;
      white-space: pre-wrap;
      border: 1px solid rgba(255, 255, 255, 0.1);
    }
    .lai-action-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .lai-action-cta {
      border: none;
      border-radius: 11px;
      padding: 7px 14px;
      font-size: 12.5px;
      font-weight: 700;
      color: #fff;
      background: linear-gradient(135deg, #0ea5e9, #8b5cf6);
      cursor: pointer;
    }
    .lai-action-cta:disabled { opacity: 0.6; cursor: default; }

    .lai-gen-img, .lai-gen-video {
      max-width: 100%;
      border-radius: 16px;
      margin-top: 8px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: #000;
    }

    /* Bottom Dock */
    .lai-dock {
      position: relative;
      flex-shrink: 0;
      max-width: 820px;
      width: 100%;
      margin: 0 auto;
      padding: 6px 14px 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .lai-mode-row {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .lai-seg {
      display: inline-flex;
      padding: 3px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .lai-seg-btn {
      border: none;
      background: transparent;
      color: #cbd5e1;
      font-size: 13px;
      font-weight: 600;
      padding: 6px 18px;
      border-radius: 999px;
      cursor: pointer;
    }
    .lai-seg-btn.active { background: rgba(255, 255, 255, 0.18); color: #fff; }
    .lai-active-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(192, 38, 211, 0.24);
      border: 1px solid rgba(232, 121, 249, 0.55);
      color: #f5d0fe;
    }
    .lai-active-chip button { background: none; border: none; color: #f5d0fe; cursor: pointer; }

    .lai-attachments { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
    .lai-file-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      background: rgba(255, 255, 255, 0.12);
      padding: 4px 10px;
      border-radius: 999px;
    }

    .lai-quote-bar {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 14px;
      margin-bottom: 8px;
      border-radius: 22px;
      background: color-mix(in srgb, var(--accent, #38bdf8) 14%, rgba(15, 23, 42, 0.88));
      border: 1px solid color-mix(in srgb, var(--accent, #38bdf8) 42%, transparent);
      border-left: 3px solid var(--accent, #38bdf8);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      animation: laiQuoteSlideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lai-quote-bar.hidden { display: none !important; }
    @keyframes laiQuoteSlideIn {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .lai-quote-meta { min-width: 0; flex: 1; }
    .lai-quote-sender { font-size: 11.5px; font-weight: 700; color: var(--accent, #38bdf8); margin-bottom: 2px; }
    .lai-quote-text { font-size: 12.5px; color: #e2e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lai-quote-close {
      width: 26px; height: 26px; border-radius: 50%; border: none;
      background: rgba(255,255,255,0.1); color: #cbd5e1; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .lai-composer {
      width: 100%;
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 32px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(18, 24, 42, 0.86);
      backdrop-filter: blur(26px);
      -webkit-backdrop-filter: blur(26px);
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.14);
      transition: border-color 0.24s ease, box-shadow 0.24s ease;
    }
    .lai-composer:focus-within {
      border-color: color-mix(in srgb, var(--accent, #38bdf8) 65%, rgba(255,255,255,0.2));
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5), 0 0 0 3px color-mix(in srgb, var(--accent, #38bdf8) 18%, transparent);
    }
    .lai-input {
      flex: 1;
      resize: none;
      max-height: 120px;
      min-height: 36px;
      border: none;
      background: transparent;
      color: #fff;
      padding: 8px 4px;
      font-size: 15px;
      line-height: 1.4;
      outline: none;
    }
    .lai-input::placeholder { color: #94a3b8; }

    .lai-mic-btn {
      position: relative;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      font-size: 16px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lai-mic-btn.recording { background: rgba(239, 68, 68, 0.35); color: #fecaca; }
    .lai-mic-btn.recording::after {
      content: "";
      position: absolute;
      inset: -3px;
      border-radius: 50%;
      border: 2px solid rgba(248, 113, 113, 0.8);
      animation: laiPulse 1.1s ease-out infinite;
    }
    .lai-send-btn {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: linear-gradient(135deg, #38bdf8, #8b5cf6);
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lai-send-btn:disabled { opacity: 0.45; cursor: not-allowed; }

    /* Plus Sheet & Left Drawer */
    .lai-plus-sheet {
      position: absolute;
      left: 16px;
      bottom: calc(82px + env(safe-area-inset-bottom, 0px));
      z-index: 30;
      min-width: 240px;
      padding: 8px;
      border-radius: 20px;
      background: rgba(15, 20, 34, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      display: none;
      flex-direction: column;
      gap: 4px;
    }
    .lai-plus-sheet.open { display: flex; animation: laiFadeUp 0.16s ease both; }
    .lai-sheet-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      border: none;
      background: transparent;
      color: #f1f5f9;
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }
    .lai-sheet-item:hover { background: rgba(255, 255, 255, 0.09); }

    .lai-drawer-backdrop {
      position: absolute;
      inset: 0;
      z-index: 40;
      background: rgba(0, 0, 0, 0.58);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.22s ease, visibility 0.22s ease;
    }
    .lai-drawer-backdrop.open { opacity: 1; visibility: visible; pointer-events: auto; }

    .lai-drawer {
      position: absolute;
      top: 0;
      left: 0;
      bottom: 0;
      width: min(86vw, 345px);
      z-index: 50;
      display: flex;
      flex-direction: column;
      background: rgba(5, 7, 13, 0.96);
      backdrop-filter: blur(28px);
      -webkit-backdrop-filter: blur(28px);
      border-right: 1px solid rgba(255, 255, 255, 0.1);
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
      transform: translate3d(-102%, 0, 0);
      will-change: transform;
      transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lai-drawer.open { transform: translate3d(0, 0, 0); }

    .lai-drawer-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px; }
    .lai-drawer-brand {
      font-size: 20px;
      font-weight: 700;
      background: linear-gradient(90deg, #fff, #7dd3fc);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .lai-drawer-pill-btns {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.09);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .lai-drawer-pill-btns button {
      width: 30px; height: 30px; border-radius: 50%; border: none; background: transparent; color: #f8fafc; cursor: pointer;
    }
    .lai-drawer-search {
      margin: 0 14px 8px;
      padding: 9px 13px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.07);
      color: #fff;
      font-size: 13.5px;
      outline: none;
      display: none;
    }
    .lai-drawer-search.open { display: block; }
    .lai-drawer-scroll { flex: 1; overflow-y: auto; padding: 4px 12px 14px; }
    .lai-menu-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 11px 12px;
      border-radius: 14px;
      border: none;
      background: transparent;
      color: #f1f5f9;
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }
    .lai-menu-item:hover { background: rgba(255, 255, 255, 0.08); }
    .lai-menu-icon { width: 22px; text-align: center; opacity: 0.88; font-size: 16px; }
    .lai-sec-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 14px 12px 6px; color: #94a3b8; font-size: 13.5px; font-weight: 600;
    }
    .lai-sec-head button {
      border: none; background: transparent; color: #cbd5e1; font-size: 18px; cursor: pointer; padding: 2px 6px; border-radius: 8px;
    }
    .lai-history-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 11px 14px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: #e2e8f0;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }
    .lai-history-item:hover { background: rgba(255, 255, 255, 0.07); }
    .lai-history-item.active { background: rgba(255, 255, 255, 0.12); color: #fff; font-weight: 600; }
    .lai-history-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
    .lai-draft-tag {
      font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
      background: rgba(250, 204, 21, 0.2); color: #fde047; border: 1px solid rgba(250, 204, 21, 0.4); flex-shrink: 0;
    }
    .lai-del-chat { background: none; border: none; color: #64748b; font-size: 13px; cursor: pointer; padding: 2px 4px; }
    .lai-del-chat:hover { color: #f87171; }
    .lai-drawer-foot {
      display: flex; align-items: center; justify-content: space-between;
      padding: 12px 16px; border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .lai-new-chat-pill {
      display: inline-flex; align-items: center; gap: 8px; border: none; border-radius: 999px;
      padding: 10px 20px; font-size: 14.5px; font-weight: 700; color: #fff;
      background: linear-gradient(135deg, #2563eb, #3b82f6, #7c3aed); cursor: pointer;
    }

    /* Sub-Modal */
    .lai-submodal {
      position: absolute;
      inset: 0;
      z-index: 70;
      background: rgba(5, 8, 16, 0.96);
      backdrop-filter: blur(26px);
      -webkit-backdrop-filter: blur(26px);
      display: none;
      flex-direction: column;
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .lai-submodal.open { display: flex; animation: laiFadeUp 0.18s ease both; }
    .lai-submodal-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 13px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .lai-submodal-body { flex: 1; overflow-y: auto; padding: 16px; }
    .lai-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(155px, 1fr)); gap: 12px; }
    .lai-lib-card {
      background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px; padding: 10px; display: flex; flex-direction: column; gap: 8px;
    }
    .lai-lib-card img, .lai-lib-card video { width: 100%; height: 120px; object-fit: cover; border-radius: 10px; background: #000; }
    .lai-preview-iframe { width: 100%; height: 100%; border: none; background: #fff; border-radius: 12px; }
  `;

  function loadKaTeX() {
    if (window.__laiKaTeXLoaded || window.renderMathInElement) return;
    window.__laiKaTeXLoaded = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = KATEX_CSS;
    document.head.appendChild(link);
    const s1 = document.createElement("script");
    s1.src = KATEX_JS;
    s1.defer = true;
    s1.onload = () => {
      const s2 = document.createElement("script");
      s2.src = KATEX_AUTO;
      s2.defer = true;
      document.head.appendChild(s2);
    };
    document.head.appendChild(s1);
  }

  function renderMath(el) {
    if (typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true },
        ],
        throwOnError: false,
      });
    } catch {}
  }

  function esc(str) {
    return String(str || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  }

  function readJson(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function getUserProfile() {
    const p = window.LuminaFirebase?.profile;
    const fbUser = window.firebase?.auth?.()?.currentUser;
    return {
      name: p?.name || fbUser?.displayName || "Student",
      dp: p?.dp || fbUser?.photoURL || "",
      isAdmin: !!window.LuminaFirebase?.isSuperAdmin?.(p),
    };
  }

  async function getAuthToken() {
    try {
      const u = window.firebase?.auth?.()?.currentUser;
      return u ? await u.getIdToken() : null;
    } catch { return null; }
  }

  // Universal Direct Save to Gallery / Files (Photo, Video, Audio, PDF, ZIP, HTML)
  async function directSaveFile(urlOrDataUrl, filename, kind = "file") {
    try {
      // Use Lumina's native direct-save engine if available for remote/data URLs
      if (typeof window.LuminaDirectSave === "function" && !urlOrDataUrl.startsWith("blob:")) {
        await window.LuminaDirectSave(urlOrDataUrl, filename, kind, false, { skipDupCheck: true });
        return;
      }
      const res = await fetch(urlOrDataUrl);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });

      // iOS / Android Gallery Save via Web Share API when supported for media
      if ((kind === "image" || kind === "video") && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: filename });
          return;
        } catch {}
      }

      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      window.LuminaToast?.(`Saved ${filename} to device!`);
    } catch {
      window.LuminaToast?.("Could not save file.");
    }
  }

  function extractHtmlBlock(md) {
    const m = String(md || "").match(/```html\s*([\s\S]*?)```/i);
    return m ? m[1].trim() : null;
  }

  function renderMarkdown(raw) {
    let cleaned = String(raw || "");
    // Safety net: convert any raw <button ...wa.me/94762901453...>...</button> into a clean real clickable WhatsApp link button
    cleaned = cleaned.replace(
      /<button[^>]*wa\.me\/94762901453[^>]*>[\s\S]*?<\/button>/gi,
      "%%LUMINA_WA_JANUZZ_BTN%%"
    );
    let html = esc(cleaned);
    html = html.replace(
      /%%LUMINA_WA_JANUZZ_BTN%%/g,
      `<div style="margin-top:10px;"><a href="https://wa.me/94762901453" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff;font-weight:700;font-size:13.5px;text-decoration:none;box-shadow:0 6px 18px rgba(34,197,94,0.35);">💬 Chat with Januzz on WhatsApp (076 290 1453)</a></div>`
    );
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, "<pre><code>$2</code></pre>");
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\n/g, "<br>");
    return html;
  }

  function bootLuminaAI() {
    if (document.getElementById("lumina-ai-shell-root")) return;
    loadKaTeX();

    const styleEl = document.createElement("style");
    styleEl.textContent = STYLES;
    document.head.appendChild(styleEl);

    let sessions = readJson(keyChats(), []);
    let notebooks = readJson(keyNotebooks(), []);
    let libraryItems = readJson(keyLibrary(), []);
    let scheduledItems = readJson(keyScheduled(), []);
    let prefs = readJson(keyPrefs(), {
      speedMode: "balanced",
      useSearch: true,
      useCodeExec: true,
      voiceLang: "si-LK",
    });

    let activeChatId = sessions[0]?.id || null;
    let workspaceMode = "chat";
    let mediaMode = null;
    let activeNotebookId = null;
    let pendingFiles = [];
    let isStreaming = false;
    let historyFilter = "all";
    let manualChatHide = false;
    let notifTimer = null;

    function createEmptySession() {
      const id = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const s = { id, title: "New Chat", workspaceMode, messages: [], draft: "", updatedAt: Date.now() };
      sessions.unshift(s);
      activeChatId = id;
      saveJson(keyChats(), sessions.slice(0, 60));
      return s;
    }

    function getActiveSession() {
      let s = sessions.find((x) => x.id === activeChatId);
      if (!s) s = createEmptySession();
      return s;
    }

    const root = document.createElement("div");
    root.id = "lumina-ai-shell-root";
    root.innerHTML = `
      <div class="lai-notif-banner" id="lai-notif-banner" role="status">
        <span class="lai-notif-dot">✦</span>
        <div style="flex:1;min-width:0;">
          <div id="lai-notif-title" style="font-size:13px;font-weight:700;color:#e0f2fe;">Lumina AI ✓</div>
          <div id="lai-notif-body" style="font-size:12px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Task completed</div>
        </div>
      </div>

      <div class="lai-fab-wrap lai-hidden" id="lai-fab-wrap">
        <button class="lai-fab" id="lai-fab-btn" title="Open Lumina AI" aria-label="Open Lumina AI">
          <img src="./assets/lumina-ai-logo.png" alt="Lumina AI" />
        </button>
        <span class="lai-fab-label">Lumina AI</span>
      </div>

      <div class="lai-shell" id="lai-shell" role="dialog" aria-label="Lumina AI">
        <header class="lai-topbar">
          <div class="lai-top-left">
            <button class="lai-back-btn" id="lai-back-lumina" title="Back to Lumina Edu LK">← Lumina Edu</button>
            <button class="lai-circle-btn" id="lai-drawer-open" title="Menu & History">☰</button>
          </div>

          <button class="lai-model-pill" id="lai-model-cycle" title="Switch speed & accuracy">
            Lumina <span class="lai-tier" id="lai-model-label">Pro ⌄</span>
          </button>

          <div class="lai-top-right">
            <button class="lai-circle-btn" id="lai-new-chat-top" title="New Chat">✎</button>
            <div class="lai-avatar" id="lai-user-avatar">L</div>
          </div>
        </header>

        <main class="lai-messages" id="lai-messages"></main>

        <div class="lai-dock">
          <div class="lai-mode-row">
            <div class="lai-seg">
              <button class="lai-seg-btn active" data-ws="chat">Chat</button>
              <button class="lai-seg-btn" data-ws="task">Task</button>
            </div>
            <div id="lai-active-chips" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
          </div>

          <div class="lai-attachments" id="lai-attachments"></div>

          <div class="lai-mention-menu" id="lai-mention-menu"></div>
          <div class="lai-dm-banner" id="lai-dm-banner">
            <span id="lai-dm-banner-text">💬 Direct Message</span>
            <button type="button" id="lai-dm-cancel" title="Cancel Direct Message">✕</button>
          </div>
          <div class="lai-quote-bar hidden" id="lai-quote-bar">
            <div class="lai-quote-meta">
              <div class="lai-quote-sender" id="lai-quote-sender"></div>
              <div class="lai-quote-text" id="lai-quote-text"></div>
            </div>
            <button type="button" class="lai-quote-close" id="lai-quote-close" title="Clear quote">✕</button>
          </div>
          <div class="lai-composer">
            <input type="file" id="lai-file-input" multiple accept="image/*,.pdf,audio/*,video/*,.zip" hidden />
            <button class="lai-circle-btn" id="lai-plus-btn" title="Tools, Photo, Video, Files">＋</button>
            <textarea class="lai-input" id="lai-input" rows="1" placeholder="Ask Lumina AI..."></textarea>
            <button class="lai-mic-btn" id="lai-mic-btn" title="Voice Typing">🎙️</button>
            <button class="lai-send-btn" id="lai-send-btn" title="Send">➤</button>
          </div>
        </div>

        <div class="lai-plus-sheet" id="lai-plus-sheet">
          <button class="lai-sheet-item" id="lai-act-attach">📎 Attach Photo / PDF / Audio / Video / ZIP</button>
          <button class="lai-sheet-item" id="lai-act-photo">🎨 Generate Photo (Unlimited)</button>
          <button class="lai-sheet-item" id="lai-act-video">🎬 Generate Video (Unlimited)</button>
          <button class="lai-sheet-item" id="lai-act-notebook">📓 Attach Notebook Context</button>
          <button class="lai-sheet-item" id="lai-act-voice-lang">🗣️ Voice Lang: <strong id="lai-vl-text">සිංහල</strong></button>
        </div>

        <div class="lai-drawer-backdrop" id="lai-drawer-backdrop"></div>
        <aside class="lai-drawer" id="lai-drawer">
          <div class="lai-drawer-head">
            <span class="lai-drawer-brand">Lumina AI</span>
            <div class="lai-drawer-pill-btns">
              <button id="lai-search-toggle" title="Search">🔍</button>
              <button id="lai-drawer-close" title="Close">✕</button>
            </div>
          </div>
          <input type="search" class="lai-drawer-search" id="lai-search-input" placeholder="Search chats & notebooks..." />

          <div class="lai-drawer-scroll">
            <button class="lai-menu-item" id="lai-menu-library"><span class="lai-menu-icon">⊞</span> Library</button>
            <button class="lai-menu-item" id="lai-menu-images"><span class="lai-menu-icon">🖼️</span> Images & Videos</button>
            <button class="lai-menu-item" id="lai-menu-scheduled"><span class="lai-menu-icon">🕒</span> Scheduled</button>
            <button class="lai-menu-item" id="lai-menu-students"><span class="lai-menu-icon">🎓</span> Students</button>
            <button class="lai-menu-item" id="lai-menu-more"><span class="lai-menu-icon">⋯</span> More</button>

            <div class="lai-sec-head">
              <span>Notebooks</span>
              <button id="lai-add-notebook-btn" title="Create Notebook">＋</button>
            </div>
            <div id="lai-notebooks-list"></div>

            <div class="lai-sec-head">
              <span id="lai-history-heading">All</span>
              <button id="lai-filter-btn" title="Filter">⧩</button>
            </div>
            <div id="lai-history-list"></div>
          </div>

          <div class="lai-drawer-foot">
            <button class="lai-circle-btn" id="lai-settings-btn" title="Settings">⚙️</button>
            <button class="lai-new-chat-pill" id="lai-new-chat-drawer">✎ Chat</button>
          </div>
        </aside>

        <div class="lai-submodal" id="lai-submodal">
          <div class="lai-submodal-head">
            <strong id="lai-submodal-title" style="font-size:16px;">Lumina AI</strong>
            <button class="lai-circle-btn" id="lai-submodal-close">✕</button>
          </div>
          <div class="lai-submodal-body" id="lai-submodal-body"></div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const fab = document.getElementById("lai-fab-btn");
    const shell = document.getElementById("lai-shell");
    const notifBanner = document.getElementById("lai-notif-banner");
    const notifTitle = document.getElementById("lai-notif-title");
    const notifBody = document.getElementById("lai-notif-body");
    const messagesEl = document.getElementById("lai-messages");
    const inputEl = document.getElementById("lai-input");
    const quoteBarEl = document.getElementById("lai-quote-bar");
    const quoteSenderEl = document.getElementById("lai-quote-sender");
    const quoteTextEl = document.getElementById("lai-quote-text");
    const quoteCloseBtn = document.getElementById("lai-quote-close");
    let activeQuotedMsg = null;
    function setQuotedMessage(q) {
      activeQuotedMsg = q || null;
      if (!quoteBarEl) return;
      if (!activeQuotedMsg) {
        quoteBarEl.classList.add("hidden");
        return;
      }
      if (quoteSenderEl) quoteSenderEl.textContent = `Asking about ${activeQuotedMsg.sender || "Message"} (${activeQuotedMsg.roomName || "Chat"})`;
      if (quoteTextEl) quoteTextEl.textContent = activeQuotedMsg.text || "";
      quoteBarEl.classList.remove("hidden");
    }
    if (quoteCloseBtn) quoteCloseBtn.onclick = () => setQuotedMessage(null);
    const sendBtn = document.getElementById("lai-send-btn");
    const micBtn = document.getElementById("lai-mic-btn");
    const plusBtn = document.getElementById("lai-plus-btn");
    const plusSheet = document.getElementById("lai-plus-sheet");
    const fileInput = document.getElementById("lai-file-input");
    const attachEl = document.getElementById("lai-attachments");
    const activeChipsEl = document.getElementById("lai-active-chips");
    const drawer = document.getElementById("lai-drawer");
    const drawerBackdrop = document.getElementById("lai-drawer-backdrop");
    const searchInput = document.getElementById("lai-search-input");
    const historyListEl = document.getElementById("lai-history-list");
    const notebooksListEl = document.getElementById("lai-notebooks-list");
    const modelLabelEl = document.getElementById("lai-model-label");
    const avatarEl = document.getElementById("lai-user-avatar");
    const submodal = document.getElementById("lai-submodal");
    const submodalTitle = document.getElementById("lai-submodal-title");
    const submodalBody = document.getElementById("lai-submodal-body");

    // ------------------------------------------------------------------
    // Completion Notification System (In-App Liquid Glass + OS Notification)
    // ------------------------------------------------------------------
    function notifyCompletion(title, bodyText) {
      notifTitle.textContent = `Lumina AI • ${title}`;
      notifBody.textContent = bodyText;
      notifBanner.classList.add("show");
      clearTimeout(notifTimer);
      notifTimer = setTimeout(() => notifBanner.classList.remove("show"), 4500);

      if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
        try {
          new Notification(`Lumina AI — ${title}`, {
            body: bodyText,
            icon: "./assets/icon-192.png",
          });
        } catch {}
      }
    }
    notifBanner.onclick = () => {
      notifBanner.classList.remove("show");
      openShell();
    };

    // ------------------------------------------------------------------
    // Floating Button Visibility (Hidden in Messages/Chat)
    // ------------------------------------------------------------------
    function isInsideChat() {
      if (manualChatHide) return true;
      if (document.body.classList.contains("in-chat-room")) return true;
      if (window.LuminaChat?.isRoomOpen?.()) return true;
      const msgView = document.getElementById("view-messages");
      if (msgView && msgView.classList.contains("active")) return true;
      return false;
    }

    const fabWrap = document.getElementById("lai-fab-wrap");

    function isSplashOrAuthVisible() {
      const splash = document.getElementById("lumina-splash");
      if (splash && !splash.classList.contains("hidden") && !splash.classList.contains("fade-out")) {
        const cs = window.getComputedStyle(splash);
        if (cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity || "1") > 0.05) {
          return true;
        }
      }
      for (const id of ["auth-overlay", "auth-screen"]) {
        const auth = document.getElementById(id);
        if (auth && !auth.classList.contains("hidden")) {
          const cs = window.getComputedStyle(auth);
          if (cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity || "1") > 0.05) return true;
        }
      }
      return false;
    }

    function syncFabVisibility() {
      const hide = shell.classList.contains("open") || isInsideChat() || isSplashOrAuthVisible();
      if (fabWrap) fabWrap.classList.toggle("lai-hidden", hide);
      fab.classList.toggle("lai-hidden", hide);
    }
    new MutationObserver(syncFabVisibility).observe(document.body, {
      attributes: true, subtree: true, attributeFilter: ["class", "style"],
    });
    let bootSyncTicks = 0;
    const bootSyncIv = setInterval(() => {
      syncFabVisibility();
      bootSyncTicks += 1;
      if (bootSyncTicks >= 28) clearInterval(bootSyncIv);
    }, 250);
    syncFabVisibility();

    function refreshUserAvatar() {
      const { name, dp } = getUserProfile();
      avatarEl.innerHTML = dp ? `<img src="${esc(dp)}" alt="${esc(name)}" />` : esc((name || "L").charAt(0).toUpperCase());
    }

    function renderActiveChips() {
      activeChipsEl.innerHTML = "";
      if (mediaMode === "image") activeChipsEl.innerHTML += `<span class="lai-active-chip">🎨 Photo <button data-clear="media">✕</button></span>`;
      else if (mediaMode === "video") activeChipsEl.innerHTML += `<span class="lai-active-chip">🎬 Video <button data-clear="media">✕</button></span>`;
      if (activeNotebookId) {
        const nb = notebooks.find((n) => n.id === activeNotebookId);
        if (nb) activeChipsEl.innerHTML += `<span class="lai-active-chip">📓 ${esc(nb.title)} <button data-clear="nb">✕</button></span>`;
      }
      activeChipsEl.querySelectorAll("[data-clear]").forEach((btn) => {
        btn.onclick = () => {
          if (btn.dataset.clear === "media") mediaMode = null;
          if (btn.dataset.clear === "nb") activeNotebookId = null;
          renderActiveChips();
          updatePlaceholder();
        };
      });
    }

    function updatePlaceholder() {
      if (mediaMode === "image") inputEl.placeholder = "හදන්න ඕනෙ photo එක විස්තර කරන්න...";
      else if (mediaMode === "video") inputEl.placeholder = "හදන්න ඕනෙ video එක විස්තර කරන්න...";
      else if (workspaceMode === "task") inputEl.placeholder = "Website හදන්න, පාඩම් හොයන්න, Admin site edits...";
      else inputEl.placeholder = "Ask Lumina AI...";
    }

    function updateModelPill() {
      const map = { fast: "Fast ⌄", balanced: "Pro ⌄", deep: "Deep ⌄" };
      modelLabelEl.textContent = map[prefs.speedMode] || "Pro ⌄";
    }
    updateModelPill();

    // ------------------------------------------------------------------
    // Drawer + Swipe Gesture
    // ------------------------------------------------------------------
    function openDrawer() {
      renderDrawerLists();
      drawer.classList.add("open");
      drawerBackdrop.classList.add("open");
    }
    function closeDrawer() {
      drawer.classList.remove("open");
      drawerBackdrop.classList.remove("open");
    }

    let touchStartX = 0, touchStartY = 0;
    shell.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) { touchStartX = e.touches[0].clientX; touchStartY = e.touches[0].clientY; }
    }, { passive: true });
    shell.addEventListener("touchend", (e) => {
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
      if (dy > 60) return;
      if (!drawer.classList.contains("open") && touchStartX < 55 && dx > 55) openDrawer();
      else if (drawer.classList.contains("open") && dx < -55) closeDrawer();
    }, { passive: true });

    // ------------------------------------------------------------------
    // Drafts & Sessions
    // ------------------------------------------------------------------
    function persistCurrentDraft() {
      const s = getActiveSession();
      s.draft = inputEl.value;
      saveJson(keyChats(), sessions.slice(0, 60));
    }

    inputEl.addEventListener("input", () => {
      inputEl.style.height = "auto";
      inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + "px";
      persistCurrentDraft();
    });

    function switchToSession(chatId) {
      persistCurrentDraft();
      activeChatId = chatId;
      const s = getActiveSession();
      workspaceMode = s.workspaceMode || "chat";
      root.querySelectorAll("[data-ws]").forEach((b) => b.classList.toggle("active", b.dataset.ws === workspaceMode));
      inputEl.value = s.draft || "";
      inputEl.style.height = "auto";
      updatePlaceholder();
      renderChatMessages();
      closeDrawer();
    }

    function startNewChat() {
      persistCurrentDraft();
      const cur = sessions.find((x) => x.id === activeChatId);
      if (cur && cur.messages.length === 0 && !cur.draft.trim()) {
        closeDrawer();
        renderChatMessages();
        return;
      }
      createEmptySession();
      inputEl.value = "";
      inputEl.style.height = "auto";
      mediaMode = null;
      renderActiveChips();
      updatePlaceholder();
      renderChatMessages();
      renderDrawerLists();
      closeDrawer();
    }

    function renderDrawerLists() {
      const q = (searchInput.value || "").trim().toLowerCase();
      const filteredNb = notebooks.filter((n) => !q || n.title.toLowerCase().includes(q));
      notebooksListEl.innerHTML = filteredNb.length
        ? filteredNb.map((n) => `
            <button class="lai-history-item ${activeNotebookId === n.id ? "active" : ""}" data-open-nb="${n.id}">
              <span class="lai-history-title">📓 ${esc(n.title)}</span>
              <span class="lai-draft-tag" style="background:rgba(56,189,248,0.18);color:#7dd3fc;border-color:rgba(56,189,248,0.4);">Open</span>
            </button>`).join("")
        : `<div style="padding:4px 14px 8px;font-size:12.5px;color:#64748b;">No notebooks yet — tap +</div>`;
      notebooksListEl.querySelectorAll("[data-open-nb]").forEach((btn) => (btn.onclick = () => openNotebookEditor(btn.dataset.openNb)));

      let list = sessions.filter((s) => s.messages.length > 0 || (s.draft && s.draft.trim()));
      if (historyFilter === "drafts") list = list.filter((s) => s.draft && s.draft.trim());
      if (historyFilter === "task") list = list.filter((s) => s.workspaceMode === "task");
      if (q) list = list.filter((s) => (s.title || "").toLowerCase().includes(q) || (s.draft || "").toLowerCase().includes(q));

      document.getElementById("lai-history-heading").textContent =
        historyFilter === "drafts" ? "Drafts" : historyFilter === "task" ? "Tasks" : "All";

      historyListEl.innerHTML = list.length
        ? list.map((s) => {
            const hasDraft = !!(s.draft && s.draft.trim());
            const label = s.title !== "New Chat" ? s.title : (s.draft || "Untitled Draft").slice(0, 38);
            return `
              <div class="lai-history-item ${s.id === activeChatId ? "active" : ""}" data-chat-id="${s.id}">
                <span class="lai-history-title">${esc(label)}</span>
                ${hasDraft ? `<span class="lai-draft-tag">Draft</span>` : ""}
                <button class="lai-del-chat" data-del-chat="${s.id}" title="Delete">✕</button>
              </div>`;
          }).join("")
        : `<div style="padding:6px 14px;font-size:13px;color:#64748b;">No chats yet</div>`;

      historyListEl.querySelectorAll("[data-chat-id]").forEach((row) => {
        row.onclick = (e) => { if (!e.target.closest("[data-del-chat]")) switchToSession(row.dataset.chatId); };
      });
      historyListEl.querySelectorAll("[data-del-chat]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          sessions = sessions.filter((x) => x.id !== btn.dataset.delChat);
          saveJson(keyChats(), sessions);
          if (activeChatId === btn.dataset.delChat) { activeChatId = sessions[0]?.id || null; renderChatMessages(); }
          renderDrawerLists();
        };
      });
    }

    // ------------------------------------------------------------------
    // Welcome Screen & Pure Gemini Message Rendering
    // ------------------------------------------------------------------
    function renderWelcome() {
      const { name, isAdmin } = getUserProfile();
      messagesEl.innerHTML = `
        <div class="lai-welcome">
          <div class="lai-prism-star">
            <div class="lai-prism-star-inner">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/>
              </svg>
            </div>
          </div>
          <h1 class="lai-welcome-title">Welcome To Lumina AI</h1>
          <div class="lai-welcome-name">What can I help with, ${esc(name)}? ${isAdmin ? "🛡️" : ""}</div>
          <div class="lai-suggest-list">
            <button class="lai-suggest-btn" data-q="Physics Optics පාඩම කොහෙද තියෙන්නේ? මාව ඒ පාඩමට ගෙනියන්න">
              <span>🧭</span><span>Physics Optics පාඩම හොයලා එතනට යන්න</span>
            </button>
            <button class="lai-suggest-btn" data-task="Build a sleek modern liquid glass portfolio website with dark mode">
              <span>🌐</span><span>Task: Modern Portfolio Website එකක් හදන්න</span>
            </button>
            <button class="lai-suggest-btn" data-q="මට පාට සෙට් එකක් දෙන්න ලුමිනා එකේ UI එකේ පාට මාරු කරගන්න">
              <span>🎨</span><span>Lumina UI එකේ පාට ඔයාට කැමති පාටකට මාරු කරන්න</span>
            </button>
            <button class="lai-suggest-btn" data-video="A cinematic 3D animation of light dispersing through a crystal prism">
              <span>🎬</span><span>3D Prism Video එකක් Generate කරන්න</span>
            </button>
          </div>
        </div>
      `;
      messagesEl.querySelectorAll(".lai-suggest-btn").forEach((btn) => {
        btn.onclick = () => {
          if (btn.dataset.video) {
            mediaMode = "video"; renderActiveChips(); inputEl.value = btn.dataset.video;
          } else if (btn.dataset.task) {
            workspaceMode = "task";
            root.querySelectorAll("[data-ws]").forEach((b) => b.classList.toggle("active", b.dataset.ws === "task"));
            inputEl.value = btn.dataset.task;
          } else {
            inputEl.value = btn.dataset.q || "";
          }
          handleSend();
        };
      });
    }

    function appendUserTurn(text, msgIndex = null) {
      const welcome = messagesEl.querySelector(".lai-welcome");
      if (welcome) welcome.remove();

      const wrap = document.createElement("div");
      wrap.className = "lai-turn-user";
      wrap.innerHTML = `
        <div class="lai-user-pill">${renderMarkdown(text)}</div>
        <div class="lai-user-actions">
          <button data-uact="copy">📋 Copy</button>
          <button data-uact="edit">✎ Edit</button>
        </div>
      `;
      wrap.querySelector('[data-uact="copy"]').onclick = (e) => {
        navigator.clipboard?.writeText(text);
        e.currentTarget.textContent = "✓ Copied";
        setTimeout(() => (e.currentTarget.textContent = "📋 Copy"), 1200);
      };
      wrap.querySelector('[data-uact="edit"]').onclick = () => {
        if (isStreaming) return;
        const s = getActiveSession();
        if (msgIndex !== null && msgIndex >= 0) {
          s.messages = s.messages.slice(0, msgIndex);
          saveJson(keyChats(), sessions);
          renderChatMessages();
        }
        inputEl.value = text;
        inputEl.focus();
      };
      messagesEl.appendChild(wrap);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return wrap;
    }

    function appendModelTurn(text = "", extra = {}) {
      const welcome = messagesEl.querySelector(".lai-welcome");
      if (welcome) welcome.remove();

      const wrap = document.createElement("div");
      wrap.className = "lai-turn-model";
      wrap.innerHTML = `
        <div class="lai-model-spark ${extra.isThinking ? "thinking" : ""}">✦</div>
        <div class="lai-model-body"></div>
      `;
      const body = wrap.querySelector(".lai-model-body");
      body.innerHTML = renderMarkdown(text);
      renderMath(body);

      if (extra.imageUrl) {
        const img = document.createElement("img");
        img.src = extra.imageUrl;
        img.className = "lai-gen-img";
        body.appendChild(img);
        const row = document.createElement("div");
        row.className = "lai-msg-tools";
        const dl = document.createElement("button");
        dl.className = "lai-mini-btn";
        dl.textContent = "⬇ Save to Gallery / Files";
        dl.onclick = () => directSaveFile(extra.imageUrl, `Lumina_AI_Photo_${Date.now()}.png`, "image");
        row.appendChild(dl);
        body.appendChild(row);
      }

      if (extra.videoUrl) {
        const vid = document.createElement("video");
        vid.src = extra.videoUrl;
        vid.className = "lai-gen-video";
        vid.controls = true;
        vid.playsInline = true;
        body.appendChild(vid);
        const row = document.createElement("div");
        row.className = "lai-msg-tools";
        const dl = document.createElement("button");
        dl.className = "lai-mini-btn";
        dl.textContent = "⬇ Save Video to Gallery / Files";
        dl.onclick = () => directSaveFile(extra.videoUrl, `Lumina_AI_Video_${Date.now()}.mp4`, "video");
        row.appendChild(dl);
        body.appendChild(row);
      }

      if (text && !extra.isThinking) {
        attachModelPostTools(body, text);
      }

      messagesEl.appendChild(wrap);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return { wrap, body, spark: wrap.querySelector(".lai-model-spark") };
    }

    function attachModelPostTools(body, rawText) {
      const row = document.createElement("div");
      row.className = "lai-msg-tools";

      const htmlCode = extractHtmlBlock(rawText);
      if (htmlCode) {
        const prevBtn = document.createElement("button");
        prevBtn.className = "lai-mini-btn";
        prevBtn.textContent = "👁️ Live Website Preview";
        prevBtn.onclick = () => openWebsitePreview(htmlCode);
        row.appendChild(prevBtn);

        const dlBtn = document.createElement("button");
        dlBtn.className = "lai-mini-btn";
        dlBtn.textContent = "⬇ Download HTML";
        dlBtn.onclick = () => {
          const blobUrl = URL.createObjectURL(new Blob([htmlCode], { type: "text/html" }));
          directSaveFile(blobUrl, `lumina-ai-website-${Date.now()}.html`, "file");
        };
        row.appendChild(dlBtn);
      }

      const copyBtn = document.createElement("button");
      copyBtn.className = "lai-mini-btn";
      copyBtn.textContent = "📋 Copy";
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(rawText);
        copyBtn.textContent = "✓ Copied";
        setTimeout(() => (copyBtn.textContent = "📋 Copy"), 1200);
      };
      row.appendChild(copyBtn);

      const nbBtn = document.createElement("button");
      nbBtn.className = "lai-mini-btn";
      nbBtn.textContent = "📓 Save to Notebook";
      nbBtn.onclick = () => {
        const title = prompt("Notebook නම දෙන්න:", notebooks[0]?.title || "My Lumina Notes");
        if (!title) return;
        let existing = notebooks.find((n) => n.title.toLowerCase() === title.trim().toLowerCase());
        if (existing) { existing.content = `${existing.content}\n\n---\n${rawText}`; existing.updatedAt = Date.now(); }
        else notebooks.unshift({ id: `nb_${Date.now()}`, title: title.trim(), content: rawText, updatedAt: Date.now() });
        saveJson(keyNotebooks(), notebooks);
        nbBtn.textContent = "✓ Saved!";
        setTimeout(() => (nbBtn.textContent = "📓 Save to Notebook"), 1400);
      };
      row.appendChild(nbBtn);

      body.appendChild(row);
    }

    // ------------------------------------------------------------------
    // Action Cards (In-App + Admin Firebase Instant + Admin GitHub Surgical Edit)
    // ------------------------------------------------------------------

    // ------------------------------------------------------------------
    // User UI Color Palette Switcher (5 Colors + Want More Colors)
    // ------------------------------------------------------------------
    const getUserColorKey = () => {
      const uid = window.LuminaFirebase?.profile?.uid || window.firebase?.auth?.()?.currentUser?.uid || "guest";
      return `lumina_user_custom_color_${uid}`;
    };
    const STORE_USER_COLOR = getUserColorKey();
    const COLOR_PALETTES = [
      { id: "electric_cyan", name: "Electric Cyan", accent: "#38bdf8", accent2: "#6366f1", bg: "#070b14", elev: "rgba(14, 24, 42, 0.78)" },
      { id: "royal_amethyst", name: "Royal Amethyst", accent: "#a855f7", accent2: "#ec4899", bg: "#0d0718", elev: "rgba(28, 15, 48, 0.78)" },
      { id: "emerald_aurora", name: "Emerald Aurora", accent: "#10b981", accent2: "#14b8a6", bg: "#051410", elev: "rgba(10, 34, 28, 0.78)" },
      { id: "crimson_rose", name: "Crimson Rose", accent: "#f43f5e", accent2: "#fb7185", bg: "#17070c", elev: "rgba(42, 13, 22, 0.78)" },
      { id: "golden_amber", name: "Golden Amber", accent: "#f59e0b", accent2: "#fb923c", bg: "#140d05", elev: "rgba(38, 25, 10, 0.78)" },
      { id: "ocean_cobalt", name: "Ocean Cobalt", accent: "#3b82f6", accent2: "#06b6d4", bg: "#060d1c", elev: "rgba(12, 26, 52, 0.78)" },
      { id: "neon_magenta", name: "Neon Magenta", accent: "#e879f9", accent2: "#8b5cf6", bg: "#140718", elev: "rgba(36, 14, 46, 0.78)" },
      { id: "sunset_coral", name: "Sunset Coral", accent: "#fb7185", accent2: "#f97316", bg: "#170908", elev: "rgba(44, 18, 14, 0.78)" },
      { id: "mint_jade", name: "Mint Jade", accent: "#34d399", accent2: "#22d3ee", bg: "#051412", elev: "rgba(10, 36, 32, 0.78)" },
      { id: "midnight_indigo", name: "Midnight Indigo", accent: "#818cf8", accent2: "#4f46e5", bg: "#07081a", elev: "rgba(18, 20, 50, 0.78)" },
      { id: "sakura_pink", name: "Sakura Pink", accent: "#f472b6", accent2: "#c084fc", bg: "#160812", elev: "rgba(42, 15, 34, 0.78)" },
      { id: "lava_orange", name: "Lava Orange", accent: "#f97316", accent2: "#ef4444", bg: "#160805", elev: "rgba(42, 16, 10, 0.78)" },
      { id: "arctic_silver", name: "Arctic Silver", accent: "#e2e8f0", accent2: "#94a3b8", bg: "#0a0e16", elev: "rgba(24, 30, 42, 0.8)" },
      { id: "deep_forest", name: "Deep Forest", accent: "#22c55e", accent2: "#15803d", bg: "#051208", elev: "rgba(12, 34, 18, 0.78)" },
      { id: "cyber_violet", name: "Cyber Violet", accent: "#7c3aed", accent2: "#06b6d4", bg: "#0a0718", elev: "rgba(22, 16, 48, 0.78)" },
    ];

    function applyUserAppColor(palette, opts = {}) {
      const { silent = false, skipFirebase = false } = opts;
      const rootEl = document.documentElement;
      const uid = getActiveUid();
      const vars = [
        "--accent", "--accent-2", "--accent-grad",
        "--bg-base", "--bg-elevated", "--glass-border",
        "--nav-active-bg", "--nav-active-glow",
      ];
      if (!palette) {
        vars.forEach((v) => rootEl.style.removeProperty(v));
        localStorage.removeItem(getUserColorKey());
        if (!skipFirebase && uid && uid !== "guest" && window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
          window.LuminaFirebase.db.ref(`users/${uid}/uiCustomColor`).remove().catch(() => {});
        }
        if (!silent) window.LuminaToast?.("Lumina Edu UI පාට Default එකට මාරු කළා!");
        return;
      }
      const grad = `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2} 100%)`;
      rootEl.style.setProperty("--accent", palette.accent);
      rootEl.style.setProperty("--accent-2", palette.accent2);
      rootEl.style.setProperty("--accent-grad", grad);
      rootEl.style.setProperty("--bg-base", palette.bg);
      rootEl.style.setProperty("--bg-elevated", palette.elev);
      rootEl.style.setProperty("--glass-border", `${palette.accent}44`);
      rootEl.style.setProperty("--nav-active-bg", `linear-gradient(135deg, ${palette.accent}d9, ${palette.accent2}e6)`);
      rootEl.style.setProperty("--nav-active-glow", `${palette.accent}66`);
      const homeFill = document.getElementById("home-theme-circle-fill");
      if (homeFill) homeFill.style.background = grad;
      document.querySelectorAll(".orb-1").forEach((el) => (el.style.background = `radial-gradient(circle, ${palette.accent}55, transparent 70%)`));
      document.querySelectorAll(".orb-2").forEach((el) => (el.style.background = `radial-gradient(circle, ${palette.accent2}55, transparent 70%)`));
      localStorage.setItem(getUserColorKey(), JSON.stringify(palette));
      if (!skipFirebase && uid && uid !== "guest" && window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        window.LuminaFirebase.db.ref(`users/${uid}/uiCustomColor`).set(palette).catch(() => {});
      }
      if (!silent) window.LuminaToast?.(`🎨 Lumina Edu UI පාට ${palette.name} වලට මාරු කළා!`);
    }

    function reapplySavedColor() {
      try {
        const savedCol = JSON.parse(localStorage.getItem(getUserColorKey()) || "null");
        if (savedCol && savedCol.accent) {
          applyUserAppColor(savedCol, { silent: true, skipFirebase: true });
          return true;
        }
      } catch {}
      return false;
    }

    let userMemories = readJson(keyMemory(), []);
    function saveMemoryFact(fact) {
      const clean = String(fact || "").trim();
      if (!clean) return;
      if (!userMemories.some((m) => m.toLowerCase() === clean.toLowerCase())) {
        userMemories.push(clean);
        if (userMemories.length > 80) userMemories = userMemories.slice(-80);
        saveJson(keyMemory(), userMemories);
        const uid = getActiveUid();
        if (uid && uid !== "guest" && window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
          window.LuminaFirebase.db.ref(`users/${uid}/luminaMemory`).set(userMemories).catch(() => {});
        }
      }
    }

    function syncUserCloudState() {
      const uid = getActiveUid();
      if (!uid || uid === "guest" || !window.LuminaFirebase?.isLive || !window.LuminaFirebase?.db) return;
      window.LuminaFirebase.db.ref(`users/${uid}/uiCustomColor`).once("value").then((snap) => {
        const val = snap.val();
        if (val && val.accent) applyUserAppColor(val, { silent: true, skipFirebase: true });
      }).catch(() => {});
      window.LuminaFirebase.db.ref(`users/${uid}/luminaMemory`).once("value").then((snap) => {
        const val = snap.val();
        if (Array.isArray(val) && val.length) {
          const merged = Array.from(new Set([...val, ...userMemories]));
          userMemories = merged.slice(-80);
          saveJson(keyMemory(), userMemories);
        }
      }).catch(() => {});
    }
    setTimeout(syncUserCloudState, 1200);

    try {
      const savedCol = JSON.parse(localStorage.getItem(getUserColorKey()) || "null");
      if (savedCol && savedCol.accent) applyUserAppColor(savedCol);
    } catch {}

    function renderActionCard(body, payload) {
      const { action, args = {} } = payload;
      const card = document.createElement("div");
      card.className = "lai-action-card";

      if (action === "save_user_memory") {
        if (args.fact) saveMemoryFact(args.fact);
        card.innerHTML = `
          <div class="lai-action-title">🧠 Saved to Permanent Memory</div>
          <div class="lai-action-sub">${esc(args.fact || "ඔයාගේ තොරතුර සදහටම මතක තියාගත්තා!")}</div>`;
      } else if (action === "contact_developer") {
        const waUrl = args.whatsapp_url || "https://wa.me/94762901453";
        card.innerHTML = `
          <div class="lai-action-title">👨‍💻 Developer — ${esc(args.developer || "Januzz")}</div>
          <div class="lai-action-sub">WhatsApp: ${esc(args.phone_display || "076 290 1453")}</div>
          <div class="lai-action-row">
            <a class="lai-action-cta" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;background:linear-gradient(135deg,#22c55e,#16a34a);">💬 Chat on WhatsApp (076 290 1453)</a>
          </div>`;
      } else if (action === "navigate_multi_options") {
        const opts = Array.isArray(args.options) ? args.options : [];
        card.innerHTML = `
          <div class="lai-action-title">📚 ${esc(args.title || "Lumina Edu LK Classes")}</div>
          <div class="lai-action-sub">${esc(args.subtitle || "ඔයාට යන්න ඕන Class එක පහළින් click කරන්න:")}</div>
          <div class="lai-color-grid"></div>`;
        const grid = card.querySelector(".lai-color-grid");
        opts.forEach((opt) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "lai-action-cta";
          b.style.padding = "8px 13px";
          b.style.fontSize = "12.5px";
          b.textContent = `🚀 ${opt.label || `${opt.year} ${opt.category}`}`;
          b.onclick = () => {
            closeShell();
            window.LuminaApp?.navigateToLesson?.({
              subject: opt.subject,
              teacherId: opt.teacher_id,
              lessonId: opt.lesson_id || null,
              lessonName: opt.lesson_name || "",
              year: opt.year || "2026",
              category: opt.category || "theory",
            });
          };
          grid.appendChild(b);
        });
      } else if (action === "suggest_ui_colors") {
        let shownCount = 5;
        card.innerHTML = `
          <div class="lai-action-title">🎨 Lumina Edu LK — UI Color Switcher</div>
          <div class="lai-action-sub">${esc(args.summary || "කැමති පාටක් උඩ click කළ ගමන් මුළු Lumina Edu LK ඇප් එකේම UI පාට මාරු වෙනවා!")}</div>
          <div class="lai-color-grid"></div>
          <div class="lai-action-row" style="margin-top:12px;">
            <button type="button" class="lai-mini-btn lai-more-colors-btn" style="padding:7px 13px;">🎨 Want More Colors</button>
            <button type="button" class="lai-mini-btn lai-reset-color-btn" style="padding:7px 13px;">↺ Default</button>
            <button type="button" class="lai-action-cta lai-view-app-color-btn" style="padding:7px 14px;">👁️ View App</button>
          </div>`;
        const grid = card.querySelector(".lai-color-grid");
        const moreBtn = card.querySelector(".lai-more-colors-btn");
        const resetBtn = card.querySelector(".lai-reset-color-btn");
        const viewBtn = card.querySelector(".lai-view-app-color-btn");

        const renderButtons = () => {
          const activeId = (() => { try { return JSON.parse(localStorage.getItem(getUserColorKey()) || "null")?.id; } catch { return null; } })();
          grid.innerHTML = "";
          COLOR_PALETTES.slice(0, shownCount).forEach((pal) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = `lai-color-btn${activeId === pal.id ? " selected" : ""}`;
            b.innerHTML = `<span class="lai-color-dot" style="background:linear-gradient(135deg,${pal.accent},${pal.accent2});color:${pal.accent};"></span><span>${esc(pal.name)}${activeId === pal.id ? " ✓" : ""}</span>`;
            b.onclick = () => {
              applyUserAppColor(pal);
              renderButtons();
            };
            grid.appendChild(b);
          });
          moreBtn.style.display = shownCount >= COLOR_PALETTES.length ? "none" : "inline-flex";
        };
        renderButtons();
        moreBtn.onclick = () => {
          shownCount = Math.min(COLOR_PALETTES.length, shownCount + 5);
          renderButtons();
          messagesEl.scrollTop = messagesEl.scrollHeight;
        };
        resetBtn.onclick = () => { applyUserAppColor(null); renderButtons(); };
        viewBtn.onclick = () => closeShell();
      } else if (action === "navigate_to_lesson") {
        card.innerHTML = `
          <div class="lai-action-title">📚 ${esc(args.display_title || args.lesson_name || "Lumina Class")}</div>
          <div class="lai-action-sub">${esc(args.summary || `${args.subject || ""} • ${args.year || "2026"} ${args.category || "theory"}`)}</div>
          <div class="lai-action-row"><button class="lai-action-cta">🚀 Open in Lumina Edu</button></div>`;
        card.querySelector(".lai-action-cta").onclick = () => {
          closeShell();
          window.LuminaApp?.navigateToLesson?.({
            subject: args.subject, teacherId: args.teacher_id, lessonId: args.lesson_id,
            lessonName: args.lesson_name, year: args.year || "2026", category: args.category || "theory",
          });
        };
      } else if (action === "send_lumina_message") {
        card.innerHTML = `
          <div class="lai-action-title">📨 Send Message to ${esc(args.recipient_name || "Recipient")}</div>
          <div class="lai-action-sub">"${esc(args.message_text || "")}"</div>
          <div class="lai-action-row"><button class="lai-action-cta">✓ Send Now</button></div>`;
        const btn = card.querySelector(".lai-action-cta");
        btn.onclick = () => {
          const ok = window.LuminaChat?.sendMessageByRecipient?.(args.recipient_name, args.message_text);
          if (ok) { btn.disabled = true; btn.textContent = "✓ Sent!"; }
          else window.LuminaToast?.(`"${args.recipient_name}" chat එක හොයාගන්න බැරි වුණා.`);
        };
      } else if (action === "open_lumina_section") {
        card.innerHTML = `
          <div class="lai-action-title">🧭 ${esc(args.label || args.section)}</div>
          <div class="lai-action-row"><button class="lai-action-cta">Open Now →</button></div>`;
        card.querySelector(".lai-action-cta").onclick = () => {
          closeShell();
          window.LuminaApp?.switchView?.(args.section || "home");
        };
      } else if (action === "admin_update_firebase_config") {
        card.innerHTML = `
          <div class="lai-action-title">🛡️ Admin Instant Live Update (${esc(args.config_type)})</div>
          <div class="lai-action-sub">${esc(args.summary || "")}</div>
          <div class="lai-action-row"><button class="lai-action-cta">✓ Confirm & Apply Live</button></div>`;
        const btn = card.querySelector(".lai-action-cta");
        btn.onclick = () => {
          try {
            const data = JSON.parse(args.payload_json || "{}");
            if (args.config_type === "uiDesign" && data.designId) {
              window.LuminaApp?.saveUiDesign?.(data.designId);
              window.LuminaApp?.applyUiDesign?.(data.designId);
            } else if (args.config_type === "visibility" && data.year) {
              const vis = window.LuminaApp?.getVisibilityConfig?.() || {};
              vis[data.year] = { ...(vis[data.year] || {}), visible: !!data.visible };
              window.LuminaApp?.saveVisibilityConfig?.(vis);
            } else if (args.config_type === "infoBox") {
              const cur = window.LuminaApp?.getInfoBoxConfig?.() || { version: 1 };
              const next = { ...cur, ...data, version: data.bumpVersion ? (Number(cur.version || 1) + 1) : cur.version };
              window.LuminaApp?.saveInfoBoxConfig?.(next);
            } else if (args.config_type === "links") {
              const cur = window.LuminaApp?.getSocialAndDownloadLinks?.() || {};
              window.LuminaApp?.saveSocialAndDownloadLinks?.({ ...cur, ...data });
            }
            btn.disabled = true;
            btn.textContent = "✓ Applied Live!";
            notifyCompletion("Admin Update Applied", args.summary || "Live site updated!");
          } catch (err) {
            window.LuminaToast?.(`Update error: ${err.message}`);
          }
        };
      } else if (action === "admin_propose_github_code_edit") {
        card.innerHTML = `
          <div class="lai-action-title">🛡️ Admin Surgical Code Edit — ${esc(args.file_path)}</div>
          <div class="lai-action-sub">${esc(args.summary || args.edit_instruction || "")}</div>
          <div class="lai-diff-box" style="display:none;"></div>
          <div class="lai-action-row">
            <button class="lai-action-cta" data-step="propose">🔍 Prepare Surgical Patch</button>
          </div>`;
        const diffBox = card.querySelector(".lai-diff-box");
        const row = card.querySelector(".lai-action-row");
        let proposedPatch = null;

        row.querySelector('[data-step="propose"]').onclick = async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = "Generating surgical patch...";
          try {
            const headers = { "Content-Type": "application/json" };
            const tok = await getAuthToken();
            if (tok) headers["Authorization"] = `Bearer ${tok}`;
            const res = await fetch(`${API_BASE}/api/ai/admin/github/propose`, {
              method: "POST",
              headers,
              body: JSON.stringify({ file_path: args.file_path, edit_instruction: args.edit_instruction }),
            });
            if (!res.ok) throw new Error(await res.text());
            proposedPatch = await res.json();
            diffBox.style.display = "block";
            diffBox.textContent = `--- FIND ---\n${proposedPatch.find_preview}\n\n+++ REPLACE +++\n${proposedPatch.replace_preview}`;
            row.innerHTML = `<button class="lai-action-cta" data-step="commit">🚀 Approve & Deploy to GitHub</button>`;
            row.querySelector('[data-step="commit"]').onclick = async (ev) => {
              const cbtn = ev.currentTarget;
              cbtn.disabled = true;
              cbtn.textContent = "Deploying...";
              try {
                const cRes = await fetch(`${API_BASE}/api/ai/admin/github/commit`, {
                  method: "POST",
                  headers,
                  body: JSON.stringify({
                    file_path: proposedPatch.file_path,
                    new_content: proposedPatch.new_content,
                    sha: proposedPatch.sha,
                    commit_message: args.commit_message || "Surgical site update via Lumina AI",
                  }),
                });
                if (!cRes.ok) throw new Error(await cRes.text());
                const deployed = await cRes.json();
                cbtn.textContent = "✓ Deployed to GitHub!";
                if (deployed.commit_url) {
                  const link = document.createElement("a");
                  link.className = "lai-mini-btn";
                  link.href = deployed.commit_url;
                  link.target = "_blank";
                  link.textContent = "🔗 View Commit / Rollback";
                  row.appendChild(link);
                }
                notifyCompletion("Site Deployed", `${args.file_path} updated on GitHub!`);
              } catch (err2) {
                cbtn.disabled = false;
                cbtn.textContent = "Retry Deploy";
                window.LuminaToast?.(`Deploy failed: ${err2.message}`);
              }
            };
          } catch (err) {
            btn.disabled = false;
            btn.textContent = "Retry Prepare Patch";
            diffBox.style.display = "block";
            diffBox.textContent = `Error: ${err.message}`;
          }
        };
      } else {
        return;
      }

      body.appendChild(card);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function renderChatMessages() {
      const s = getActiveSession();
      messagesEl.innerHTML = "";
      if (!s.messages.length) { renderWelcome(); return; }
      s.messages.forEach((m, idx) => {
        if (m.role === "user") appendUserTurn(m.text, idx);
        else appendModelTurn(m.text, { imageUrl: m.imageUrl, videoUrl: m.videoUrl });
      });
    }

    // ------------------------------------------------------------------
    // Sub-Modals (Library, Notebooks, Students, Scheduled, Settings, Preview)
    // ------------------------------------------------------------------
    function openSubmodal(title, fn) {
      submodalTitle.textContent = title;
      submodalBody.innerHTML = "";
      submodalBody.style.padding = "16px";
      fn(submodalBody);
      submodal.classList.add("open");
    }
    document.getElementById("lai-submodal-close").onclick = () => submodal.classList.remove("open");

    function openWebsitePreview(htmlCode) {
      openSubmodal("👁️ Live Website Preview", (body) => {
        body.style.padding = "10px";
        const iframe = document.createElement("iframe");
        iframe.className = "lai-preview-iframe";
        iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
        iframe.srcdoc = htmlCode;
        body.appendChild(iframe);
      });
    }

    function openNotebookEditor(nbId = null) {
      closeDrawer();
      const nb = nbId ? notebooks.find((n) => n.id === nbId) : null;
      openSubmodal(nb ? `📓 ${nb.title}` : "📓 New Notebook", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:12px;max-width:640px;margin:0 auto;">
            <input id="lai-nb-title" value="${esc(nb?.title || "")}" placeholder="Notebook Title"
              style="padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;font-size:15px;" />
            <textarea id="lai-nb-content" rows="12" placeholder="Paste your notes or project specs..."
              style="padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;font-size:14px;line-height:1.5;">${esc(nb?.content || "")}</textarea>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button class="lai-action-cta" id="lai-nb-save">💾 Save</button>
              <button class="lai-mini-btn" id="lai-nb-attach" style="padding:8px 14px;">✦ Use in Chat</button>
              ${nb ? `<button class="lai-mini-btn" id="lai-nb-del" style="padding:8px 14px;color:#fca5a5;">🗑 Delete</button>` : ""}
            </div>
          </div>`;
        const saveCurrent = () => {
          const title = body.querySelector("#lai-nb-title").value.trim() || "Untitled Notebook";
          const content = body.querySelector("#lai-nb-content").value.trim();
          if (nb) { nb.title = title; nb.content = content; nb.updatedAt = Date.now(); return nb.id; }
          const id = `nb_${Date.now()}`;
          notebooks.unshift({ id, title, content, updatedAt: Date.now() });
          return id;
        };
        body.querySelector("#lai-nb-save").onclick = () => { saveCurrent(); saveJson(keyNotebooks(), notebooks); submodal.classList.remove("open"); };
        body.querySelector("#lai-nb-attach").onclick = () => { activeNotebookId = saveCurrent(); saveJson(keyNotebooks(), notebooks); renderActiveChips(); submodal.classList.remove("open"); };
        body.querySelector("#lai-nb-del")?.addEventListener("click", () => {
          notebooks = notebooks.filter((x) => x.id !== nb.id);
          if (activeNotebookId === nb.id) activeNotebookId = null;
          saveJson(keyNotebooks(), notebooks); renderActiveChips(); submodal.classList.remove("open");
        });
      });
    }

    function openLibraryModal(onlyMedia = false) {
      closeDrawer();
      const items = onlyMedia ? libraryItems.filter((i) => i.type === "image" || i.type === "video") : libraryItems;
      openSubmodal(onlyMedia ? "🖼️ Images & Videos" : "⊞ Library", (body) => {
        let html = onlyMedia
          ? `<div style="display:flex;gap:10px;margin-bottom:16px;"><button class="lai-action-cta" id="lai-q-img">🎨 Photo</button><button class="lai-action-cta" id="lai-q-vid">🎬 Video</button></div>`
          : "";
        if (!items.length) html += `<p style="color:#94a3b8;">No creations yet.</p>`;
        else {
          html += `<div class="lai-card-grid">` + items.map((it, idx) => {
            if (it.type === "image") return `<div class="lai-lib-card"><img src="${it.url}"/><div style="font-size:12px;">${esc(it.prompt).slice(0, 44)}</div><button class="lai-mini-btn" data-dl-idx="${idx}">⬇ Save</button></div>`;
            if (it.type === "video") return `<div class="lai-lib-card"><video src="${it.url}" controls playsinline></video><div style="font-size:12px;">${esc(it.prompt).slice(0, 44)}</div><button class="lai-mini-btn" data-dl-idx="${idx}">⬇ Save</button></div>`;
            return `<div class="lai-lib-card"><div style="font-size:26px;">🌐</div><div style="font-size:12px;">${esc(it.prompt).slice(0, 46)}</div><button class="lai-mini-btn" data-prev-idx="${idx}">👁️ Preview</button></div>`;
          }).join("") + `</div>`;
        }
        body.innerHTML = html;
        body.querySelector("#lai-q-img")?.addEventListener("click", () => { submodal.classList.remove("open"); mediaMode = "image"; renderActiveChips(); updatePlaceholder(); inputEl.focus(); });
        body.querySelector("#lai-q-vid")?.addEventListener("click", () => { submodal.classList.remove("open"); mediaMode = "video"; renderActiveChips(); updatePlaceholder(); inputEl.focus(); });
        body.querySelectorAll("[data-dl-idx]").forEach((b) => {
          b.onclick = () => {
            const it = items[Number(b.dataset.dlIdx)];
            directSaveFile(it.url, `Lumina_AI_${Date.now()}.${it.type === "video" ? "mp4" : "png"}`, it.type);
          };
        });
        body.querySelectorAll("[data-prev-idx]").forEach((b) => {
          b.onclick = () => openWebsitePreview(items[Number(b.dataset.prevIdx)].html);
        });
      });
    }

    function openStudentsModal() {
      closeDrawer();
      const syl = window.LuminaSyllabus?.defaultSyllabus || {};
      openSubmodal("🎓 A/L Students Hub", (body) => {
        const subs = [
          { id: "physics", label: "⚛️ Physics" }, { id: "chemistry", label: "🧪 Chemistry" },
          { id: "biology", label: "🧬 Biology" }, { id: "combined_maths", label: "📐 Combined Maths" },
        ];
        body.innerHTML = subs.map((s) => `
          <h3 style="margin:14px 0 8px;font-size:15px;color:#7dd3fc;">${s.label}</h3>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            ${(syl[s.id] || []).map((l) => `<button class="lai-mini-btn" data-st="${esc(l.title)}">${esc(l.title.split("—")[0].trim())}</button>`).join("")}
          </div>`).join("");
        body.querySelectorAll("[data-st]").forEach((b) => {
          b.onclick = () => { submodal.classList.remove("open"); inputEl.value = `${b.dataset.st} පාඩම සරලව පැහැදිලි කරන්න.`; handleSend(); };
        });
      });
    }

    function openScheduledModal() {
      closeDrawer();
      openSubmodal("🕒 Scheduled Tasks", (body) => {
        const render = () => {
          body.innerHTML = `
            <div style="display:flex;gap:8px;margin-bottom:14px;">
              <input id="lai-sc-in" placeholder="Add study reminder..." style="flex:1;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;" />
              <button class="lai-action-cta" id="lai-sc-add">Add</button>
            </div>
            ${scheduledItems.map((it, i) => `<div style="display:flex;justify-content:space-between;padding:10px 12px;margin-bottom:7px;border-radius:12px;background:rgba(255,255,255,0.06);"><span>${esc(it.text)}</span><button class="lai-del-chat" data-sd="${i}">✕</button></div>`).join("")}`;
          body.querySelector("#lai-sc-add").onclick = () => {
            const v = body.querySelector("#lai-sc-in").value.trim();
            if (v) { scheduledItems.unshift({ text: v }); saveJson(keyScheduled(), scheduledItems); render(); }
          };
          body.querySelectorAll("[data-sd]").forEach((b) => (b.onclick = () => { scheduledItems.splice(Number(b.dataset.sd), 1); saveJson(keyScheduled(), scheduledItems); render(); }));
        };
        render();
      });
    }

    function openSettingsModal() {
      closeDrawer();
      openSubmodal("⚙️ Lumina AI Settings", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:12px;max-width:520px;">
            <label style="display:flex;justify-content:space-between;padding:12px;border-radius:14px;background:rgba(255,255,255,0.06);">
              <span>🌐 Real-time Google Web Search</span><input type="checkbox" id="lai-s-web" ${prefs.useSearch ? "checked" : ""}/>
            </label>
            <label style="display:flex;justify-content:space-between;padding:12px;border-radius:14px;background:rgba(255,255,255,0.06);">
              <span>🧮 Python Math & Code Solver</span><input type="checkbox" id="lai-s-code" ${prefs.useCodeExec ? "checked" : ""}/>
            </label>
            <select id="lai-s-vl" style="padding:11px;border-radius:12px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);">
              <option value="si-LK" ${prefs.voiceLang === "si-LK" ? "selected" : ""}>🗣️ සිංහල (Sinhala)</option>
              <option value="en-US" ${prefs.voiceLang === "en-US" ? "selected" : ""}>🗣️ English</option>
              <option value="ta-LK" ${prefs.voiceLang === "ta-LK" ? "selected" : ""}>🗣️ தமிழ் (Tamil)</option>
            </select>
            <button class="lai-action-cta" id="lai-s-save">Save Preferences</button>
          </div>`;
        body.querySelector("#lai-s-save").onclick = () => {
          prefs.useSearch = body.querySelector("#lai-s-web").checked;
          prefs.useCodeExec = body.querySelector("#lai-s-code").checked;
          prefs.voiceLang = body.querySelector("#lai-s-vl").value;
          saveJson(keyPrefs(), prefs);
          updateVoiceLangLabel();
          submodal.classList.remove("open");
        };
      });
    }

    // ------------------------------------------------------------------
    // Voice Typing (Sinhala / English / Tamil + iOS Fallback)
    // ------------------------------------------------------------------
    let recognition = null, mediaRecorder = null, audioChunks = [], isRecording = false;
    function updateVoiceLangLabel() {
      const m = { "si-LK": "සිංහල", "en-US": "English", "ta-LK": "தமிழ்" };
      document.getElementById("lai-vl-text").textContent = m[prefs.voiceLang] || "සිංහල";
    }
    updateVoiceLangLabel();

    async function toggleVoice() {
      if (isRecording) {
        isRecording = false; micBtn.classList.remove("recording");
        if (recognition) { try { recognition.stop(); } catch {} }
        if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
        return;
      }
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          recognition = new SpeechRec();
          recognition.lang = prefs.voiceLang || "si-LK";
          recognition.interimResults = true;
          const base = inputEl.value ? `${inputEl.value} ` : "";
          recognition.onstart = () => { isRecording = true; micBtn.classList.add("recording"); };
          recognition.onresult = (ev) => {
            let t = "";
            for (let i = ev.resultIndex; i < ev.results.length; i++) t += ev.results[i][0].transcript;
            inputEl.value = base + t;
            persistCurrentDraft();
          };
          recognition.onerror = recognition.onend = () => { isRecording = false; micBtn.classList.remove("recording"); };
          recognition.start();
          return;
        } catch {}
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
          const fd = new FormData();
          fd.append("audio", blob, "voice.webm");
          fd.append("lang", prefs.voiceLang || "si-LK");
          const headers = {};
          const tok = await getAuthToken();
          if (tok) headers["Authorization"] = `Bearer ${tok}`;
          inputEl.placeholder = "Transcribing voice...";
          try {
            const res = await fetch(`${API_BASE}/api/ai/transcribe`, { method: "POST", headers, body: fd });
            if (res.ok) {
              const d = await res.json();
              if (d.text) { inputEl.value = inputEl.value ? `${inputEl.value} ${d.text}` : d.text; persistCurrentDraft(); }
            }
          } finally { updatePlaceholder(); }
        };
        mediaRecorder.start();
        isRecording = true;
        micBtn.classList.add("recording");
      } catch { window.LuminaToast?.("Voice typing සඳහා Microphone permission අවශ්‍යයි."); }
    }

    // ------------------------------------------------------------------
    // Smooth Word-by-Word Typing Queue + Send Handler
    // ------------------------------------------------------------------

    // ------------------------------------------------------------------
    // @ Mention Autocomplete & Direct Messaging from Lumina AI Input Bar
    // ------------------------------------------------------------------
    const mentionMenu = document.getElementById("lai-mention-menu");
    const dmBanner = document.getElementById("lai-dm-banner");
    const dmBannerText = document.getElementById("lai-dm-banner-text");
    const dmCancelBtn = document.getElementById("lai-dm-cancel");
    let activeDmTarget = null;

    function getLuminaChatUsers() {
      const map = new Map();
      const myUid = window.LuminaFirebase?.profile?.uid || window.firebase?.auth?.()?.currentUser?.uid || "";
      const dir = window.LuminaChat?.getUsersDirectory?.() || {};
      Object.values(dir).forEach((u) => {
        if (!u) return;
        const uid = u.uid || u.id || "";
        if (myUid && uid === myUid) return;
        const name = u.name || u.displayName || u.username || "";
        const username = u.username || name.toLowerCase().replace(/\s+/g, "");
        if (!name && !username) return;
        map.set(uid || username, { uid, name: name || username, username, avatar: u.avatar || u.photoURL || "" });
      });
      const roomsList = window.LuminaChat?.getRoomsSummary?.() || [];
      roomsList.forEach((r) => {
        if (!r || !r.name) return;
        const key = `room_${r.id}`;
        const exists = Array.from(map.values()).some((x) => x.name.toLowerCase() === r.name.toLowerCase());
        if (!exists) {
          map.set(key, { uid: "", roomId: r.id, name: r.name, username: r.name.toLowerCase().replace(/\s+/g, ""), avatar: "" });
        }
      });
      return Array.from(map.values());
    }

    function setActiveDmTarget(userObj) {
      activeDmTarget = userObj;
      if (userObj) {
        dmBannerText.textContent = `💬 Direct Message → ${userObj.name} (@${userObj.username})`;
        dmBanner?.classList.add("open");
        inputEl.placeholder = `${userObj.name} ට යවන මැසේජ් එක ටයිප් කරන්න...`;
      } else {
        dmBanner?.classList.remove("open");
        updatePlaceholder();
      }
    }

    dmCancelBtn?.addEventListener("click", () => setActiveDmTarget(null));

    function updateMentionMenu() {
      if (!mentionMenu) return;
      const val = inputEl.value || "";
      const cursor = inputEl.selectionStart ?? val.length;
      const before = val.slice(0, cursor);
      const match = before.match(/(?:^|\s)@([a-zA-Z0-9_\u0D80-\u0DFF.\-]*)$/);
      if (!match) {
        mentionMenu.classList.remove("open");
        return;
      }
      const q = (match[1] || "").toLowerCase();
      const users = getLuminaChatUsers().filter((u) =>
        !q || u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
      ).slice(0, 8);

      if (!users.length) {
        mentionMenu.innerHTML = `<div style="padding:10px 12px;font-size:12.5px;color:#94a3b8;">No matching Lumina Chat users found</div>`;
        mentionMenu.classList.add("open");
        return;
      }

      mentionMenu.innerHTML = users.map((u, i) => `
        <button type="button" class="lai-mention-item" data-idx="${i}">
          <div class="lai-mention-ava">${u.avatar ? `<img src="${esc(u.avatar)}" alt="" />` : esc((u.name || "U")[0].toUpperCase())}</div>
          <div style="min-width:0;">
            <div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.name)}</div>
            <div style="font-size:11.5px;color:#94a3b8;">@${esc(u.username)} · Lumina Chat</div>
          </div>
        </button>
      `).join("");
      mentionMenu.classList.add("open");

      mentionMenu.querySelectorAll(".lai-mention-item").forEach((btn) => {
        btn.onclick = () => {
          const picked = users[Number(btn.dataset.idx)];
          if (!picked) return;
          const startIdx = before.lastIndexOf("@");
          const remaining = (before.slice(0, startIdx) + val.slice(cursor)).trimStart();
          inputEl.value = remaining;
          mentionMenu.classList.remove("open");
          setActiveDmTarget(picked);
          inputEl.focus();
        };
      });
    }

    inputEl.addEventListener("input", updateMentionMenu);
    inputEl.addEventListener("keyup", updateMentionMenu);
    inputEl.addEventListener("blur", () => setTimeout(() => mentionMenu?.classList.remove("open"), 180));

    async function handleSend() {
      if (isStreaming) return;
      const rawInput = inputEl.value.trim();
      if (!rawInput && !pendingFiles.length) return;
      const quotedSnapshot = activeQuotedMsg ? { ...activeQuotedMsg } : null;
      if (quotedSnapshot) setQuotedMessage(null);
      const text = quotedSnapshot
        ? `[Quoted message from ${quotedSnapshot.sender} in "${quotedSnapshot.roomName}"]: "${quotedSnapshot.text}"

${rawInput}`
        : rawInput;

      if (activeDmTarget && text) {
        const target = activeDmTarget;
        const session = getActiveSession();
        inputEl.value = "";
        mentionMenu?.classList.remove("open");
        setActiveDmTarget(null);

        const userLabel = `@${target.username}: ${text}`;
        session.messages.push({ role: "user", text: userLabel });
        appendUserTurn(userLabel, session.messages.length - 1);

        const result = await (window.LuminaChat?.sendDirectMessageToUser
          ? window.LuminaChat.sendDirectMessageToUser(target, text)
          : Promise.resolve({ ok: window.LuminaChat?.sendMessageByRecipient?.(target.name, text), name: target.name }));

        const replyText = result?.ok
          ? `✅ **${result.name || target.name}** වෙත ඔයාගේ Direct Message එක සාර්ථකව යැව්වා: "${text}"`
          : `❌ **${target.name}** වෙත මැසේජ් එක යවන්න බැරි උනා (${result?.error || "Chat not loaded yet"}).`;
        session.messages.push({ role: "model", text: replyText });
        saveJson(keyChats(), sessions.slice(0, 60));
        const turn = appendModelTurn(replyText);
        if (result?.ok) {
          const card = document.createElement("div");
          card.className = "lai-action-card";
          card.innerHTML = `<div class="lai-action-title">💬 Sent to ${esc(result.name || target.name)}</div><div class="lai-action-row"><button class="lai-action-cta">Open Lumina Chat</button></div>`;
          card.querySelector(".lai-action-cta").onclick = () => { closeShell(); window.LuminaApp?.switchView?.("messages"); };
          turn.body.appendChild(card);
        }
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return;
      }

      if ("Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }

      plusSheet.classList.remove("open");
      isStreaming = true;
      sendBtn.disabled = true;

      const session = getActiveSession();
      session.draft = "";
      session.workspaceMode = workspaceMode;
      session.updatedAt = Date.now();
      if (session.title === "New Chat" && text) session.title = text.slice(0, 44);
      const taskLabel = session.title || "Lumina AI Task";

      inputEl.value = "";
      inputEl.style.height = "auto";

      const userLabel = pendingFiles.length ? `${text}\n[${pendingFiles.map((f) => f.name).join(", ")}]` : text;
      const userMsgIdx = session.messages.length;
      appendUserTurn(userLabel, userMsgIdx);

      const headers = {};
      const tok = await getAuthToken();
      if (tok) headers["Authorization"] = `Bearer ${tok}`;

      // 1. Photo Generation
      if (mediaMode === "image") {
        const turn = appendModelTurn("Photo එක හදමින් ඉන්නවා...", { isThinking: true });
        try {
          const res = await fetch(`${API_BASE}/api/ai/image`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: text, aspect_ratio: "1:1" }),
          });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          turn.wrap.remove();
          appendModelTurn("ඔන්න ඔයාගේ photo එක හැදුනා!", { imageUrl: data.data_url });
          session.messages.push({ role: "user", text }, { role: "model", text: "Photo generated", imageUrl: data.data_url });
          libraryItems.unshift({ type: "image", prompt: text, url: data.data_url, ts: Date.now() });
          saveJson(keyLibrary(), libraryItems.slice(0, 40));
          saveJson(keyChats(), sessions.slice(0, 60));
          notifyCompletion("Photo Ready", `"${text.slice(0, 38)}" සම්පූර්ණයි!`);
        } catch (err) {
          turn.spark.classList.remove("thinking");
          turn.body.textContent = `Photo Error: ${err.message}`;
        } finally { isStreaming = false; sendBtn.disabled = false; }
        return;
      }

      // 2. Video Generation
      if (mediaMode === "video") {
        const turn = appendModelTurn("Video එක render කරමින් ඉන්නවා...", { isThinking: true });
        try {
          const res = await fetch(`${API_BASE}/api/ai/video`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: text }),
          });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          const videoSrc = data.data_url || data.video_url;
          turn.wrap.remove();
          appendModelTurn("ඔන්න ඔයාගේ video එක හැදුනා!", { videoUrl: videoSrc });
          session.messages.push({ role: "user", text }, { role: "model", text: "Video generated", videoUrl: videoSrc });
          libraryItems.unshift({ type: "video", prompt: text, url: videoSrc, ts: Date.now() });
          saveJson(keyLibrary(), libraryItems.slice(0, 40));
          saveJson(keyChats(), sessions.slice(0, 60));
          notifyCompletion("Video Ready", `"${text.slice(0, 38)}" සම්පූර්ණයි!`);
        } catch (err) {
          turn.spark.classList.remove("thinking");
          turn.body.textContent = `Video Error: ${err.message}`;
        } finally { isStreaming = false; sendBtn.disabled = false; }
        return;
      }

      // 3. Streaming Chat / Task with Smooth Word-by-Word Typing Animation
      const profile = getUserProfile();
      const fd = new FormData();
      fd.append("message", text);
      fd.append("mode", prefs.speedMode || "balanced");
      fd.append("workspace_mode", workspaceMode);
      fd.append("use_search", String(prefs.useSearch));
      fd.append("use_code_exec", String(prefs.useCodeExec));
      fd.append("user_name", profile.name);
      if (userMemories.length) fd.append("user_memory", userMemories.map((m) => `- ${m}`).join("\n"));
      fd.append("is_admin", String(profile.isAdmin));
      fd.append("site_context", JSON.stringify({
        rooms: (window.LuminaChat?.getRoomsSummary?.() || []).slice(0, 40),
        teachers: (window.LuminaSyllabus?.teachers || []).map((t) => ({ id: t.id, name: t.name, subjectId: t.subjectId })),
      }));
      if (activeNotebookId) {
        const nb = notebooks.find((n) => n.id === activeNotebookId);
        if (nb) fd.append("notebook_context", `# ${nb.title}\n${nb.content}`);
      }
      fd.append("history", JSON.stringify(session.messages.map(({ role, text: t }) => ({ role, text: t }))));
      pendingFiles.forEach((f) => fd.append("files", f));
      pendingFiles = [];
      attachEl.innerHTML = "";

      const turn = appendModelTurn("", { isThinking: true });
      turn.body.innerHTML = `<span style="font-size:12.5px;color:#94a3b8;opacity:0.9;">✨ Thinking...</span> <span class="lai-typing-caret"></span>`;

      let targetText = "";
      let displayedLen = 0;
      let streamFinished = false;
      let finalized = false;
      let hadError = false;
      const pendingActions = [];
      const pendingSources = [];

      const wakeHintTimer = setTimeout(() => {
        if (!targetText && !streamFinished && !hadError) {
          turn.body.innerHTML = `<span style="font-size:12.5px;color:#94a3b8;opacity:0.9;">⚡ Waking up Lumina server...</span> <span class="lai-typing-caret"></span>`;
        }
      }, 4500);

      const finalizeTurn = () => {
        if (finalized || hadError) return;
        finalized = true;
        clearTimeout(wakeHintTimer);
        turn.spark.classList.remove("thinking");
        turn.body.innerHTML = renderMarkdown(targetText);
        renderMath(turn.body);
        pendingActions.forEach((a) => renderActionCard(turn.body, a));
        if (pendingSources.length) {
          const sRow = document.createElement("div");
          sRow.className = "lai-msg-tools";
          pendingSources.forEach((s) => {
            const a = document.createElement("a");
            a.className = "lai-mini-btn";
            a.href = s.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = `🔗 ${s.title}`;
            sRow.appendChild(a);
          });
          turn.body.appendChild(sRow);
        }
        attachModelPostTools(turn.body, targetText);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      };

      // Fast, responsive 60fps typewriter animator (auto-finalizes even if tab backgrounded)
      const animateTyping = () => {
        if (hadError || finalized) return;
        if (displayedLen < targetText.length) {
          const step = Math.max(8, Math.ceil((targetText.length - displayedLen) / 3));
          displayedLen = Math.min(targetText.length, displayedLen + step);
          turn.body.innerHTML = renderMarkdown(targetText.slice(0, displayedLen)) + `<span class="lai-typing-caret"></span>`;
          messagesEl.scrollTop = messagesEl.scrollHeight;
          requestAnimationFrame(animateTyping);
        } else if (!streamFinished) {
          requestAnimationFrame(animateTyping);
        } else {
          finalizeTurn();
        }
      };
      requestAnimationFrame(animateTyping);

      const abortCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const fetchTimer = setTimeout(() => {
        if (abortCtrl && !targetText && !pendingActions.length) {
          try { abortCtrl.abort(); } catch (_) {}
        }
      }, 55000);

      const processSseFrame = (frame) => {
        if (!frame || !frame.trim()) return;
        const evM = frame.match(/^event:\s*(.+)$/m);
        const dtLines = frame.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
        if (!evM || !dtLines.length) return;
        const evType = evM[1].trim();
        let payload;
        try {
          payload = JSON.parse(dtLines.join("\n"));
        } catch (_) {
          return;
        }
        if (evType === "delta" && payload.text) targetText += payload.text;
        else if (evType === "action") pendingActions.push(payload);
        else if (evType === "sources" && Array.isArray(payload.sources)) pendingSources.push(...payload.sources);
        else if (evType === "error") throw new Error(payload.message || "Stream error");
      };

      try {
        const res = await fetch(`${API_BASE}/api/ai/chat`, {
          method: "POST",
          headers,
          body: fd,
          signal: abortCtrl ? abortCtrl.signal : undefined,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode().replace(/\r\n/g, "\n");
            break;
          }
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";
          for (const frame of frames) processSseFrame(frame);
        }
        // Flush any remaining trailing SSE frame after stream close
        if (buffer.trim()) {
          for (const frame of buffer.split("\n\n")) processSseFrame(frame);
        }

        clearTimeout(fetchTimer);
        clearTimeout(wakeHintTimer);

        if (!targetText.trim() && pendingActions.length === 0) {
          throw new Error("503 Empty response from AI model. Please retry.");
        }

        streamFinished = true;
        // Guarantee finalization even if iOS/mobile paused requestAnimationFrame
        setTimeout(() => { if (!finalized && !hadError) finalizeTurn(); }, 450);
        const builtHtml = extractHtmlBlock(targetText);
        if (builtHtml) {
          libraryItems.unshift({ type: "website", prompt: text, html: builtHtml, ts: Date.now() });
          saveJson(keyLibrary(), libraryItems.slice(0, 40));
        }

        session.messages.push({ role: "user", text: userLabel }, { role: "model", text: targetText });
        saveJson(keyChats(), sessions.slice(0, 60));

        notifyCompletion(
          workspaceMode === "task" ? "Task Completed" : "Reply Ready",
          `${taskLabel} — වැඩේ සම්පූර්ණයි ✓`
        );
      } catch (err) {
        hadError = true;
        streamFinished = true;
        clearTimeout(fetchTimer);
        clearTimeout(wakeHintTimer);
        turn.spark.classList.remove("thinking");
        const errMsg = String(err?.message || err || "Unknown error");
        const isBusy = /503|UNAVAILABLE|high demand|overloaded|429|quota|RESOURCE_EXHAUSTED|500|INTERNAL/i.test(errMsg);
        const failedPrompt = text;
        turn.body.innerHTML = "";
        const card = document.createElement("div");
        card.style.cssText = "background:rgba(239,68,68,0.10);border:1px solid rgba(248,113,113,0.34);border-radius:16px;padding:13px 15px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);";
        card.innerHTML = `
          <div style="font-weight:700;font-size:13.5px;color:#fca5a5;margin-bottom:6px;display:flex;align-items:center;gap:7px;">
            <span>${isBusy ? "⚡ Model එකේ තාවකාලික Load එක වැඩියි" : "⚠️ Connection / Model Error"}</span>
          </div>
          <div style="font-size:12.5px;color:#e2e8f0;line-height:1.45;margin-bottom:11px;">
            ${isBusy
              ? "දැනට select කරලා තියෙන AI model එකේ high demand එකක් තියෙනවා. පහත button එකකින් වෙනත් model එකකට මාරු වෙලා 1-tap එකෙන් නැවත try කරන්න."
              : escapeHtml(errMsg.slice(0, 220))}
          </div>
          <div class="lai-err-actions" style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" data-retry-mode="fast" style="padding:7px 12px;border-radius:999px;border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.18);color:#fff;font-size:12px;font-weight:600;cursor:pointer;">⚡ Switch to Fast &amp; Retry</button>
            <button type="button" data-retry-mode="balanced" style="padding:7px 12px;border-radius:999px;border:1px solid rgba(168,85,247,0.45);background:rgba(168,85,247,0.18);color:#fff;font-size:12px;font-weight:600;cursor:pointer;">✦ Switch to Pro &amp; Retry</button>
            <button type="button" data-retry-mode="same" style="padding:7px 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#e2e8f0;font-size:12px;font-weight:600;cursor:pointer;">🔄 Retry</button>
          </div>
        `;
        card.querySelectorAll("[data-retry-mode]").forEach((btn) => {
          btn.onclick = () => {
            const targetMode = btn.getAttribute("data-retry-mode");
            if (targetMode && targetMode !== "same") {
              prefs.speedMode = targetMode;
              saveJson(keyPrefs(), prefs);
              updateModelPill();
              window.LuminaToast?.(`Switched to Lumina ${targetMode === "fast" ? "Fast" : "Pro"}`);
            }
            turn.wrap.remove();
            inputEl.value = failedPrompt;
            setTimeout(() => handleSend(), 40);
          };
        });
        turn.body.appendChild(card);
      } finally {
        isStreaming = false;
        sendBtn.disabled = false;
      }
    }

    // Open/Close & Bindings
    function openShell() {
      refreshUserAvatar();
      shell.classList.add("open");
      syncFabVisibility();
      inputEl.value = getActiveSession().draft || "";
      renderChatMessages();
    }
    function closeShell(goHome = false) {
      persistCurrentDraft();
      plusSheet.classList.remove("open");
      closeDrawer();
      submodal.classList.remove("open");
      shell.classList.remove("open");
      if (goHome) window.LuminaApp?.switchView?.("home");
      syncFabVisibility();
    }

    fab.onclick = openShell;
    document.getElementById("lai-back-lumina").onclick = () => closeShell(true);
    document.getElementById("lai-drawer-open").onclick = openDrawer;
    document.getElementById("lai-drawer-close").onclick = closeDrawer;
    drawerBackdrop.onclick = closeDrawer;
    document.getElementById("lai-new-chat-top").onclick = startNewChat;
    document.getElementById("lai-new-chat-drawer").onclick = startNewChat;

    document.getElementById("lai-model-cycle").onclick = () => {
      const order = ["balanced", "fast", "deep"];
      prefs.speedMode = order[(order.indexOf(prefs.speedMode) + 1) % order.length];
      saveJson(keyPrefs(), prefs);
      updateModelPill();
    };
    root.querySelectorAll("[data-ws]").forEach((btn) => {
      btn.onclick = () => {
        workspaceMode = btn.dataset.ws;
        root.querySelectorAll("[data-ws]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        mediaMode = null; renderActiveChips(); updatePlaceholder();
      };
    });

    plusBtn.onclick = (e) => { e.stopPropagation(); plusSheet.classList.toggle("open"); };
    shell.addEventListener("click", (e) => {
      if (!e.target.closest("#lai-plus-sheet") && !e.target.closest("#lai-plus-btn")) plusSheet.classList.remove("open");
    });

    document.getElementById("lai-act-attach").onclick = () => { plusSheet.classList.remove("open"); fileInput.click(); };
    fileInput.onchange = () => {
      pendingFiles.push(...Array.from(fileInput.files || []));
      fileInput.value = "";
      attachEl.innerHTML = pendingFiles
        .map((f, i) => `<span class="lai-file-chip">📄 ${esc(f.name)} <button data-rf="${i}" style="background:none;border:none;color:#fca5a5;cursor:pointer;">✕</button></span>`)
        .join("");
      attachEl.querySelectorAll("[data-rf]").forEach((b) => (b.onclick = () => { pendingFiles.splice(Number(b.dataset.rf), 1); b.parentElement.remove(); }));
    };

    document.getElementById("lai-act-photo").onclick = () => { plusSheet.classList.remove("open"); mediaMode = "image"; renderActiveChips(); updatePlaceholder(); inputEl.focus(); };
    document.getElementById("lai-act-video").onclick = () => { plusSheet.classList.remove("open"); mediaMode = "video"; renderActiveChips(); updatePlaceholder(); inputEl.focus(); };
    document.getElementById("lai-act-notebook").onclick = () => { plusSheet.classList.remove("open"); if (!notebooks.length) openNotebookEditor(null); else openDrawer(); };
    document.getElementById("lai-act-voice-lang").onclick = () => {
      const langs = ["si-LK", "en-US", "ta-LK"];
      prefs.voiceLang = langs[(langs.indexOf(prefs.voiceLang) + 1) % langs.length];
      saveJson(keyPrefs(), prefs);
      updateVoiceLangLabel();
    };

    document.getElementById("lai-search-toggle").onclick = () => { searchInput.classList.toggle("open"); if (searchInput.classList.contains("open")) searchInput.focus(); };
    searchInput.addEventListener("input", renderDrawerLists);
    document.getElementById("lai-filter-btn").onclick = () => {
      const order = ["all", "drafts", "task"];
      historyFilter = order[(order.indexOf(historyFilter) + 1) % order.length];
      renderDrawerLists();
    };
    document.getElementById("lai-add-notebook-btn").onclick = () => openNotebookEditor(null);
    document.getElementById("lai-menu-library").onclick = () => openLibraryModal(false);
    document.getElementById("lai-menu-images").onclick = () => openLibraryModal(true);
    document.getElementById("lai-menu-scheduled").onclick = openScheduledModal;
    document.getElementById("lai-menu-students").onclick = openStudentsModal;
    document.getElementById("lai-settings-btn").onclick = openSettingsModal;
    document.getElementById("lai-menu-more").onclick = () => {
      closeDrawer();
      openSubmodal("⋯ More Options", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:10px;max-width:460px;">
            <button class="lai-action-cta" id="lai-exp">⬇ Export All Chats & Notebooks (JSON)</button>
            <button class="lai-mini-btn" id="lai-clr-d" style="padding:10px 14px;">🧹 Clear All Unsent Drafts</button>
          </div>`;
        body.querySelector("#lai-exp").onclick = () => {
          const url = URL.createObjectURL(new Blob([JSON.stringify({ sessions, notebooks, scheduledItems }, null, 2)], { type: "application/json" }));
          directSaveFile(url, `lumina-ai-backup-${Date.now()}.json`, "file");
        };
        body.querySelector("#lai-clr-d").onclick = () => {
          sessions.forEach((s) => (s.draft = "")); saveJson(keyChats(), sessions); submodal.classList.remove("open");
        };
      });
    };

    micBtn.onclick = toggleVoice;
    sendBtn.onclick = handleSend;
    inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } });

    let lastLoadedUid = getActiveUid();

    function reloadForAccount(profile) {
      const nextUid = profile?.uid || getActiveUid();
      lastLoadedUid = nextUid;
      if (nextUid && nextUid !== "guest") {
        localStorage.setItem("lumina_last_uid", nextUid);
      }
      sessions = readJson(keyChats(), []);
      notebooks = readJson(keyNotebooks(), []);
      libraryItems = readJson(keyLibrary(), []);
      scheduledItems = readJson(keyScheduled(), []);
      prefs = readJson(keyPrefs(), {
        speedMode: "balanced",
        useSearch: true,
        useCodeExec: true,
        voiceLang: "si-LK",
      });
      userMemories = readJson(keyMemory(), []);
      activeChatId = sessions[0]?.id || null;
      pendingFiles = [];
      activeNotebookId = null;
      setActiveDmTarget(null);
      refreshUserAvatar();
      renderDrawerHistory();
      renderChatMessages();

      const hasLocalColor = reapplySavedColor();
      if (!hasLocalColor) {
        applyUserAppColor(null, { silent: true, skipFirebase: true });
      }
      syncUserCloudState();
    }

    const origOpenShell = openShell;
    let lastWarmPingTs = 0;
    function warmUpAiServer() {
      const now = Date.now();
      if (now - lastWarmPingTs < 120000) return;
      lastWarmPingTs = now;
      fetch(`${API_BASE}/api/ai/health`, { method: "GET", cache: "no-store" }).catch(() => {});
    }

    function safeOpenShell() {
      const curUid = getActiveUid();
      if (curUid !== lastLoadedUid) reloadForAccount({ uid: curUid });
      warmUpAiServer();
      origOpenShell();
    }
    fab.onclick = safeOpenShell;

    function askAboutMessage(quoteObj) {
      safeOpenShell();
      setQuotedMessage(quoteObj);
      setTimeout(() => { try { inputEl.focus(); } catch (_) {} }, 180);
    }

    window.LuminaAI = {
      open: safeOpenShell,
      close: () => closeShell(false),
      askAboutMessage,
      clearQuotedMessage: () => setQuotedMessage(null),
      reloadForAccount,
      reapplySavedColor,
      clearSavedColorForThemePick: () => applyUserAppColor(null, { silent: true }),
      setChatViewActive: (active) => { manualChatHide = !!active; syncFabVisibility(); },
      refreshWelcome: () => { refreshUserAvatar(); if (!getActiveSession().messages.length) renderWelcome(); },
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootLuminaAI);
  else bootLuminaAI();
})();
