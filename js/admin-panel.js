/* ============================================================
   LUMINA EDU LK — ADMIN PANEL CONTROLLER (Zero-Trust Biometric Edition)
   - Strict Admin Allowlist: rajithathejan21@gmail.com, exreixyfreefire@gmail.com
   - Native WebAuthn Biometrics: Face ID / Touch ID / Windows Hello
     (authenticatorAttachment: "platform", userVerification: "required")
   - Multi-device credential storage: adminSecurity/biometrics/{uid}/{credKey}
     with localStorage cache fallback
   - 15-minute auto-locking session + account switch / sign-out lock
   - Graceful Fallback PIN ONLY when device/browser does not support WebAuthn
   ============================================================ */

window.LuminaAdmin = (() => {
  const ADMIN_ALLOWLIST = [
    "rajithathejan21@gmail.com",
    "exreixyfreefire@gmail.com"
  ];
  const ADMIN_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
  const SESSION_STORAGE_KEY = "lumina_admin_session";
  const DEVICE_ID_STORAGE_KEY = "lumina_device_id";
  const BIO_CACHE_PREFIX = "lumina_admin_biometrics_";
  const LOCAL_CREDS_PREFIX = "lumina_admin_local_creds_";

  let isAdminUnlocked = false;
  let adminSession = null; // { uid, email, expiresAt, method, deviceLabel }
  let sessionTimerId = null;
  let adminCreds = { username: "januzz", password: "0308", recoveryEmail: "rajithathejan21@gmail.com" };

  let webAuthnSupport = { supported: false, platformAvailable: false, checked: false, reason: "" };
  let biometricsMap = {}; // { [credKey]: record }
  let subscribedBioUid = null;
  let bioRefListener = null;
  let isBioBusy = false;
  let lastOpenedPanel = "verify";

  function escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getCurrentAdminProfile() {
    return window.LuminaFirebase?.profile || null;
  }

  function getCurrentAdminUid() {
    const profile = getCurrentAdminProfile();
    const user = window.LuminaFirebase?.user;
    return profile?.uid || user?.uid || "";
  }

  function getCurrentAdminEmail() {
    const profile = getCurrentAdminProfile();
    const user = window.LuminaFirebase?.user;
    return String(profile?.email || user?.email || "").trim().toLowerCase();
  }

  function isAuthorizedAdmin(profileOverride) {
    if (profileOverride !== undefined) {
      const em = String(typeof profileOverride === "string" ? profileOverride : (profileOverride?.email || "")).trim().toLowerCase();
      return !!em && ADMIN_ALLOWLIST.includes(em);
    }
    const viaFirebase = !!window.LuminaFirebase?.isSuperAdmin?.();
    const email = getCurrentAdminEmail();
    const viaLocal = !!email && ADMIN_ALLOWLIST.includes(email);
    return viaFirebase && viaLocal;
  }

  function getLocalDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (!id) {
        const bytes = new Uint8Array(12);
        if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
        else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        id = "dev_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
      }
      return id;
    } catch {
      return "dev_ephemeral";
    }
  }

  function getBiometricMethodLabel() {
    const ua = navigator.userAgent || "";
    const plat = navigator.platform || "";
    if (/iPhone|iPad|iPod/i.test(ua) || (plat === "MacIntel" && navigator.maxTouchPoints > 1)) {
      return "Face ID / Touch ID";
    }
    if (/Mac/i.test(ua) || /Mac/i.test(plat)) return "Touch ID";
    if (/Win/i.test(ua) || /Win/i.test(plat)) return "Windows Hello";
    if (/Android/i.test(ua)) return "Fingerprint / Face Unlock";
    return "Biometrics";
  }

  function detectDeviceInfo(uaStr) {
    const ua = uaStr || navigator.userAgent || "";
    const plat = uaStr ? "" : (navigator.platform || "");
    let os = "Device";
    let icon = "fa-laptop";

    if (/iPhone/i.test(ua)) { os = "iPhone"; icon = "fa-mobile-screen"; }
    else if (/iPad/i.test(ua) || (plat === "MacIntel" && !uaStr && navigator.maxTouchPoints > 1)) { os = "iPad"; icon = "fa-tablet-screen-button"; }
    else if (/Android/i.test(ua)) {
      os = /Mobile/i.test(ua) ? "Android Phone" : "Android Tablet";
      icon = /Mobile/i.test(ua) ? "fa-mobile-screen" : "fa-tablet-screen-button";
    }
    else if (/Windows/i.test(ua)) { os = "Windows PC"; icon = "fa-desktop"; }
    else if (/Macintosh|Mac OS X/i.test(ua)) { os = "Mac"; icon = "fa-laptop"; }
    else if (/Linux/i.test(ua)) { os = "Linux PC"; icon = "fa-laptop"; }

    let browser = "";
    if (/Edg\//i.test(ua)) browser = "Edge";
    else if (/CriOS|Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
    else if (/FxiOS|Firefox\//i.test(ua)) browser = "Firefox";
    else if (/Safari\//i.test(ua) && !/Chrome|CriOS|Edg/i.test(ua)) browser = "Safari";

    return {
      label: browser ? `${os} • ${browser}` : os,
      summary: browser ? `${os} (${browser})` : os,
      icon
    };
  }

  function formatTimestamp(ts) {
    if (!ts) return "Never";
    try {
      return new Date(Number(ts)).toLocaleString(undefined, {
        month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit"
      });
    } catch {
      return "Unknown";
    }
  }

  function formatRelativeTime(ts) {
    if (!ts) return "Never";
    const diff = Date.now() - Number(ts);
    if (diff < 60 * 1000) return "Just now";
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}h ago`;
    return formatTimestamp(ts);
  }

  function bufferToBase64Url(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToBuffer(base64url) {
    const normalized = String(base64url || "").replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function toFirebaseCredKey(credentialId) {
    const cleaned = String(credentialId || "").replace(/[.#$\[\]/]/g, "_");
    return cleaned.slice(0, 120) || ("cred_" + Date.now());
  }

  function randomChallengeBytes(len = 32) {
    const bytes = new Uint8Array(len);
    window.crypto.getRandomValues(bytes);
    return bytes;
  }

  function isValidRpId(hostname) {
    if (!hostname) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return false;
    if (hostname.includes(":")) return false;
    return true;
  }

  function verifyClientDataChallenge(clientDataJSON, expectedChallengeB64, expectedType) {
    try {
      const text = new TextDecoder("utf-8").decode(clientDataJSON);
      const parsed = JSON.parse(text);
      return parsed.type === expectedType && parsed.challenge === expectedChallengeB64;
    } catch {
      return false;
    }
  }

  async function detectWebAuthnSupport() {
    if (!window.isSecureContext) {
      webAuthnSupport = {
        supported: false,
        platformAvailable: false,
        checked: true,
        reason: "Biometrics require a secure HTTPS connection. Enter your Admin Fallback PIN."
      };
      return webAuthnSupport;
    }
    const hasApi = !!(
      window.PublicKeyCredential &&
      navigator.credentials &&
      typeof navigator.credentials.create === "function" &&
      typeof navigator.credentials.get === "function"
    );
    if (!hasApi) {
      webAuthnSupport = {
        supported: false,
        platformAvailable: false,
        checked: true,
        reason: "This browser does not support WebAuthn biometrics. Enter your Admin Fallback PIN."
      };
      return webAuthnSupport;
    }
    let platformAvailable = false;
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
        platformAvailable = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
    } catch {
      platformAvailable = false;
    }
    webAuthnSupport = {
      supported: true,
      platformAvailable,
      checked: true,
      reason: platformAvailable
        ? ""
        : "No Face ID / Touch ID / Windows Hello authenticator is available on this device. Enter your Admin Fallback PIN."
    };
    return webAuthnSupport;
  }

  function readBiometricsCache(uid) {
    if (!uid) return {};
    try {
      const raw = JSON.parse(localStorage.getItem(BIO_CACHE_PREFIX + uid) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  }

  function writeBiometricsCache(uid, map) {
    if (!uid) return;
    try {
      localStorage.setItem(BIO_CACHE_PREFIX + uid, JSON.stringify(map || {}));
    } catch {}
  }

  function readLocalCredKeys(uid) {
    if (!uid) return [];
    try {
      const arr = JSON.parse(localStorage.getItem(LOCAL_CREDS_PREFIX + uid) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function addLocalCredKey(uid, credKey) {
    if (!uid || !credKey) return;
    const set = new Set(readLocalCredKeys(uid));
    set.add(credKey);
    try {
      localStorage.setItem(LOCAL_CREDS_PREFIX + uid, JSON.stringify([...set]));
    } catch {}
  }

  function removeLocalCredKey(uid, credKey) {
    if (!uid || !credKey) return;
    const next = readLocalCredKeys(uid).filter((k) => k !== credKey);
    try {
      localStorage.setItem(LOCAL_CREDS_PREFIX + uid, JSON.stringify(next));
    } catch {}
  }

  function pruneLocalCredKeys(uid, validMap) {
    if (!uid) return;
    const keys = readLocalCredKeys(uid);
    const next = keys.filter((k) => !!validMap[k]);
    if (next.length !== keys.length) {
      try {
        localStorage.setItem(LOCAL_CREDS_PREFIX + uid, JSON.stringify(next));
      } catch {}
    }
  }

  function getRegisteredCredsList() {
    return Object.entries(biometricsMap || {})
      .filter(([, val]) => val && val.credentialId)
      .map(([key, val]) => ({ ...val, credKey: val.credKey || key }))
      .sort((a, b) => (b.lastUsedAt || b.createdAt || 0) - (a.lastUsedAt || a.createdAt || 0));
  }

  function isCredentialOnThisDevice(cred, uid) {
    if (!cred) return false;
    const localKeys = readLocalCredKeys(uid || getCurrentAdminUid());
    if (localKeys.includes(cred.credKey)) return true;
    return !!cred.deviceId && cred.deviceId === getLocalDeviceId();
  }

  function getLocalDeviceCreds(uid) {
    return getRegisteredCredsList().filter((c) => isCredentialOnThisDevice(c, uid));
  }

  function unsubscribeBiometrics() {
    if (subscribedBioUid && bioRefListener && window.LuminaFirebase?.db) {
      try {
        window.LuminaFirebase.db.ref(`adminSecurity/biometrics/${subscribedBioUid}`).off("value", bioRefListener);
      } catch {}
    }
    subscribedBioUid = null;
    bioRefListener = null;
  }

  function subscribeBiometricsForActiveAdmin() {
    if (!isAuthorizedAdmin()) {
      unsubscribeBiometrics();
      biometricsMap = {};
      return;
    }
    const uid = getCurrentAdminUid();
    if (!uid) return;
    biometricsMap = readBiometricsCache(uid);
    if (subscribedBioUid === uid) return;
    unsubscribeBiometrics();
    if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
      subscribedBioUid = uid;
      const ref = window.LuminaFirebase.db.ref(`adminSecurity/biometrics/${uid}`);
      bioRefListener = (snap) => {
        if (getCurrentAdminUid() !== uid) return;
        const val = snap.val();
        biometricsMap = val && typeof val === "object" ? val : {};
        writeBiometricsCache(uid, biometricsMap);
        pruneLocalCredKeys(uid, biometricsMap);
        if (isSessionValid()) renderBiometricDevices();
      };
      ref.on("value", bioRefListener, () => {});
    }
  }

  async function refreshBiometricsFromServer() {
    const uid = getCurrentAdminUid();
    if (!uid || !isAuthorizedAdmin()) return {};
    if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
      try {
        const snap = await Promise.race([
          window.LuminaFirebase.db.ref(`adminSecurity/biometrics/${uid}`).once("value"),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4500))
        ]);
        const val = snap.val();
        biometricsMap = val && typeof val === "object" ? val : {};
        writeBiometricsCache(uid, biometricsMap);
        pruneLocalCredKeys(uid, biometricsMap);
        return biometricsMap;
      } catch {
        biometricsMap = readBiometricsCache(uid);
        return biometricsMap;
      }
    }
    biometricsMap = readBiometricsCache(uid);
    return biometricsMap;
  }

  function restoreSession() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) || "null");
      if (!raw || !raw.uid || !raw.expiresAt) return false;
      if (!isAuthorizedAdmin(raw.email)) {
        clearSessionStorage();
        return false;
      }
      if (raw.uid !== getCurrentAdminUid() || Date.now() >= raw.expiresAt) {
        clearSessionStorage();
        return false;
      }
      adminSession = raw;
      isAdminUnlocked = true;
      startSessionCountdown();
      return true;
    } catch {
      clearSessionStorage();
      return false;
    }
  }

  function clearSessionStorage() {
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
  }

  function isSessionValid() {
    if (!isAuthorizedAdmin()) {
      if (isAdminUnlocked || adminSession) lockSession({ silent: true, switchHome: false });
      return false;
    }
    if (!isAdminUnlocked || !adminSession) return false;
    if (adminSession.uid !== getCurrentAdminUid() || Date.now() >= adminSession.expiresAt) {
      lockSession({ silent: false, switchHome: true, toast: "Admin session expired. Please unlock again." });
      return false;
    }
    return true;
  }

  function startSession(method, deviceLabel) {
    const uid = getCurrentAdminUid();
    const email = getCurrentAdminEmail();
    adminSession = {
      uid,
      email,
      method: method || "webauthn",
      deviceLabel: deviceLabel || detectDeviceInfo().label,
      unlockedAt: Date.now(),
      expiresAt: Date.now() + ADMIN_SESSION_TTL_MS
    };
    isAdminUnlocked = true;
    try { sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(adminSession)); } catch {}
    startSessionCountdown();
  }

  function stopSessionCountdown() {
    if (sessionTimerId) {
      clearInterval(sessionTimerId);
      sessionTimerId = null;
    }
  }

  function updateSessionCountdownUI() {
    const pill = document.getElementById("admin-session-timer");
    const label = document.getElementById("admin-session-countdown");
    if (!label) return;
    if (!adminSession || !isAdminUnlocked) {
      label.textContent = "15:00";
      pill?.classList.remove("is-expiring");
      return;
    }
    const remainingMs = Math.max(0, adminSession.expiresAt - Date.now());
    const totalSec = Math.ceil(remainingMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    label.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    pill?.classList.toggle("is-expiring", totalSec <= 120);
  }

  function startSessionCountdown() {
    stopSessionCountdown();
    updateSessionCountdownUI();
    sessionTimerId = setInterval(() => {
      if (!adminSession || !isAdminUnlocked) {
        stopSessionCountdown();
        return;
      }
      if (!isAuthorizedAdmin() || adminSession.uid !== getCurrentAdminUid()) {
        lockSession({ silent: true, switchHome: true });
        return;
      }
      if (Date.now() >= adminSession.expiresAt) {
        lockSession({ silent: false, switchHome: true, toast: "Admin session expired after 15 minutes." });
        return;
      }
      updateSessionCountdownUI();
    }, 1000);
  }

  function lockSession(opts = {}) {
    const { silent = false, switchHome = true, toast = "Admin Panel locked." } = opts;
    isAdminUnlocked = false;
    adminSession = null;
    isBioBusy = false;
    clearSessionStorage();
    stopSessionCountdown();
    updateSessionCountdownUI();
    document.getElementById("admin-lock-modal")?.classList.add("hidden");
    const adminViewActive = document.getElementById("view-admin")?.classList.contains("active");
    if (switchHome && adminViewActive) {
      window.LuminaApp?.switchView?.("home");
    }
    if (!silent) window.LuminaToast?.(toast);
  }

  function lockAndExit() {
    lockSession({ silent: false, switchHome: true, toast: "Admin Panel locked." });
  }

  function handleAccountChanged(profile) {
    lockSession({ silent: true, switchHome: true });
    biometricsMap = {};
    if (isAuthorizedAdmin(profile)) {
      subscribeBiometricsForActiveAdmin();
    } else {
      unsubscribeBiometrics();
    }
  }

  function init() {
    loadAdminCredentials();
    detectWebAuthnSupport().catch(() => {});
    bindLockModal();
    bindBiometricDeviceManager();
    bindTabs();
    populateDropdowns();
    populateManageDropdowns();
    loadIntegrationsIntoForm();
    renderVisibilityMatrix();
    renderLessonEditor();
    bindActions();
    initAiSiteEditor();
    if (isAuthorizedAdmin()) {
      subscribeBiometricsForActiveAdmin();
      restoreSession();
    } else {
      lockSession({ silent: true, switchHome: true });
      unsubscribeBiometrics();
    }
  }

  function loadAdminCredentials() {
    try {
      const local = JSON.parse(localStorage.getItem("lumina_admin_auth") || "null");
      if (local && local.username && local.password) adminCreds = { ...adminCreds, ...local };
    } catch {}

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/adminAuth").on("value", (snap) => {
        const val = snap.val();
        if (val && val.username && val.password) {
          adminCreds = { ...adminCreds, ...val };
          try { localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds)); } catch {}
        }
      });
    }
  }

  function setBioVisualState(state, iconClass, title, subtitle) {
    const ring = document.getElementById("bio-ring-wrap");
    const icon = document.getElementById("bio-status-icon");
    const titleEl = document.getElementById("bio-lock-title");
    const subEl = document.getElementById("bio-lock-subtitle");
    if (ring) ring.dataset.state = state || "idle";
    if (icon && iconClass) icon.className = iconClass;
    if (titleEl && title) titleEl.textContent = title;
    if (subEl && subtitle) subEl.textContent = subtitle;
  }

  function showLockFeedback(message, type = "error") {
    const errBox = document.getElementById("admin-lock-error");
    const infoBox = document.getElementById("admin-lock-info");
    if (type === "error") {
      if (infoBox) infoBox.classList.add("hidden");
      if (errBox) {
        if (message) {
          errBox.textContent = message;
          errBox.classList.remove("hidden");
        } else {
          errBox.classList.add("hidden");
        }
      }
    } else {
      if (errBox) errBox.classList.add("hidden");
      if (infoBox) {
        if (message) {
          infoBox.textContent = message;
          infoBox.classList.remove("hidden");
        } else {
          infoBox.classList.add("hidden");
        }
      }
    }
  }

  function populateLockAccountChip() {
    const profile = getCurrentAdminProfile();
    const avatar = document.getElementById("bio-account-avatar");
    const nameEl = document.getElementById("bio-account-name");
    const emailEl = document.getElementById("bio-account-email");
    if (avatar) avatar.src = profile?.dp || "./assets/lumina-logo.png";
    if (nameEl) nameEl.textContent = profile?.name || "Lumina Administrator";
    if (emailEl) emailEl.textContent = getCurrentAdminEmail() || "Authorized Admin";
  }

  function showBioPanel(panelName) {
    lastOpenedPanel = panelName;
    document.getElementById("bio-panel-verify")?.classList.toggle("hidden", panelName !== "verify");
    document.getElementById("bio-panel-register")?.classList.toggle("hidden", panelName !== "register");
    document.getElementById("bio-panel-pin")?.classList.toggle("hidden", panelName !== "pin");
  }

  function updateLockOverlayCopy() {
    const methodLabel = getBiometricMethodLabel();
    const uid = getCurrentAdminUid();
    const allCreds = getRegisteredCredsList();
    const localCreds = getLocalDeviceCreds(uid);
    const devInfo = detectDeviceInfo();

    const verifyBtnLabel = document.getElementById("bio-verify-btn-label");
    if (verifyBtnLabel) verifyBtnLabel.textContent = `Unlock with ${methodLabel}`;

    const regBtnLabel = document.getElementById("bio-register-btn-label");
    if (regBtnLabel) regBtnLabel.textContent = `Register ${methodLabel} on This Device`;

    const devInput = document.getElementById("bio-device-label-input");
    if (devInput && !devInput.value.trim()) devInput.value = devInfo.label;

    const countNote = document.getElementById("bio-registered-count-note");
    if (countNote) {
      countNote.textContent = allCreds.length
        ? `${allCreds.length} biometric device${allCreds.length === 1 ? "" : "s"} registered to this account`
        : "";
    }

    const otherNote = document.getElementById("bio-other-devices-note");
    if (otherNote) {
      const otherCount = allCreds.filter((c) => !isCredentialOnThisDevice(c, uid)).length;
      otherNote.textContent = otherCount > 0
        ? `${otherCount} other device${otherCount === 1 ? "" : "s"} already registered to this account.`
        : `Your ${methodLabel} key stays securely on this device.`;
    }

    const backToVerifyBtn = document.getElementById("bio-back-to-verify-btn");
    if (backToVerifyBtn) {
      backToVerifyBtn.classList.toggle("hidden", allCreds.length === 0);
    }

    const switchRegBtn = document.getElementById("bio-switch-register-btn");
    if (switchRegBtn) {
      switchRegBtn.classList.remove("hidden");
    }
  }

  function openAdminView() {
    if (!isSessionValid()) {
      requestOpenAdmin();
      return;
    }
    const cfgUser = document.getElementById("cfg-admin-user");
    if (cfgUser) cfgUser.value = adminCreds.username || "januzz";
    document.getElementById("admin-lock-modal")?.classList.add("hidden");
    window.LuminaApp.switchView("admin");
    updateSessionCountdownUI();
    try {
      const cfg = window.LuminaApp.getIntegrations();
      const bUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      fetch(`${bUrl}/health`, { mode: "cors" }).catch(() => {});
    } catch {}
    renderLoggedInUsers();
    refreshDiscussionPapersDropdown();
    populateManageDropdowns();
    renderBiometricDevices();
  }

  function requestOpenAdmin() {
    if (!isAuthorizedAdmin()) {
      lockSession({ silent: true, switchHome: true });
      window.LuminaToast?.("Access denied. Administrators only.");
      return;
    }
    if (isSessionValid()) {
      openAdminView();
      return;
    }

    subscribeBiometricsForActiveAdmin();
    populateLockAccountChip();
    showLockFeedback("", "error");
    const methodLabel = getBiometricMethodLabel();
    const uid = getCurrentAdminUid();
    const modal = document.getElementById("admin-lock-modal");
    modal?.classList.remove("hidden");

    const openFlow = (support) => {
      if (!isAuthorizedAdmin()) {
        modal?.classList.add("hidden");
        return;
      }
      updateLockOverlayCopy();

      if (!support.supported || !support.platformAvailable) {
        setBioVisualState("idle", "fa-solid fa-key", "Admin Fallback PIN", "WebAuthn biometrics are not available on this device/browser.");
        const reasonEl = document.getElementById("bio-unsupported-reason");
        if (reasonEl && support.reason) reasonEl.textContent = support.reason;
        const pinInput = document.getElementById("admin-lock-pin");
        if (pinInput) pinInput.value = "";
        showBioPanel("pin");
        pinInput?.focus();
        return;
      }

      const localCreds = getLocalDeviceCreds(uid);
      if (localCreds.length > 0) {
        showBioPanel("verify");
        setBioVisualState("scanning", "fa-solid fa-fingerprint", "Biometric Verification", `Confirm with ${methodLabel} to unlock Admin Control.`);
        // Trigger immediately inside user gesture chain for iOS Safari / Chrome compatibility
        triggerBiometricVerify({ useAllAccountCreds: false });
      } else {
        showBioPanel("register");
        setBioVisualState("idle", "fa-solid fa-shield-halved", `Set Up ${methodLabel}`, `Register ${methodLabel} on this device for instant 1-tap Admin unlock.`);
      }
    };

    if (webAuthnSupport.checked) {
      openFlow(webAuthnSupport);
    } else {
      setBioVisualState("scanning", "fa-solid fa-circle-notch fa-spin", "Checking Security", "Detecting device biometric hardware...");
      detectWebAuthnSupport().then(openFlow);
    }
  }

  async function registerBiometricCredential(customLabel) {
    if (!isAuthorizedAdmin()) {
      window.LuminaToast?.("Access denied. Administrators only.");
      return null;
    }
    if (isBioBusy) return null;
    const support = webAuthnSupport.checked ? webAuthnSupport : await detectWebAuthnSupport();
    if (!support.supported || !support.platformAvailable) {
      window.LuminaToast?.("This device/browser does not support platform biometrics.");
      return null;
    }

    const uid = getCurrentAdminUid();
    const email = getCurrentAdminEmail();
    const profile = getCurrentAdminProfile();
    const methodLabel = getBiometricMethodLabel();
    const devInfo = detectDeviceInfo();
    const deviceLabel = String(customLabel || devInfo.label).trim().slice(0, 48) || devInfo.label;

    const challengeBytes = randomChallengeBytes(32);
    const challengeB64 = bufferToBase64Url(challengeBytes);
    const userIdBytes = new TextEncoder().encode(`lumina_admin:${uid}`);
    const existingLocalCreds = getLocalDeviceCreds(uid);
    const excludeCredentials = existingLocalCreds
      .map((c) => {
        try {
          return { type: "public-key", id: base64UrlToBuffer(c.credentialId), transports: ["internal"] };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const publicKey = {
      challenge: challengeBytes,
      rp: {
        name: "Lumina Edu LK Admin",
        ...(isValidRpId(window.location.hostname) ? { id: window.location.hostname } : {})
      },
      user: {
        id: userIdBytes,
        name: email,
        displayName: profile?.name || email
      },
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" }
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
        requireResidentKey: false
      },
      timeout: 60000,
      attestation: "none",
      ...(excludeCredentials.length ? { excludeCredentials } : {})
    };

    isBioBusy = true;
    try {
      const credential = await navigator.credentials.create({ publicKey });
      if (!credential || !credential.rawId) {
        throw new Error("Biometric registration did not return a credential.");
      }

      if (credential.response?.clientDataJSON) {
        const valid = verifyClientDataChallenge(credential.response.clientDataJSON, challengeB64, "webauthn.create");
        if (!valid) throw new Error("Security verification failed during registration.");
      }

      const credentialId = bufferToBase64Url(credential.rawId);
      const credKey = toFirebaseCredKey(credentialId);
      const now = Date.now();
      const record = {
        credentialId,
        deviceLabel,
        userAgent: (navigator.userAgent || "").slice(0, 260),
        createdAt: now,
        lastUsedAt: now,
        deviceId: getLocalDeviceId(),
        credKey,
        email
      };

      biometricsMap[credKey] = record;
      writeBiometricsCache(uid, biometricsMap);
      addLocalCredKey(uid, credKey);

      if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        await window.LuminaFirebase.db.ref(`adminSecurity/biometrics/${uid}/${credKey}`).set(record).catch(() => {});
      }

      window.LuminaToast?.(`${methodLabel} registered for "${deviceLabel}"!`);
      return record;
    } finally {
      isBioBusy = false;
    }
  }

  async function triggerBiometricVerify({ useAllAccountCreds = false } = {}) {
    if (!isAuthorizedAdmin() || isBioBusy) return;
    const uid = getCurrentAdminUid();
    const methodLabel = getBiometricMethodLabel();
    const localCreds = getLocalDeviceCreds(uid);
    const allCreds = getRegisteredCredsList();
    const candidates = useAllAccountCreds ? allCreds : (localCreds.length ? localCreds : allCreds);

    if (!candidates.length) {
      updateLockOverlayCopy();
      showBioPanel("register");
      setBioVisualState("idle", "fa-solid fa-shield-halved", `Set Up ${methodLabel}`, `No biometric device registered yet. Register ${methodLabel} now.`);
      return;
    }

    const allowCredentials = candidates
      .map((c) => {
        try {
          return {
            type: "public-key",
            id: base64UrlToBuffer(c.credentialId),
            transports: ["internal"]
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    if (!allowCredentials.length) {
      showLockFeedback("Stored biometric keys are invalid. Please register this device again.", "error");
      showBioPanel("register");
      return;
    }

    const challengeBytes = randomChallengeBytes(32);
    const challengeB64 = bufferToBase64Url(challengeBytes);

    const publicKey = {
      challenge: challengeBytes,
      ...(isValidRpId(window.location.hostname) ? { rpId: window.location.hostname } : {}),
      allowCredentials,
      userVerification: "required",
      timeout: 60000
    };

    isBioBusy = true;
    showLockFeedback("", "error");
    setBioVisualState("scanning", "fa-solid fa-fingerprint", "Biometric Verification", `Waiting for ${methodLabel}...`);
    const verifyBtn = document.getElementById("bio-verify-btn");
    if (verifyBtn) verifyBtn.disabled = true;

    try {
      const assertion = await navigator.credentials.get({ publicKey });
      if (!assertion || !assertion.rawId) {
        throw new Error("Verification cancelled.");
      }

      if (assertion.response?.clientDataJSON) {
        const valid = verifyClientDataChallenge(assertion.response.clientDataJSON, challengeB64, "webauthn.get");
        if (!valid) throw new Error("Challenge verification failed. Please retry.");
      }

      const matchedId = bufferToBase64Url(assertion.rawId);
      const matchedCred = allCreds.find((c) => c.credentialId === matchedId);
      if (!matchedCred) {
        throw new Error("This biometric key has been revoked. Please register this device again.");
      }

      const now = Date.now();
      matchedCred.lastUsedAt = now;
      biometricsMap[matchedCred.credKey] = { ...matchedCred, lastUsedAt: now };
      writeBiometricsCache(uid, biometricsMap);
      addLocalCredKey(uid, matchedCred.credKey);

      if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        window.LuminaFirebase.db
          .ref(`adminSecurity/biometrics/${uid}/${matchedCred.credKey}/lastUsedAt`)
          .set(now)
          .catch(() => {});
      }

      setBioVisualState("success", "fa-solid fa-check", "Verified", "Unlocking Lumina Admin Control...");
      startSession("webauthn", matchedCred.deviceLabel);
      setTimeout(() => {
        openAdminView();
        window.LuminaToast?.(`Unlocked with ${methodLabel} (15 min session)`);
      }, 280);
    } catch (err) {
      const name = err?.name || "";
      let msg = err?.message || "Biometric verification failed.";
      if (name === "NotAllowedError") {
        msg = `${methodLabel} prompt was cancelled or timed out. Tap below to try again.`;
      } else if (name === "InvalidStateError" || name === "SecurityError") {
        msg = `Could not verify ${methodLabel} on this domain. Try registering this device.`;
      }
      setBioVisualState("error", "fa-solid fa-fingerprint", "Verification Required", `Tap to retry with ${methodLabel}.`);
      showLockFeedback(msg, "error");
    } finally {
      isBioBusy = false;
      if (verifyBtn) verifyBtn.disabled = false;
    }
  }

  function bindLockModal() {
    document.getElementById("close-admin-lock")?.addEventListener("click", () => {
      document.getElementById("admin-lock-modal")?.classList.add("hidden");
    });

    document.getElementById("admin-lock-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "admin-lock-modal") {
        document.getElementById("admin-lock-modal")?.classList.add("hidden");
      }
    });

    document.getElementById("bio-verify-btn")?.addEventListener("click", () => {
      triggerBiometricVerify({ useAllAccountCreds: false });
    });

    document.getElementById("bio-switch-register-btn")?.addEventListener("click", () => {
      showLockFeedback("", "error");
      updateLockOverlayCopy();
      const methodLabel = getBiometricMethodLabel();
      setBioVisualState("idle", "fa-solid fa-shield-halved", `Register ${methodLabel}`, "Add this device to your authorized biometric keys.");
      showBioPanel("register");
    });

    document.getElementById("bio-back-to-verify-btn")?.addEventListener("click", () => {
      showLockFeedback("", "error");
      updateLockOverlayCopy();
      const methodLabel = getBiometricMethodLabel();
      setBioVisualState("idle", "fa-solid fa-fingerprint", "Biometric Verification", `Unlock with ${methodLabel}.`);
      showBioPanel("verify");
      triggerBiometricVerify({ useAllAccountCreds: true });
    });

    document.getElementById("bio-register-btn")?.addEventListener("click", async () => {
      const btn = document.getElementById("bio-register-btn");
      const labelInput = document.getElementById("bio-device-label-input");
      const methodLabel = getBiometricMethodLabel();
      if (btn) btn.disabled = true;
      showLockFeedback("", "error");
      setBioVisualState("scanning", "fa-solid fa-shield-halved", `Setting Up ${methodLabel}`, `Confirm ${methodLabel} prompt on your device...`);
      try {
        const record = await registerBiometricCredential(labelInput?.value || "");
        if (record) {
          setBioVisualState("success", "fa-solid fa-check", "Device Registered!", "Unlocking Lumina Admin Control...");
          startSession("webauthn", record.deviceLabel);
          setTimeout(() => openAdminView(), 320);
        }
      } catch (err) {
        const name = err?.name || "";
        let msg = err?.message || `Could not register ${methodLabel}.`;
        if (name === "InvalidStateError") {
          msg = `This device already has ${methodLabel} registered. Tap "Back to Biometric Unlock" to verify.`;
          document.getElementById("bio-back-to-verify-btn")?.classList.remove("hidden");
        } else if (name === "NotAllowedError") {
          msg = `${methodLabel} setup was cancelled. Tap to try again.`;
        }
        setBioVisualState("error", "fa-solid fa-triangle-exclamation", "Setup Cancelled", "Please try again to secure this device.");
        showLockFeedback(msg, "error");
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Fallback PIN form — ONLY displayed when browser/device does not support WebAuthn
    document.getElementById("admin-lock-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!isAuthorizedAdmin()) {
        window.LuminaToast?.("Access denied. Administrators only.");
        return;
      }
      if (webAuthnSupport.supported && webAuthnSupport.platformAvailable) {
        showLockFeedback("Please unlock using your device biometrics.", "error");
        return;
      }
      const pin = document.getElementById("admin-lock-pin")?.value || "";
      if (pin && pin === String(adminCreds.password || "")) {
        setBioVisualState("success", "fa-solid fa-check", "PIN Verified", "Unlocking Lumina Admin Control...");
        startSession("fallback_pin", detectDeviceInfo().label);
        setTimeout(() => {
          openAdminView();
          window.LuminaToast?.("Admin Panel unlocked via Fallback PIN (15 min session)");
        }, 220);
      } else {
        setBioVisualState("error", "fa-solid fa-key", "Invalid PIN", "Please double-check your Admin Fallback PIN.");
        showLockFeedback("Invalid Admin Fallback PIN.", "error");
      }
    });

    document.getElementById("admin-forgot-btn")?.addEventListener("click", async () => {
      const cfg = window.LuminaApp.getIntegrations();
      const backend = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      const targetEmail = getCurrentAdminEmail() || "rajithathejan21@gmail.com";
      try {
        const res = await fetch(`${backend}/api/v1/admin/reset-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: targetEmail, username: adminCreds.username })
        });
        const data = await res.json();
        showLockFeedback(data.message || `Reset email sent to ${targetEmail}!`, "info");
      } catch {
        showLockFeedback(`Reset request logged for ${targetEmail}.`, "info");
      }
    });
  }

  function bindBiometricDeviceManager() {
    document.getElementById("admin-open-devices-btn")?.addEventListener("click", () => {
      const tabBtn = document.querySelector('[data-admin-tab="integrations"]');
      tabBtn?.click();
      setTimeout(() => {
        document.getElementById("admin-biometric-devices-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    });

    document.getElementById("bio-refresh-devices-btn")?.addEventListener("click", async () => {
      const statusEl = document.getElementById("bio-mgr-status");
      if (statusEl) statusEl.textContent = "Refreshing registered devices...";
      await refreshBiometricsFromServer();
      renderBiometricDevices();
      if (statusEl) statusEl.textContent = "Synced with Firebase Realtime Database.";
    });

    document.getElementById("bio-mgr-register-btn")?.addEventListener("click", async () => {
      const btn = document.getElementById("bio-mgr-register-btn");
      const labelInput = document.getElementById("bio-mgr-new-label");
      const statusEl = document.getElementById("bio-mgr-status");
      if (btn) btn.disabled = true;
      try {
        const rec = await registerBiometricCredential(labelInput?.value || "");
        if (rec) {
          if (labelInput) labelInput.value = "";
          if (statusEl) statusEl.textContent = `Registered "${rec.deviceLabel}" successfully!`;
          renderBiometricDevices();
        }
      } catch (err) {
        const msg = err?.name === "InvalidStateError"
          ? "This device is already registered."
          : (err?.name === "NotAllowedError" ? "Registration cancelled." : (err?.message || "Failed to register device."));
        if (statusEl) statusEl.textContent = msg;
        window.LuminaToast?.(msg);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  function renderBiometricDevices() {
    const listEl = document.getElementById("bio-devices-list");
    const emailEl = document.getElementById("bio-mgr-admin-email");
    const labelInput = document.getElementById("bio-mgr-new-label");
    if (!listEl) return;

    const uid = getCurrentAdminUid();
    const email = getCurrentAdminEmail();
    if (emailEl) emailEl.textContent = email || "your admin account";
    if (labelInput && !labelInput.placeholder.includes("•")) {
      labelInput.placeholder = `e.g. ${detectDeviceInfo().label}`;
    }

    const creds = getRegisteredCredsList();
    if (!creds.length) {
      listEl.innerHTML = `
        <div class="bio-empty-state">
          <i class="fa-solid fa-fingerprint"></i>
          <div>No biometric devices registered yet. Tap <strong>Register This Device</strong> to enable ${escHtml(getBiometricMethodLabel())}.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = creds.map((cred) => {
      const dev = detectDeviceInfo(cred.userAgent || "");
      const isThis = isCredentialOnThisDevice(cred, uid);
      return `
        <div class="bio-device-row${isThis ? " is-current" : ""}">
          <div class="bio-device-icon"><i class="fa-solid ${dev.icon}"></i></div>
          <div class="bio-device-info">
            <div class="bio-device-title-row">
              <strong>${escHtml(cred.deviceLabel || dev.label)}</strong>
              ${isThis ? `<span class="bio-this-device-pill">This Device</span>` : ""}
            </div>
            <div class="bio-device-sub">${escHtml(dev.summary)}</div>
            <div class="bio-device-times">
              <span><i class="fa-regular fa-calendar-plus"></i> Added ${escHtml(formatTimestamp(cred.createdAt))}</span>
              <span><i class="fa-regular fa-clock"></i> Last used ${escHtml(formatRelativeTime(cred.lastUsedAt))}</span>
            </div>
          </div>
          <button type="button" class="btn-danger sm bio-revoke-btn" data-revoke-cred="${escHtml(cred.credKey)}">
            <i class="fa-solid fa-trash-can"></i> Revoke
          </button>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-revoke-cred]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const credKey = btn.dataset.revokeCred;
        const target = biometricsMap[credKey];
        if (!target) return;
        const isThis = isCredentialOnThisDevice(target, uid);
        const promptMsg = isThis
          ? `Revoke "${target.deviceLabel}" (THIS device)? You will need to re-register it next time you unlock.`
          : `Revoke "${target.deviceLabel}"? That device will no longer be able to unlock the Admin Panel.`;
        if (!confirm(promptMsg)) return;
        btn.disabled = true;
        try {
          delete biometricsMap[credKey];
          writeBiometricsCache(uid, biometricsMap);
          removeLocalCredKey(uid, credKey);
          if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
            await window.LuminaFirebase.db.ref(`adminSecurity/biometrics/${uid}/${credKey}`).remove();
          }
          window.LuminaToast?.(`Revoked "${target.deviceLabel}".`);
          renderBiometricDevices();
        } catch (err) {
          window.LuminaToast?.(`Could not revoke device: ${err.message}`);
          btn.disabled = false;
        }
      });
    });
  }

  let activeLoginSubTab = "new";
  async function renderLoginActivityTab(subTab) {
    if (subTab) activeLoginSubTab = subTab;
    const listEl = document.getElementById("admin-logins-list");
    const newBtn = document.getElementById("admin-subtab-new-logins");
    const repBtn = document.getElementById("admin-subtab-repeat-logins");
    const newCntEl = document.getElementById("admin-new-logins-count");
    const repCntEl = document.getElementById("admin-repeat-logins-count");
    if (!listEl) return;

    newBtn?.classList.toggle("active", activeLoginSubTab === "new");
    repBtn?.classList.toggle("active", activeLoginSubTab === "repeat");
    if (!window._luminaLoginsSubBound) {
      window._luminaLoginsSubBound = true;
      newBtn?.addEventListener("click", () => renderLoginActivityTab("new"));
      repBtn?.addEventListener("click", () => renderLoginActivityTab("repeat"));
      document.getElementById("admin-refresh-logins-btn")?.addEventListener("click", () => renderLoginActivityTab());
    }

    listEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading logins...</div>`;
    if (!window.LuminaFirebase?.isLive || !window.LuminaFirebase?.db) {
      listEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px;">Firebase not connected.</div>`;
      return;
    }

    try {
      const db = window.LuminaFirebase.db;
      const [newSnap, repSnap, presSnap] = await Promise.all([
        db.ref("adminLoginLogs/newLogins").once("value"),
        db.ref("adminLoginLogs/repeatLogins").once("value"),
        db.ref("presence").once("value")
      ]);
      const presMap = presSnap.val() || {};
      const onlineUids = new Set(Object.entries(presMap).filter(([, p]) => p && p.online).map(([u]) => u));
      const newArr = Object.values(newSnap.val() || {}).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const repArr = Object.values(repSnap.val() || {}).sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0));
      const signedOutCount = newArr.filter((u) => !onlineUids.has(u.uid)).length;
      const totalReturnCount = repArr.reduce((acc, u) => acc + Math.max(0, (u.count || 1) - 1), 0);

      if (document.getElementById("admin-kpi-online")) document.getElementById("admin-kpi-online").textContent = String(onlineUids.size);
      if (document.getElementById("admin-kpi-new")) document.getElementById("admin-kpi-new").textContent = String(newArr.length);
      if (document.getElementById("admin-kpi-returnings")) document.getElementById("admin-kpi-returnings").textContent = String(totalReturnCount);
      if (document.getElementById("admin-kpi-signedout")) document.getElementById("admin-kpi-signedout").textContent = String(signedOutCount);
      if (newCntEl) newCntEl.textContent = String(newArr.length);
      if (repCntEl) repCntEl.textContent = String(repArr.length);

      const fmt = (ts) => ts ? new Date(ts).toLocaleString([], { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
      const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

      if (activeLoginSubTab === "new") {
        if (!newArr.length) {
          listEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px;">No new sign-ups yet on lumina-edu-lk.</div>`;
          return;
        }
        listEl.innerHTML = newArr.map((u) => `
          <div class="admin-login-row">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.95rem;">${esc(u.name)} <span class="muted" style="font-weight:500;">@${esc(u.username)}</span></div>
              <div class="admin-login-meta">
                <div><i class="fa-solid fa-envelope"></i> ${esc(u.email)}</div>
                <div><i class="fa-solid fa-phone"></i> ${esc(u.phone || "—")} • <i class="fa-solid fa-graduation-cap"></i> ${esc(u.batchYear || "—")} A/L</div>
                <div><i class="fa-regular fa-clock"></i> Joined: ${fmt(u.createdAt)}</div>
              </div>
            </div>
            <span class="admin-login-badge" style="background:${onlineUids.has(u.uid) ? "linear-gradient(135deg,#16a34a,#22c55e)" : "rgba(244,63,94,0.22);color:#fda4af"};">${onlineUids.has(u.uid) ? "ONLINE" : "SIGNED OUT"}</span>
          </div>
        `).join("");
      } else {
        if (!repArr.length) {
          listEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px;">No login activity recorded yet.</div>`;
          return;
        }
        listEl.innerHTML = repArr.map((u) => {
          const recent = Array.isArray(u.history) ? u.history.slice(-5).reverse().map(fmt).join(" • ") : fmt(u.lastLoginAt);
          return `
            <div class="admin-login-row">
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;font-size:0.95rem;">${esc(u.name)} <span class="muted" style="font-weight:500;">@${esc(u.username)}</span></div>
                <div class="admin-login-meta">
                  <div><i class="fa-solid fa-envelope"></i> ${esc(u.email)} • <i class="fa-solid fa-phone"></i> ${esc(u.phone || "—")}</div>
                  <div><i class="fa-regular fa-clock"></i> Last: ${fmt(u.lastLoginAt)}</div>
                  <div style="opacity:0.8;font-size:0.73rem;margin-top:2px;">History: ${esc(recent)}</div>
                </div>
              </div>
              <span class="admin-login-badge">${u.count || 1}×</span>
            </div>
          `;
        }).join("");
      }
    } catch (err) {
      listEl.innerHTML = `<div class="error-banner">Could not load login logs: ${err?.message || "Permission denied"}</div>`;
    }
  }


  // === v11.0 Manage Classes Bulk Actions & AI Site Editor Photo Upload ===
  function bindV11AdminExtras() {
    if (window._luminaV11ExtrasBound) return;
    window._luminaV11ExtrasBound = true;

    const getMgrContext = () => {
      const year = document.getElementById("mgr-year")?.value || "2027";
      const category = document.getElementById("mgr-category")?.value || "theory";
      const teacherId = document.getElementById("mgr-teacher")?.value || "";
      const lessonId = document.getElementById("mgr-lesson")?.value || "";
      const teacher = (window.LuminaSyllabus.teachers || []).find((t) => t.id === teacherId);
      return { year, category, teacherId, lessonId, subjectId: teacher?.subjectId || "", key: `${year}_${category}_${teacherId}_${lessonId}` };
    };

    const moveSelectedLesson = (delta) => {
      const ctx = getMgrContext();
      if (!ctx.subjectId || !ctx.lessonId) return window.LuminaToast?.("Select a lesson first.");
      const lessons = [...(window.LuminaApp.getSyllabusForSubject?.(ctx.subjectId) || [])];
      const idx = lessons.findIndex((l) => l.id === ctx.lessonId);
      const nextIdx = idx + delta;
      if (idx === -1 || nextIdx < 0 || nextIdx >= lessons.length) return;
      [lessons[idx], lessons[nextIdx]] = [lessons[nextIdx], lessons[idx]];
      window.LuminaApp.saveSyllabusForSubject?.(ctx.subjectId, lessons);
      populateManageDropdowns();
      const sel = document.getElementById("mgr-lesson");
      if (sel) sel.value = ctx.lessonId;
      renderManageList();
      window.LuminaToast?.("Lesson order updated!");
    };
    document.getElementById("mgr-move-lesson-up-btn")?.addEventListener("click", () => moveSelectedLesson(-1));
    document.getElementById("mgr-move-lesson-down-btn")?.addEventListener("click", () => moveSelectedLesson(1));

    document.getElementById("mgr-rename-lesson-btn")?.addEventListener("click", () => {
      const ctx = getMgrContext();
      if (!ctx.subjectId || !ctx.lessonId) return window.LuminaToast?.("Select a lesson first.");
      const lessons = [...(window.LuminaApp.getSyllabusForSubject?.(ctx.subjectId) || [])];
      const idx = lessons.findIndex((l) => l.id === ctx.lessonId);
      if (idx === -1) return window.LuminaToast?.("Lesson not found.");
      const nextName = prompt("Enter new lesson title:", lessons[idx].title);
      if (!nextName || !nextName.trim()) return;
      lessons[idx] = { ...lessons[idx], title: nextName.trim() };
      window.LuminaApp.saveSyllabusForSubject?.(ctx.subjectId, lessons);
      populateManageDropdowns();
      window.LuminaToast?.("Lesson renamed!");
    });

    document.getElementById("mgr-delete-all-recs-btn")?.addEventListener("click", async () => {
      const ctx = getMgrContext();
      if (!confirm(`Delete ALL recordings in ${ctx.key}?`)) return;
      if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        await window.LuminaFirebase.db.ref(`resources/${ctx.key}`).set([]).catch(() => {});
      }
      populateManageDropdowns();
      window.LuminaToast?.("All recordings in this lesson deleted.");
    });

    document.getElementById("mgr-delete-all-tutes-btn")?.addEventListener("click", async () => {
      const ctx = getMgrContext();
      if (!confirm(`Delete ALL tutes in ${ctx.key}?`)) return;
      if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        await window.LuminaFirebase.db.ref(`lessonTutes/${ctx.key}`).set([]).catch(() => {});
      }
      populateManageDropdowns();
      window.LuminaToast?.("All tutes in this lesson deleted.");
    });

    document.getElementById("mgr-delete-lesson-btn")?.addEventListener("click", async () => {
      const ctx = getMgrContext();
      if (!ctx.subjectId || !ctx.lessonId) return window.LuminaToast?.("Select a lesson first.");
      if (!confirm("Delete this entire lesson along with its recordings and tutes?")) return;
      if (window.LuminaFirebase?.isLive && window.LuminaFirebase?.db) {
        await window.LuminaFirebase.db.ref(`resources/${ctx.key}`).remove().catch(() => {});
        await window.LuminaFirebase.db.ref(`lessonTutes/${ctx.key}`).remove().catch(() => {});
      }
      const lessons = (window.LuminaApp.getSyllabusForSubject?.(ctx.subjectId) || []).filter((l) => l.id !== ctx.lessonId);
      window.LuminaApp.saveSyllabusForSubject?.(ctx.subjectId, lessons);
      populateManageDropdowns();
      window.LuminaToast?.("Entire lesson deleted.");
    });

    document.getElementById("ai-edit-photo-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const prev = document.getElementById("ai-edit-photo-url-preview");
      if (prev) prev.textContent = "Uploading image to R2...";
      try {
        const url = await window.LuminaChat?.uploadFileToR2?.(file, "site_assets");
        if (url) {
          if (prev) prev.innerHTML = `Uploaded: <code style="color:var(--accent);">${url}</code> (added to command!)`;
          const cmd = document.getElementById("ai-edit-command");
          if (cmd) cmd.value = `${cmd.value.trim()}
Use uploaded image URL: ${url}`.trim();
          window.LuminaToast?.("Image uploaded for AI Site Editor!");
        }
      } catch (err) {
        if (prev) prev.textContent = "Upload failed. Try again.";
      }
    });
  }

  function bindTabs() {
    bindV11AdminExtras();
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isSessionValid()) return;
        document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".admin-panel-tab").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const tabId = btn.dataset.adminTab;
        document.getElementById(`admin-tab-${tabId}`)?.classList.add("active");
        if (tabId === "logins") renderLoginActivityTab("new");
        if (tabId === "users") renderLoggedInUsers();
        if (tabId === "discussions") refreshDiscussionPapersDropdown();
        if (tabId === "manage") populateManageDropdowns();
        if (tabId === "themes") renderThemePicker();
        if (tabId === "ai-editor") loadAiFileHistory();
        if (tabId === "integrations") renderBiometricDevices();
      });
    });
  }

  function populateDropdowns() {
    const teacherOptions = window.LuminaSyllabus.teachers
      .map((t) => `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`)
      .join("");

    ["ingest-teacher", "disc-teacher", "rec-teacher", "mgr-teacher"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = teacherOptions;
    });

    const recTeacher = document.getElementById("rec-teacher");
    const recCategory = document.getElementById("rec-category");
    if (recTeacher) {
      const formatTeacherOption = (t, cat) => {
        if (cat === "rapid_revision" && t.rapidRevisionTitle) {
          return `<option value="${t.id}">${t.rapidRevisionTitle}</option>`;
        }
        return `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`;
      };
      const updateRecLessons = () => {
        const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === recTeacher.value);
        const lessons = window.LuminaApp.getSyllabusForSubject(teacher?.subjectId || "physics");
        const lessonSel = document.getElementById("rec-lesson");
        if (lessonSel) {
          const spOpt = teacher?.hasSuperPracticals
            ? `<option value="phy_super_practicals">★ Super Practicals — සුපිරි ප්‍රායෝගික පරීක්ෂණ</option>`
            : "";
          lessonSel.innerHTML = spOpt + lessons.map((l) => `<option value="${l.id}">${l.title}</option>`).join("");
        }
        const phyPanel = document.getElementById("phy-books-admin-panel");
        if (phyPanel) {
          phyPanel.classList.toggle("hidden", !teacher?.hasShadowReviewBooks);
        }
      };
      const syncRecTeachers = () => {
        const cat = recCategory?.value || "theory";
        const prev = recTeacher.value;
        const allowed = window.LuminaSyllabus.teachers.filter((t) => !t.supports || t.supports[cat] !== false);
        recTeacher.innerHTML = allowed.map((t) => formatTeacherOption(t, cat)).join("");
        if (allowed.some((t) => t.id === prev)) recTeacher.value = prev;
        updateRecLessons();
      };
      recCategory?.addEventListener("change", syncRecTeachers);
      recTeacher.addEventListener("change", updateRecLessons);
      syncRecTeachers();
    }

    const recYearSel = document.getElementById("rec-year");
    const sync2026Panel = () => {
      document.getElementById("auto-2026-lesson-panel")?.classList.remove("hidden");
      document.getElementById("smart-quote-panel")?.classList.remove("hidden");
    };
    recYearSel?.addEventListener("change", sync2026Panel);
    recTeacher?.addEventListener("change", sync2026Panel);
    sync2026Panel();

    document.getElementById("disc-year")?.addEventListener("change", refreshDiscussionPapersDropdown);
    document.getElementById("disc-teacher")?.addEventListener("change", refreshDiscussionPapersDropdown);
  }

  async function refreshDiscussionPapersDropdown() {
    const year = document.getElementById("disc-year")?.value;
    const teacherId = document.getElementById("disc-teacher")?.value;
    const paperSel = document.getElementById("disc-paper-select");
    if (!year || !teacherId || !paperSel) return;

    const key = `${year}_papers_${teacherId}`;
    let papers = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const snap = await window.LuminaFirebase.db.ref(`resources/${key}`).once("value").catch(() => null);
      const val = snap?.val();
      papers = Array.isArray(val) ? val : Object.values(val || {});
    }

    if (!papers.length) {
      paperSel.innerHTML = `<option value="">No papers uploaded for this teacher yet</option>`;
      return;
    }

    paperSel.innerHTML = papers
      .map((p, idx) => `<option value="${idx}">${p.title || `Paper #${idx + 1}`}</option>`)
      .join("");
  }

  async function savePaperDiscussionLinks() {
    const year = document.getElementById("disc-year").value;
    const teacherId = document.getElementById("disc-teacher").value;
    const paperIdx = parseInt(document.getElementById("disc-paper-select").value, 10);
    const fullYt = document.getElementById("disc-full-yt").value.trim();
    const mcqYt = document.getElementById("disc-mcq-yt").value.trim();
    const essayYt = document.getElementById("disc-essay-yt").value.trim();

    if (isNaN(paperIdx)) {
      window.LuminaToast?.("Select a paper first.");
      return;
    }
    if (!fullYt && !mcqYt && !essayYt) {
      window.LuminaToast?.("Paste at least one YouTube Discussion URL.");
      return;
    }

    const key = `${year}_papers_${teacherId}`;
    const ref = window.LuminaFirebase.db.ref(`resources/${key}`);
    const snap = await ref.once("value");
    const val = snap.val();
    const papers = Array.isArray(val) ? val : Object.values(val || {});
    const target = papers[paperIdx];
    if (!target) {
      window.LuminaToast?.("Selected paper not found.");
      return;
    }

    target.sections = target.sections || [];
    const upsertVideoSection = (label, url) => {
      if (!url) return;
      const existing = target.sections.find((s) => s.label === label && s.kind === "video");
      if (existing) {
        existing.mediums = { sm: url };
      } else {
        target.sections.push({ label, kind: "video", mediums: { sm: url } });
      }
    };

    upsertVideoSection("PAPER DISCUSSION", fullYt);
    upsertVideoSection("MCQ DISCUSSION", mcqYt);
    upsertVideoSection("ESSAY DISCUSSION", essayYt);

    await ref.set(papers);
    document.getElementById("disc-full-yt").value = "";
    document.getElementById("disc-mcq-yt").value = "";
    document.getElementById("disc-essay-yt").value = "";
    window.LuminaToast?.(`Discussion YouTube link(s) added to ${target.title}!`);
  }

  let manageDropdownsBound = false;
  function populateManageDropdowns() {
    const teacherSel = document.getElementById("mgr-teacher");
    const yearSel = document.getElementById("mgr-year");
    const catSel = document.getElementById("mgr-category");
    const lessonSel = document.getElementById("mgr-lesson");
    const lessonWrap = document.getElementById("mgr-lesson-wrap");
    if (!teacherSel || !catSel || !lessonSel) return;

    const prevTeacher = teacherSel.value;
    teacherSel.innerHTML = window.LuminaSyllabus.teachers
      .map((t) => `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`)
      .join("");
    if (prevTeacher) teacherSel.value = prevTeacher;

    const syncLessons = () => {
      const cat = catSel.value;
      const isPapers = cat === "papers";
      lessonWrap?.classList.toggle("hidden", isPapers);
      document.getElementById("mgr-paper-type-wrap")?.classList.toggle("hidden", !isPapers);
      const prevT = teacherSel.value;
      const allowed = window.LuminaSyllabus.teachers.filter((x) => !x.supports || x.supports[cat] !== false);
      teacherSel.innerHTML = allowed.map((x) => (
        cat === "rapid_revision" && x.rapidRevisionTitle
          ? `<option value="${x.id}">${x.rapidRevisionTitle}</option>`
          : `<option value="${x.id}">${x.subjectName} — ${x.name}</option>`
      )).join("");
      if (allowed.some((x) => x.id === prevT)) teacherSel.value = prevT;
      const t = allowed.find((x) => x.id === teacherSel.value);
      const lessons = t ? window.LuminaApp.getSyllabusForSubject(t.subjectId) : [];
      const spOpt = t?.hasSuperPracticals
        ? `<option value="phy_super_practicals">★ Super Practicals — සුපිරි ප්‍රායෝගික පරීක්ෂණ</option>`
        : "";
      lessonSel.innerHTML = spOpt + lessons.map((l) => `<option value="${l.id}">${l.title}</option>`).join("");
      renderManageList();
    };

    if (!manageDropdownsBound) {
      manageDropdownsBound = true;
      yearSel?.addEventListener("change", renderManageList);
      catSel.addEventListener("change", syncLessons);
      teacherSel.addEventListener("change", syncLessons);
      lessonSel.addEventListener("change", renderManageList);
      document.getElementById("mgr-paper-type")?.addEventListener("change", renderManageList);
    }
    syncLessons();
  }

  function getManageResourceKey() {
    const year = document.getElementById("mgr-year")?.value || "2027";
    const teacherSel = document.getElementById("mgr-teacher");
    if (teacherSel && !teacherSel.options.length && window.LuminaSyllabus?.teachers?.length) {
      teacherSel.innerHTML = window.LuminaSyllabus.teachers
        .map((t) => `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`)
        .join("");
    }
    const cat = document.getElementById("mgr-category")?.value || "papers";
    const teacherId = document.getElementById("mgr-teacher")?.value || "";
    const lessonId = document.getElementById("mgr-lesson")?.value || "";
    return cat === "papers"
      ? `${year}_papers_${teacherId}`
      : `${year}_${cat}_${teacherId}_${lessonId}`;
  }

  async function renderManageList() {
    const listEl = document.getElementById("mgr-items-list");
    const tutesSec = document.getElementById("mgr-tutes-section");
    const tutesEl = document.getElementById("mgr-tutes-list");
    if (!listEl) return;

    const cat = document.getElementById("mgr-category")?.value || "papers";
    const key = getManageResourceKey();
    listEl.innerHTML = `<div class="muted" style="font-size:0.85rem;">Loading...</div>`;

    let items = [];
    let tutes = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const snap = await window.LuminaFirebase.db.ref(`resources/${key}`).once("value").catch(() => null);
      const raw = snap?.val();
      items = Array.isArray(raw) ? raw : Object.values(raw || {});
      if (cat !== "papers") {
        const [tSnap, shSnap, mcqSnap] = await Promise.all([
          window.LuminaFirebase.db.ref(`lessonTutes/${key}`).once("value").catch(() => null),
          window.LuminaFirebase.db.ref(`lessonTutes/${key}__shadow`).once("value").catch(() => null),
          window.LuminaFirebase.db.ref(`lessonTutes/${key}__mcqreview`).once("value").catch(() => null)
        ]);
        const toArr = (s) => { const v = s?.val(); return Array.isArray(v) ? v : Object.values(v || {}); };
        tutes = [
          ...toArr(tSnap).map((x, idx) => ({ ...x, _dbPath: `lessonTutes/${key}`, _idx: idx, _tag: "Whole Tute" })),
          ...toArr(shSnap).map((x, idx) => ({ ...x, _dbPath: `lessonTutes/${key}__shadow`, _idx: idx, _tag: "Shadow Book" })),
          ...toArr(mcqSnap).map((x, idx) => ({ ...x, _dbPath: `lessonTutes/${key}__mcqreview`, _idx: idx, _tag: "Mcq Review Book" }))
        ];
      }
    }

    const paperTypeFilter = document.getElementById("mgr-paper-type")?.value || "all";
    const visibleEntries = items.map((item, origIdx) => ({ item, origIdx })).filter(({ item }) => {
      if (cat !== "papers" || paperTypeFilter === "all") return true;
      const isMain = String(item?.paperType || "").toLowerCase().includes("main");
      return paperTypeFilter === "main" ? isMain : !isMain;
    });

    if (!visibleEntries.length) {
      listEl.innerHTML = `<div class="muted" style="font-size:0.85rem;padding:12px 0;">No uploaded ${cat} found for this selection.</div>`;
    } else {
      const clearItemsBtnHtml = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">
          <button type="button" class="btn-glass sm" id="mgr-clear-all-items-btn" style="color:#ff453a;border-color:rgba(255,69,58,0.45);">
            <i class="fa-solid fa-trash-can"></i> Delete ALL ${cat === "papers" ? "Papers" : "Recordings"} in This Selection (${visibleEntries.length})
          </button>
        </div>
      `;
      listEl.innerHTML = clearItemsBtnHtml + visibleEntries.map(({ item, origIdx: idx }) => `
        <div class="tute-list-row" data-mgr-row="${idx}" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.92rem;">${idx + 1}. ${item.title || "Untitled"}</div>
              <div class="muted" style="font-size:0.76rem;">${item.date || ""}${item.paperType ? ` • ${item.paperType}` : ""}${item.videoUrl ? " • Video" : ""}${item.pdfUrl ? " • PDF" : ""}</div>
            </div>
            <div style="display:flex;gap:8px;flex-shrink:0;">
              <button type="button" class="btn-glass sm" data-mgr-up="${idx}" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>
              <button type="button" class="btn-glass sm" data-mgr-down="${idx}" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>
              <button type="button" class="btn-glass sm" data-mgr-edit="${idx}"><i class="fa-solid fa-pen"></i> Edit</button>
              ${cat !== "papers" && item.pdfUrl ? `<button type="button" class="btn-glass sm" style="color:#fbbf24;border-color:rgba(251,191,36,0.4);" data-mgr-del-pdf="${idx}"><i class="fa-solid fa-file-circle-xmark"></i> Remove PDF</button>` : ""}
              <button type="button" class="btn-glass sm" style="color:#ff453a;border-color:rgba(255,69,58,0.4);" data-mgr-del="${idx}"><i class="fa-solid fa-trash"></i> Delete</button>
            </div>
          </div>
          <div class="hidden" id="mgr-edit-form-${idx}" style="display:none;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.1);">
            <div class="form-grid-2">
              <div class="input-group"><label>Title</label><input type="text" id="mgr-ed-title-${idx}" value="${(item.title || "").replace(/"/g, "&quot;")}" /></div>
              <div class="input-group"><label>Date</label><input type="text" id="mgr-ed-date-${idx}" value="${(item.date || "").replace(/"/g, "&quot;")}" /></div>
            </div>
            ${cat !== "papers" ? `
              <div class="form-grid-2">
                <div class="input-group"><label>YouTube Video URL</label><input type="url" id="mgr-ed-vid-${idx}" value="${(item.videoUrl || "").replace(/"/g, "&quot;")}" /></div>
                <div class="input-group"><label>Individual PDF URL</label><input type="url" id="mgr-ed-pdf-${idx}" value="${(item.pdfUrl || "").replace(/"/g, "&quot;")}" /></div>
              </div>
            ` : `
              <div class="input-group"><label>Paper Type</label><input type="text" id="mgr-ed-ptype-${idx}" value="${(item.paperType || "Full Paper").replace(/"/g, "&quot;")}" /></div>
            `}
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn-primary sm" data-mgr-save="${idx}"><i class="fa-solid fa-floppy-disk"></i> Save Changes</button>
              <button type="button" class="btn-glass sm" data-mgr-cancel="${idx}">Cancel</button>
            </div>
          </div>
        </div>
      `).join("");

      const swapMgrItem = async (idx, delta) => {
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= items.length) return;
        [items[idx], items[nextIdx]] = [items[nextIdx], items[idx]];
        await window.LuminaFirebase.db.ref(`resources/${key}`).set(items);
        window.LuminaToast?.("Order updated!");
        renderManageList();
      };
      listEl.querySelectorAll("[data-mgr-up]").forEach((btn) => {
        btn.addEventListener("click", () => swapMgrItem(Number(btn.dataset.mgrUp), -1));
      });
      listEl.querySelectorAll("[data-mgr-down]").forEach((btn) => {
        btn.addEventListener("click", () => swapMgrItem(Number(btn.dataset.mgrDown), 1));
      });
      listEl.querySelectorAll("[data-mgr-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const form = document.getElementById(`mgr-edit-form-${btn.dataset.mgrEdit}`);
          if (form) {
            const isOpen = form.style.display === "flex";
            form.style.display = isOpen ? "none" : "flex";
            form.classList.toggle("hidden", isOpen);
          }
        });
      });
      listEl.querySelectorAll("[data-mgr-cancel]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const form = document.getElementById(`mgr-edit-form-${btn.dataset.mgrCancel}`);
          if (form) { form.style.display = "none"; form.classList.add("hidden"); }
        });
      });
      listEl.querySelectorAll("[data-mgr-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.mgrSave);
          if (!items[idx]) return;
          items[idx].title = document.getElementById(`mgr-ed-title-${idx}`)?.value.trim() || items[idx].title;
          items[idx].date = document.getElementById(`mgr-ed-date-${idx}`)?.value.trim() || items[idx].date;
          if (cat !== "papers") {
            items[idx].videoUrl = document.getElementById(`mgr-ed-vid-${idx}`)?.value.trim() || "";
            items[idx].pdfUrl = document.getElementById(`mgr-ed-pdf-${idx}`)?.value.trim() || "";
          } else {
            items[idx].paperType = document.getElementById(`mgr-ed-ptype-${idx}`)?.value.trim() || items[idx].paperType;
          }
          await window.LuminaFirebase.db.ref(`resources/${key}`).set(items);
          window.LuminaToast?.("Updated cleanly!");
          renderManageList();
        });
      });
      listEl.querySelectorAll("[data-mgr-del-pdf]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.mgrDelPdf);
          if (!items[idx]) return;
          if (!confirm(`Remove attached PDF from "${items[idx].title}"?`)) return;
          items[idx].pdfUrl = "";
          await window.LuminaFirebase.db.ref(`resources/${key}`).set(items);
          window.LuminaToast?.("Attached PDF removed!");
          renderManageList();
        });
      });
      document.getElementById("mgr-clear-all-items-btn")?.addEventListener("click", async () => {
        if (!confirm(`Delete ALL ${visibleEntries.length} ${cat === "papers" ? "paper(s)" : "recording(s)"} in this selection? This cannot be undone.`)) return;
        const removeSet = new Set(visibleEntries.map((v) => v.origIdx));
        const remaining = items.filter((_, i) => !removeSet.has(i));
        await window.LuminaFirebase.db.ref(`resources/${key}`).set(remaining);
        window.LuminaToast?.(`Deleted all ${visibleEntries.length} item(s) cleanly!`);
        renderManageList();
      });
      listEl.querySelectorAll("[data-mgr-del]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.mgrDel);
          const target = items[idx];
          if (!target) return;
          if (!confirm(`Delete "${target.title}"? This cannot be undone.`)) return;
          items.splice(idx, 1);
          await window.LuminaFirebase.db.ref(`resources/${key}`).set(items);
          window.LuminaToast?.(`Deleted "${target.title}".`);
          renderManageList();
        });
      });
    }

    if (cat === "papers" || !tutesSec || !tutesEl) {
      tutesSec?.classList.add("hidden");
      return;
    }
    tutesSec.classList.remove("hidden");
    if (!tutes.length) {
      tutesEl.innerHTML = `<div class="muted" style="font-size:0.84rem;">No whole-lesson tutes linked yet.</div>`;
      return;
    }
    const clearAllBtnHtml = `
      <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
        <button type="button" class="btn-glass sm" id="mgr-clear-all-tutes-btn" style="color:#ff453a;border-color:rgba(255,69,58,0.45);">
          <i class="fa-solid fa-trash-can"></i> Remove All Tutes in This Lesson (${tutes.length})
        </button>
      </div>
    `;
    tutesEl.innerHTML = clearAllBtnHtml + tutes.map((t, idx) => `
      <div class="tute-list-row">
        <div class="tute-list-info">
          <div class="tute-list-name">${idx + 1}. ${t.name || "Unit Tute"} <span class="paper-tag" style="font-size:0.68rem;margin-left:6px;">${t._tag || "Tute"}</span></div>
        </div>
        <div class="tute-list-actions">
          <button type="button" class="btn-glass sm" data-tute-rename="${idx}"><i class="fa-solid fa-pen"></i> Rename</button>
          <button type="button" class="btn-glass sm" style="color:#ff453a;border-color:rgba(255,69,58,0.4);" data-tute-del="${idx}"><i class="fa-solid fa-trash"></i> Delete</button>
        </div>
      </div>
    `).join("");

    tutesEl.querySelectorAll("[data-tute-rename]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const target = tutes[Number(btn.dataset.tuteRename)];
        if (!target) return;
        const newName = prompt("Enter new PDF name:", target.name || "");
        if (!newName || !newName.trim()) return;
        const ref = window.LuminaFirebase.db.ref(target._dbPath);
        const snap = await ref.once("value");
        const arr = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
        if (arr[target._idx]) {
          arr[target._idx].name = newName.trim();
          await ref.set(arr);
        }
        window.LuminaToast?.("Renamed cleanly!");
        renderManageList();
      });
    });
    tutesEl.querySelectorAll("[data-tute-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const target = tutes[Number(btn.dataset.tuteDel)];
        if (!target) return;
        if (!confirm(`Remove "${target.name}" (${target._tag}) from this lesson?`)) return;
        const ref = window.LuminaFirebase.db.ref(target._dbPath);
        const snap = await ref.once("value");
        const arr = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
        arr.splice(target._idx, 1);
        await ref.set(arr);
        window.LuminaToast?.("Removed cleanly!");
        renderManageList();
      });
    });
    document.getElementById("mgr-clear-all-tutes-btn")?.addEventListener("click", async () => {
      if (!confirm(`Remove ALL ${tutes.length} tute(s) from this lesson?`)) return;
      const uniquePaths = [...new Set(tutes.map((t) => t._dbPath))];
      for (const p of uniquePaths) {
        await window.LuminaFirebase.db.ref(p).set([]);
      }
      let recChanged = false;
      items.forEach((it) => { if (it && it.pdfUrl) { it.pdfUrl = ""; recChanged = true; } });
      if (recChanged) await window.LuminaFirebase.db.ref(`resources/${key}`).set(items);
      window.LuminaToast?.("All tutes removed from this lesson!");
      renderManageList();
    });
  }

  function bindActions() {
    document.getElementById("exit-admin-btn")?.addEventListener("click", lockAndExit);
    document.getElementById("run-ingest-btn")?.addEventListener("click", runSmartPaperIngest);
    document.getElementById("save-discussion-btn")?.addEventListener("click", savePaperDiscussionLinks);
    document.getElementById("save-recording-btn")?.addEventListener("click", publishClassicRecording);
    document.getElementById("add-whole-tute-btn")?.addEventListener("click", () => {
      document.getElementById("whole-tute-panel")?.classList.toggle("hidden");
      document.getElementById("whole-tute-link-input")?.focus();
    });
    document.getElementById("apply-whole-tute-btn")?.addEventListener("click", addWholeTuteAttachment);
    document.getElementById("upload-phy-book-btn")?.addEventListener("click", uploadPhyBookPdf);
    document.getElementById("run-auto-2026-pack-btn")?.addEventListener("click", runAuto2026LessonPack);
    if (!window._lumina2026PackDelegated) {
      window._lumina2026PackDelegated = true;
      document.addEventListener("click", (e) => {
        if (e.target.closest("#run-auto-2026-pack-btn")) {
          e.preventDefault();
          runAuto2026LessonPack();
        }
        if (e.target.closest("#run-smart-quote-btn")) {
          e.preventDefault();
          runSmartQuoteRouter();
        }
      });
    }
    document.getElementById("apply-ui-theme-btn")?.addEventListener("click", () => {
      const id = selectedUiDesignId || window.LuminaApp.getUiDesign();
      window.LuminaApp.saveUiDesign(id);
      const meta = (window.LuminaSyllabus.uiThemes || []).find((t) => t.id === id);
      window.LuminaToast?.(`Applied "${meta?.name || id}" design for ALL Lumina users!`);
    });
    document.getElementById("admin-syl-subject")?.addEventListener("change", renderLessonEditor);
    document.getElementById("admin-add-lesson-btn")?.addEventListener("click", addNewLesson);
    document.getElementById("refresh-users-btn")?.addEventListener("click", renderLoggedInUsers);
    document.getElementById("send-push-broadcast-btn")?.addEventListener("click", sendCustomBroadcast);
    document.getElementById("save-admin-creds-btn")?.addEventListener("click", saveAdminCredentials);
    document.getElementById("save-integrations-btn")?.addEventListener("click", saveIntegrations);
    document.getElementById("test-sheets-btn")?.addEventListener("click", testGoogleSheetsSync);
    document.getElementById("save-links-btn")?.addEventListener("click", saveLinks);
    document.getElementById("save-info-box-btn")?.addEventListener("click", saveInfoBox);
  }

  async function saveAdminCredentials() {
    if (!isSessionValid()) {
      window.LuminaToast?.("Please unlock the Admin Panel first.");
      return;
    }
    const newUser = document.getElementById("cfg-admin-user").value.trim() || adminCreds.username || "januzz";
    const newPass = document.getElementById("cfg-admin-pass").value.trim();
    if (!newPass) {
      window.LuminaToast?.("Enter a new Fallback PIN.");
      return;
    }
    adminCreds = {
      username: newUser,
      password: newPass,
      recoveryEmail: getCurrentAdminEmail() || "rajithathejan21@gmail.com"
    };
    try { localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds)); } catch {}
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref("config/adminAuth").set(adminCreds).catch(() => {});
    }
    document.getElementById("cfg-admin-pass").value = "";
    window.LuminaToast?.("Fallback PIN updated!");
  }

  async function runSmartPaperIngest() {
    const logEl = document.getElementById("ingest-status-log");
    const link = document.getElementById("ingest-link").value.trim();
    if (!link) {
      window.LuminaToast?.("Please paste a valid Telegram Paper link.");
      return;
    }

    const year = document.getElementById("ingest-year").value;
    const teacherId = document.getElementById("ingest-teacher").value;
    const paperType = document.getElementById("ingest-papertype").value;
    const extraYt = document.getElementById("ingest-extra-yt")?.value.trim() || "";
    const sendPush = document.getElementById("ingest-send-push").checked;
    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    logEl.classList.remove("hidden");
    const t0 = performance.now();
    logEl.textContent = "⚡ Turbo Parallel Engine running (Telegram + C++ + R2)... 0.0s";
    const timer = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      logEl.textContent = `⚡ Turbo Parallel Engine running (Telegram + C++ + R2)... ${sec}s`;
    }, 100);

    const payload = {
      message_link: link,
      year,
      category: "papers",
      teacher_id: teacherId,
      lesson_id: null,
      paper_type: paperType,
      extra_youtube_url: extraYt || null,
      filter_sinhala_tutes: true,
      send_push_notification: sendPush,
      async_mode: true
    };

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const initData = await res.json();
      if (!res.ok) { clearInterval(timer); throw new Error(initData.detail || "Ingestion failed"); }
      let data = initData;
      if (initData.job_id) {
        data = await pollIngestJob(backendUrl, initData.job_id, (prog) => {
          const sec = ((performance.now() - t0) / 1000).toFixed(1);
          logEl.textContent = `⚡ ${prog} (${sec}s)`;
        });
      }
      clearInterval(timer);
      const totalSec = ((performance.now() - t0) / 1000).toFixed(2);
      const srvSec = data.elapsed_sec ? ` (Engine: ${data.elapsed_sec}s)` : "";
      logEl.textContent = `⚡ Success in ${totalSec}s${srvSec}!\nTitle: ${data.title}\nUploaded Clean Files: ${(data.uploaded_files || []).length}\nPush Sent: ${data.push_sent ? "Yes" : "No"}`;
      document.getElementById("ingest-link").value = "";
      if (document.getElementById("ingest-extra-yt")) document.getElementById("ingest-extra-yt").value = "";
      refreshDiscussionPapersDropdown();
      window.LuminaToast?.(`Published in ${totalSec}s!`);
    } catch (err) {
      clearInterval(timer);
      logEl.textContent = `Error: ${err.message}`;
    }
  }

  async function publishClassicRecording() {
    const year = document.getElementById("rec-year").value;
    const category = document.getElementById("rec-category").value;
    const teacherId = document.getElementById("rec-teacher").value;
    const lessonId = document.getElementById("rec-lesson").value;
    const title = document.getElementById("rec-title").value.trim();
    const videoUrl = document.getElementById("rec-video-url").value.trim();
    let pdfUrl = document.getElementById("rec-pdf-url").value.trim();
    const pdfFile = document.getElementById("rec-pdf-file")?.files?.[0];
    const crossTheory = document.getElementById("rec-cross-theory").checked;
    const sendPush = document.getElementById("rec-send-push").checked;

    if (!title || (!videoUrl && !pdfUrl && !pdfFile)) {
      window.LuminaToast?.("Enter a title and at least a YouTube URL or PDF Tute.");
      return;
    }

    const btn = document.getElementById("save-recording-btn");
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Publishing...`;

    try {
      if (pdfFile && window.LuminaChat?.uploadFileToR2) {
        pdfUrl = await window.LuminaChat.uploadFileToR2(pdfFile, "tutes");
      }

      const entry = {
        id: "rec_" + Date.now(),
        title,
        date: new Date().toISOString().slice(0, 10),
        videoUrl: videoUrl || "",
        pdfUrl: pdfUrl || "",
        createdAt: Date.now()
      };

      const keysToPublish = [`${year}_${category}_${teacherId}_${lessonId}`];
      if (crossTheory && category === "revision") {
        keysToPublish.push(`${year}_theory_${teacherId}_${lessonId}`);
      }

      for (const key of keysToPublish) {
        if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
          const ref = window.LuminaFirebase.db.ref(`resources/${key}`);
          const snap = await ref.once("value");
          const arr = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
          arr.push(entry);
          await ref.set(arr);
        }
      }

      if (sendPush) {
        const cfg = window.LuminaApp.getIntegrations();
        const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
        const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === teacherId);
        fetch(`${backendUrl}/api/v1/notify/broadcast`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `${year} ${category.replace(/_/g, " ").toUpperCase()} — ${teacher?.name || "Lumina"}`,
            body: `New Recording: ${title}`,
            topic: "all_users"
          })
        }).catch(() => {});
      }

      document.getElementById("rec-title").value = "";
      document.getElementById("rec-video-url").value = "";
      document.getElementById("rec-pdf-url").value = "";
      if (document.getElementById("rec-pdf-file")) document.getElementById("rec-pdf-file").value = "";
      document.getElementById("rec-cross-theory").checked = false;

      window.LuminaToast?.(
        crossTheory && category === "revision"
          ? `Published to both ${year} Revision and ${year} Theory!`
          : "Recording / Tute published cleanly!"
      );
    } catch (err) {
      window.LuminaToast?.(`Failed to publish: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-plus"></i> Publish Recording / Tute`;
    }
  }

  async function addWholeTuteAttachment() {
    const year = document.getElementById("rec-year").value;
    const category = document.getElementById("rec-category").value;
    const teacherId = document.getElementById("rec-teacher").value;
    const lessonId = document.getElementById("rec-lesson").value;
    const crossTheory = document.getElementById("rec-cross-theory")?.checked || false;
    const link = (document.getElementById("whole-tute-link-input")?.value || "").trim();
    const logEl = document.getElementById("whole-tute-log");
    const btn = document.getElementById("apply-whole-tute-btn");

    if (!link) {
      window.LuminaToast?.("Paste a Telegram group/message link or PDF URL first.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Fetching Tutes...`;
    logEl.classList.remove("hidden");
    const t0 = performance.now();
    logEl.textContent = "⚡ Scanning Telegram group & uploading all tutes in parallel... 0.0s";
    const timer = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      logEl.textContent = `⚡ Scanning Telegram group & uploading all tutes in parallel... ${sec}s`;
    }, 100);

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/whole-tutes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tute_link: link,
          year,
          category,
          teacher_id: teacherId,
          lesson_id: lessonId,
          cross_theory: crossTheory,
          async_mode: true
        })
      });
      const initData = await res.json();
      if (!res.ok) { clearInterval(timer); throw new Error(initData.detail || "Failed to fetch tutes"); }
      let data = initData;
      if (initData.job_id) {
        data = await pollIngestJob(backendUrl, initData.job_id, (prog) => {
          const sec = ((performance.now() - t0) / 1000).toFixed(1);
          logEl.textContent = `⚡ ${prog} (${sec}s)`;
        });
      }
      clearInterval(timer);

      const tutes = data.tutes || [];
      // Mirror to Firebase RTDB client-side as guaranteed sync backup
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db && tutes.length) {
        const keys = [`${year}_${category}_${teacherId}_${lessonId}`];
        if (crossTheory && category === "revision") {
          keys.push(`${year}_theory_${teacherId}_${lessonId}`);
        }
        for (const key of keys) {
          const ref = window.LuminaFirebase.db.ref(`lessonTutes/${key}`);
          const snap = await ref.once("value");
          const existing = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
          const seen = new Set(existing.map((x) => x && x.url));
          tutes.forEach((t) => {
            if (t && t.url && !seen.has(t.url)) {
              existing.push(t);
              seen.add(t.url);
            }
          });
          await ref.set(existing);
        }
      }

      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      logEl.textContent = `⚡ Done in ${sec}s! Linked ${tutes.length} tute(s) to ALL recordings in this lesson:
` +
        tutes.map((t, i) => `  ${i + 1}. ${t.name}`).join("\n");
      document.getElementById("whole-tute-link-input").value = "";
      window.LuminaToast?.(`Linked ${tutes.length} whole-lesson tute(s) cleanly!`);
    } catch (err) {
      clearInterval(timer);
      logEl.textContent = `Error: ${err.message}`;
      window.LuminaToast?.(`Whole tute upload failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-cloud-arrow-down"></i> Fetch & Attach Whole Tutes to Lesson`;
    }
  }



  async function pollIngestJob(backendUrl, jobId, onProgress) {
    let networkRetries = 0;
    const MAX_RETRIES = 25;
    while (true) {
      const waitMs = networkRetries === 0 ? 1800 : Math.min(4000, 1500 + networkRetries * 400);
      await new Promise((r) => setTimeout(r, waitMs));
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 15000);
        const res = await fetch(`${backendUrl}/api/v1/ingest/job/${encodeURIComponent(jobId)}`, {
          cache: "no-store",
          signal: ctrl.signal
        }).finally(() => clearTimeout(tid));

        if (!res.ok) {
          if (res.status === 404) {
            throw new Error("Server restarted while running. Please retry (already uploaded items will not duplicate).");
          }
          if ([502, 503, 504, 520, 522, 524, 429].includes(res.status)) {
            networkRetries += 1;
            if (onProgress) onProgress(`Backend busy (${res.status}) — reconnecting (${networkRetries}/${MAX_RETRIES})...`);
            if (networkRetries >= MAX_RETRIES) {
              throw new Error(`Backend temporarily unavailable (${res.status}). Please retry in a moment.`);
            }
            continue;
          }
          throw new Error(`Status check failed (${res.status})`);
        }
        const j = await res.json();
        networkRetries = 0;
        if (j.progress && onProgress) onProgress(j.progress);
        if (j.status === "done") return j.result || {};
        if (j.status === "error") throw new Error(j.error || "Import failed on server");
      } catch (err) {
        const msg = String(err?.message || "").toLowerCase();
        const isTransient = err?.name === "AbortError"
          || msg.includes("failed to fetch")
          || msg.includes("network")
          || msg.includes("load failed")
          || msg.includes("aborted");
        if (!isTransient) throw err;
        networkRetries += 1;
        if (onProgress) onProgress(`Reconnecting to Render (${networkRetries}/${MAX_RETRIES})...`);
        if (networkRetries >= MAX_RETRIES) {
          throw new Error("Lost connection to backend after multiple retries. Please check Render status and retry.");
        }
      }
    }
  }

  let isSmartQuoteRunning = false;
  async function runSmartQuoteRouter() {
    if (isSmartQuoteRunning) return;
    const year = document.getElementById("rec-year")?.value || "2026";
    const category = document.getElementById("rec-category")?.value || "revision";
    const teacherId = document.getElementById("rec-teacher")?.value || "";
    const fallbackLessonId = ""; // Purple Box auto-detects exact syllabus lesson from each title (never forces selected unit!)
    const crossTheory = document.getElementById("rec-cross-theory")?.checked || false;
    const link = (document.getElementById("smart-quote-link-input")?.value || "").trim();
    const logEl = document.getElementById("smart-quote-log");
    const btn = document.getElementById("run-smart-quote-btn");
    const statusBox = document.getElementById("smart-quote-upload-status");
    const statusText = document.getElementById("smart-quote-upload-status-text");

    if (!link) {
      window.LuminaToast?.("Paste the Telegram message link first.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    isSmartQuoteRunning = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Uploading please wait...`;
    }
    if (statusBox) { statusBox.classList.remove("hidden"); statusBox.style.display = "flex"; }
    if (logEl) logEl.classList.remove("hidden");
    const t0 = performance.now();
    let liveMsg = "Connecting to Telegram & parsing quoted lessons...";
    const tick = () => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      if (statusText) statusText.textContent = `Uploading please wait... (${sec}s)`;
      if (logEl) logEl.textContent = `${liveMsg} (${sec}s)`;
    };
    tick();
    const timer = setInterval(tick, 250);

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/smart-quote-blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_link: link,
          year,
          category,
          teacher_id: teacherId,
          fallback_lesson_id: fallbackLessonId,
          cross_theory: crossTheory,
          syllabus_lessons: (() => {
            const t = (window.LuminaSyllabus.teachers || []).find((x) => x.id === teacherId);
            const subj = t?.subjectId || "";
            return (window.LuminaApp.getSyllabusForSubject?.(subj) || []).map((l) => ({ id: l.id, title: l.title }));
          })()
        })
      });
      const initData = await res.json();
      if (!res.ok) throw new Error(initData.detail || "Smart Quote-Block routing failed");

      const data = initData.job_id
        ? await pollIngestJob(backendUrl, initData.job_id, (m) => { liveMsg = m; })
        : initData;

      clearInterval(timer);
      const routed = data.routed || [];

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db && routed.length) {
        // TURBO: Group by key, read all unique keys IN PARALLEL, and write in ONE atomic Firebase update!
        const recByKey = {};
        const tuteByKey = {};
        for (const entry of routed) {
          const lId = entry.lessonId;
          if (!lId) continue;
          const rec = entry.recording || {};
          const tutes = entry.tutes || [];
          const keys = [`${year}_${category}_${teacherId}_${lId}`];
          if (crossTheory && category === "revision") keys.push(`${year}_theory_${teacherId}_${lId}`);
          for (const key of keys) {
            if (rec.videoUrl || rec.pdfUrl) {
              (recByKey[key] = recByKey[key] || []).push(rec);
            }
            if (tutes.length) {
              (tuteByKey[key] = tuteByKey[key] || []).push(...tutes);
            }
          }
        }
        const db = window.LuminaFirebase.db;
        const updates = {};
        await Promise.all([
          ...Object.entries(recByKey).map(async ([key, newRecs]) => {
            const snap = await db.ref(`resources/${key}`).once("value");
            const existing = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
            let changed = false;
            for (const rec of newRecs) {
              const ytKey = (u) => {
                const m = String(u || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|live\/|shorts\/|embed\/))([A-Za-z0-9_-]{11})/);
                return m ? m[1] : String(u || "").trim().replace(/\/+$/, "");
              };
              const matchIdx = existing.findIndex((x) => x && rec.videoUrl && ytKey(x.videoUrl) === ytKey(rec.videoUrl));
              if (matchIdx === -1) {
                existing.push(rec);
                changed = true;
              } else if (rec.pdfUrl && !existing[matchIdx].pdfUrl) {
                existing[matchIdx].pdfUrl = rec.pdfUrl;
                changed = true;
              }
            }
            if (changed) updates[`resources/${key}`] = existing;
          }),
          ...Object.entries(tuteByKey).map(async ([key, newTutes]) => {
            const snap = await db.ref(`lessonTutes/${key}`).once("value");
            const existingT = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
            const seenU = new Set(existingT.map((x) => x && x.url));
            let changed = false;
            for (const t of newTutes) {
              if (t && t.url && !seenU.has(t.url)) {
                existingT.push(t);
                seenU.add(t.url);
                changed = true;
              }
            }
            if (changed) updates[`lessonTutes/${key}`] = existingT;
          })
        ]);
        if (Object.keys(updates).length) {
          await db.ref().update(updates);
        }
      }

      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      const summary = routed.map((r, i) => `  ${i + 1}. [${r.lessonId}] ${r.recording?.title || ""} ${r.tutes?.length ? `(+${r.tutes.length} PDF)` : "(0 PDF)"}`).join("\n");
      const pdfErrs = Array.isArray(data.pdf_errors) ? data.pdf_errors : [];
      const errBlock = pdfErrs.length ? `\n\nPDF warnings (${pdfErrs.length}):\n` + pdfErrs.map((e) => `  • ${e}`).join("\n") : "";
      const tutesStat = typeof data.tutes_uploaded_count === "number" ? ` | ${data.tutes_uploaded_count} PDF(s) uploaded to R2` : "";
      logEl.textContent = `Done in ${sec}s! Verified ${routed.length} recording(s) from ${data.blocks_count || 0} quote block(s)${tutesStat}:\n${summary}${errBlock}`;
      document.getElementById("smart-quote-link-input").value = "";
      window.LuminaToast?.(`Smart-routed ${data.blocks_count || 0} lesson block(s)${tutesStat}!`);
    } catch (err) {
      clearInterval(timer);
      if (logEl) logEl.textContent = `Error: ${err.message}`;
      window.LuminaToast?.(`Smart route failed: ${err.message}`);
    } finally {
      isSmartQuoteRunning = false;
      if (statusBox) { statusBox.classList.add("hidden"); statusBox.style.display = "none"; }
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Smart Auto-Route Recordings & Tutes`;
      }
    }
  }

  let isImporting2026Pack = false;
  async function runAuto2026LessonPack() {
    if (isImporting2026Pack) return;
    const year = document.getElementById("rec-year")?.value || "2026";
    const category = document.getElementById("rec-category")?.value || "revision";
    const teacherId = document.getElementById("rec-teacher")?.value || "";
    const lessonId = document.getElementById("rec-lesson")?.value || "";
    const crossTheory = document.getElementById("rec-cross-theory")?.checked || false;
    const link = (document.getElementById("auto-2026-link-input")?.value || "").trim();
    const logEl = document.getElementById("auto-2026-pack-log");
    const btn = document.getElementById("run-auto-2026-pack-btn");
    const statusBox = document.getElementById("auto-2026-upload-status");
    const statusText = document.getElementById("auto-2026-upload-status-text");

    if (!link) {
      window.LuminaToast?.("Paste the Telegram lesson pack message link first.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    isImporting2026Pack = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Uploading please wait...`;
    }
    if (statusBox) { statusBox.classList.remove("hidden"); statusBox.style.display = "flex"; }
    if (logEl) logEl.classList.remove("hidden");
    const t0 = performance.now();
    let liveMsg = "Extracting YouTube recordings (top→bottom) & uploading Tute PDFs...";
    const updateProgress = () => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      if (statusText) statusText.textContent = `Uploading please wait... (${sec}s)`;
      if (logEl) logEl.textContent = `${liveMsg} (${sec}s)`;
    };
    updateProgress();
    const timer = setInterval(updateProgress, 250);

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/lesson-pack-2026`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_link: link,
          year,
          category,
          teacher_id: teacherId,
          lesson_id: lessonId,
          cross_theory: crossTheory
        })
      });
      const initData = await res.json();
      if (!res.ok) throw new Error(initData.detail || "Lesson Pack import failed");

      const data = initData.job_id
        ? await pollIngestJob(backendUrl, initData.job_id, (m) => { liveMsg = m; })
        : initData;

      clearInterval(timer);
      const recs = data.recordings || [];
      const tutes = data.tutes || [];

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        const keys = [`${year}_${category}_${teacherId}_${lessonId}`];
        if (crossTheory && category === "revision") keys.push(`${year}_theory_${teacherId}_${lessonId}`);
        for (const key of keys) {
          if (recs.length) {
            const rRef = window.LuminaFirebase.db.ref(`resources/${key}`);
            const rSnap = await rRef.once("value");
            const existing = Array.isArray(rSnap.val()) ? rSnap.val() : Object.values(rSnap.val() || {});
            const ytIdOf = (u) => {
              const m = String(u || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|live\/|shorts\/|embed\/))([A-Za-z0-9_-]{11})/);
              return m ? m[1] : String(u || "").trim().replace(/\/+$/, "");
            };
            const seenV = new Set(existing.map((x) => x && ytIdOf(x.videoUrl)));
            recs.forEach((r) => {
              const keyV = r && ytIdOf(r.videoUrl);
              if (r && r.videoUrl && !seenV.has(keyV)) {
                existing.push(r);
                seenV.add(keyV);
              }
            });
            await rRef.set(existing);
          }
          if (tutes.length) {
            const tRef = window.LuminaFirebase.db.ref(`lessonTutes/${key}`);
            const tSnap = await tRef.once("value");
            const existingT = Array.isArray(tSnap.val()) ? tSnap.val() : Object.values(tSnap.val() || {});
            const seenU = new Set(existingT.map((x) => x && x.url));
            tutes.forEach((t) => {
              if (t && t.url && !seenU.has(t.url)) {
                existingT.push(t);
                seenU.add(t.url);
              }
            });
            await tRef.set(existingT);
          }
        }
      }

      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      logEl.textContent =
        `Done in ${sec}s! Verified ${recs.length} recording(s) & ${tutes.length} tute PDF(s):\n` +
        recs.map((r, i) => `  ${i + 1}. ${r.title}`).join("\n") +
        (tutes.length ? `\n\nAttached Whole Tutes (${tutes.length}):\n` + tutes.map((t) => `  • ${t.name}`).join("\n") : "");
      document.getElementById("auto-2026-link-input").value = "";
      window.LuminaToast?.(`Imported ${recs.length} recordings & ${tutes.length} tutes cleanly!`);
    } catch (err) {
      clearInterval(timer);
      if (logEl) logEl.textContent = `Error: ${err.message}`;
      window.LuminaToast?.(`Auto-Import failed: ${err.message}`);
    } finally {
      isImporting2026Pack = false;
      if (statusBox) { statusBox.classList.add("hidden"); statusBox.style.display = "none"; }
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-bolt"></i> Auto-Import Lesson Recordings & Whole Tutes`;
      }
    }
  }

  async function uploadPhyBookPdf() {
    const year = document.getElementById("rec-year").value;
    const category = document.getElementById("rec-category").value;
    const teacherId = document.getElementById("rec-teacher").value;
    const lessonId = document.getElementById("rec-lesson").value;
    const crossTheory = document.getElementById("rec-cross-theory")?.checked || false;
    const bookType = document.getElementById("phy-book-type")?.value || "shadow";
    const link = (document.getElementById("phy-book-link-input")?.value || "").trim();
    const logEl = document.getElementById("phy-book-log");
    const btn = document.getElementById("upload-phy-book-btn");

    if (!link) {
      window.LuminaToast?.("Paste a Telegram PDF link or direct PDF URL first.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
    const bookLabel = bookType === "shadow" ? "Shadow Book" : "Mcq Review Book";
    const storageLessonId = `${lessonId}__${bookType}`;

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Uploading ${bookLabel}...`;
    logEl.classList.remove("hidden");
    const t0 = performance.now();
    logEl.textContent = `⚡ Fetching ${bookLabel} PDF & uploading to Lumina R2... 0.0s`;
    const timer = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      logEl.textContent = `⚡ Fetching ${bookLabel} PDF & uploading to Lumina R2... ${sec}s`;
    }, 100);

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/whole-tutes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tute_link: link,
          year,
          category,
          teacher_id: teacherId,
          lesson_id: storageLessonId,
          cross_theory: crossTheory,
          async_mode: true
        })
      });
      const initData = await res.json();
      if (!res.ok) { clearInterval(timer); throw new Error(initData.detail || `Failed to upload ${bookLabel}`); }
      let data = initData;
      if (initData.job_id) {
        data = await pollIngestJob(backendUrl, initData.job_id, (prog) => {
          const sec = ((performance.now() - t0) / 1000).toFixed(1);
          logEl.textContent = `⚡ ${prog} (${sec}s)`;
        });
      }
      clearInterval(timer);

      const books = data.tutes || [];
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db && books.length) {
        const keys = [`${year}_${category}_${teacherId}_${storageLessonId}`];
        if (crossTheory && category === "revision") {
          keys.push(`${year}_theory_${teacherId}_${storageLessonId}`);
        }
        for (const key of keys) {
          const ref = window.LuminaFirebase.db.ref(`lessonTutes/${key}`);
          const snap = await ref.once("value");
          const existing = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
          const seen = new Set(existing.map((x) => x && x.url));
          books.forEach((b) => {
            if (b && b.url && !seen.has(b.url)) {
              existing.push(b);
              seen.add(b.url);
            }
          });
          await ref.set(existing);
        }
      }

      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      logEl.textContent = `⚡ Done in ${sec}s! Added ${books.length} ${bookLabel} PDF(s):\n` +
        books.map((b, i) => `  ${i + 1}. ${b.name}`).join("\n");
      document.getElementById("phy-book-link-input").value = "";
      window.LuminaToast?.(`${bookLabel} attached cleanly to lesson!`);
    } catch (err) {
      clearInterval(timer);
      logEl.textContent = `Error: ${err.message}`;
      window.LuminaToast?.(`${bookLabel} upload failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i> Fetch & Attach Book PDF to Lesson`;
    }
  }

  let selectedUiDesignId = "";
  let selectedUiColorId = localStorage.getItem("lumina_ui_color") || "ocean";
  function renderThemePicker() {
    const colorGrid = document.getElementById("admin-color-grid");
    const colors = window.LuminaSyllabus.uiColors || [];
    if (colorGrid && colors.length) {
      colorGrid.innerHTML = colors.map((c) => `
        <button type="button" class="color-pill-card ${c.id === selectedUiColorId ? "active" : ""}" data-color-pick="${c.id}">
          <span class="color-dot-preview" style="background:${c.swatch};"></span>
          <span>${c.name}</span>
        </button>
      `).join("");
      colorGrid.querySelectorAll("[data-color-pick]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedUiColorId = btn.dataset.colorPick;
          window.LuminaApp.saveUiColor?.(selectedUiColorId);
          renderThemePicker();
          window.LuminaToast?.(`Site UI color updated live for all users!`);
        });
      });
    }

    const grid = document.getElementById("admin-theme-grid");
    if (!grid) return;
    selectedUiDesignId = selectedUiDesignId || window.LuminaApp.getUiDesign();
    const themes = window.LuminaSyllabus.uiThemes || [];

    grid.innerHTML = themes.map((t) => `
      <button type="button" class="theme-card ${t.id === selectedUiDesignId ? "active" : ""}" data-theme-pick="${t.id}">
        <div class="theme-swatch" style="background:${t.swatch};"></div>
        <div class="theme-card-title">
          <span>${t.name}</span>
          ${t.id === selectedUiDesignId ? `<i class="fa-solid fa-circle-check" style="color:var(--accent);"></i>` : ""}
        </div>
        <div class="theme-card-desc">${t.desc}</div>
      </button>
    `).join("");

    grid.querySelectorAll("[data-theme-pick]").forEach((card) => {
      card.addEventListener("click", () => {
        selectedUiDesignId = card.dataset.themePick;
        window.LuminaApp.saveUiDesign?.(selectedUiDesignId);
        renderThemePicker();
        window.LuminaToast?.(`UI design applied live for all users!`);
      });
    });
  }

  let _usersAnalyticsBound = false;
  function paintLoggedInUsers(users) {
    const listEl = document.getElementById("admin-users-list");
    const countEl = document.getElementById("admin-users-count");
    if (!listEl) return;

    users.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    if (countEl) countEl.textContent = String(users.length);

    if (!users.length) {
      listEl.innerHTML = `<div class="muted" style="padding:12px;">No registered users found yet.</div>`;
      return;
    }

    listEl.innerHTML = users.map((u) => {
      const seenStr = u.lastSeen ? new Date(u.lastSeen).toLocaleString() : "Unknown";
      const yearBadge = u.batchYear ? `<span class="paper-tag" style="margin-left:6px;font-size:0.7rem;">${u.batchYear} A/L</span>` : "";
      const phonePart = u.phone
        ? ` • 📞 ${u.phone}${u.hidePhone ? ' <span style="opacity:0.75;">(Hidden in chat)</span>' : ""}`
        : "";
      return `
        <div class="admin-lesson-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <img src="${u.dp || "./assets/lumina-logo.png"}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;" />
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${u.name || "Student"} <span class="muted">(@${u.username || "user"})</span>${yearBadge}
              </div>
              <div class="muted" style="font-size:0.75rem;word-break:break-word;">
                ${u.email || "Guest"}${phonePart} • Last seen: ${seenStr}
              </div>
            </div>
          </div>
          <span class="paper-tag">${u.online ? "Online" : "Active"}</span>
        </div>
      `;
    }).join("");
  }

  async function renderLoggedInUsers() {
    if (!isSessionValid()) return;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      if (!_usersAnalyticsBound) {
        _usersAnalyticsBound = true;
        window.LuminaFirebase.db.ref("users").on("value", (snap) => {
          const val = snap.val() || {};
          const users = Object.entries(val).map(([uid, u]) => ({ ...u, uid }));
          paintLoggedInUsers(users);
        });
        return;
      }
      try {
        const snap = await window.LuminaFirebase.db.ref("users").once("value");
        const val = snap.val() || {};
        paintLoggedInUsers(Object.entries(val).map(([uid, u]) => ({ ...u, uid })));
      } catch {}
    } else {
      paintLoggedInUsers(Object.values(window.LuminaChat?.getUsersDirectory?.() || {}));
    }
  }

  function renderVisibilityMatrix() {
    const box = document.getElementById("admin-visibility-matrix");
    if (!box) return;
    const vis = window.LuminaApp.getVisibilityConfig();

    box.innerHTML = window.LuminaSyllabus.years.map((y) => {
      const yCfg = vis[y] || { visible: true, theory: true, revision: true, rapid_revision: true, papers: true, fullPaper: true, halfPaper: true };
      const hasRapid = y === "2026" || y === "2027";
      return `
        <div class="vis-card">
          <strong>Batch ${y}</strong>
          <label class="vis-row"><span>Show ${y} Home Button</span><input type="checkbox" data-vis="${y}.visible" ${yCfg.visible !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Theory</span><input type="checkbox" data-vis="${y}.theory" ${yCfg.theory !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Revision</span><input type="checkbox" data-vis="${y}.revision" ${yCfg.revision !== false ? "checked" : ""} /></label>
          ${hasRapid ? `<label class="vis-row"><span>${y} Rapid Revision</span><input type="checkbox" data-vis="${y}.rapid_revision" ${yCfg.rapid_revision !== false ? "checked" : ""} /></label>` : ""}
          <label class="vis-row"><span>${y} Papers</span><input type="checkbox" data-vis="${y}.papers" ${yCfg.papers !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>Full Papers</span><input type="checkbox" data-vis="${y}.fullPaper" ${yCfg.fullPaper !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>Half Papers</span><input type="checkbox" data-vis="${y}.halfPaper" ${yCfg.halfPaper !== false ? "checked" : ""} /></label>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-vis]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const [year, key] = cb.dataset.vis.split(".");
        const updated = window.LuminaApp.getVisibilityConfig();
        updated[year] = updated[year] || { visible: true, theory: true, revision: true, rapid_revision: true, papers: true, fullPaper: true, halfPaper: true };
        updated[year][key] = cb.checked;
        window.LuminaApp.saveVisibilityConfig(updated);
        window.LuminaToast?.(`Updated ${year} ${key.replace(/_/g, " ")} visibility`);
      });
    });
  }

  function renderLessonEditor() {
    const subjectId = document.getElementById("admin-syl-subject")?.value || "physics";
    const listEl = document.getElementById("admin-lesson-list");
    if (!listEl) return;
    const lessons = window.LuminaApp.getSyllabusForSubject(subjectId, true);

    listEl.innerHTML = lessons.map((l, idx) => `
      <div class="admin-lesson-item">
        <span><strong>#${idx + 1}</strong> ${l.title} ${l.hidden ? '<span class="muted">(Hidden)</span>' : ""}</span>
        <div style="display:flex;gap:6px;">
          <button class="icon-btn" data-move-up="${idx}" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>
          <button class="icon-btn" data-move-down="${idx}" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>
          <button class="icon-btn" data-rename="${idx}" title="Rename"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn" data-toggle-hide="${idx}" title="Hide/Show"><i class="fa-solid ${l.hidden ? "fa-eye-slash" : "fa-eye"}"></i></button>
        </div>
      </div>
    `).join("");

    const persist = (arr) => {
      arr.forEach((item, i) => { item.order = i + 1; });
      window.LuminaApp.saveSyllabusForSubject(subjectId, arr);
      renderLessonEditor();
      populateDropdowns();
    };

    listEl.querySelectorAll("[data-move-up]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.moveUp);
      if (i > 0) { [lessons[i - 1], lessons[i]] = [lessons[i], lessons[i - 1]]; persist(lessons); }
    }));
    listEl.querySelectorAll("[data-move-down]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.moveDown);
      if (i < lessons.length - 1) { [lessons[i + 1], lessons[i]] = [lessons[i], lessons[i + 1]]; persist(lessons); }
    }));
    listEl.querySelectorAll("[data-rename]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.rename);
      const next = prompt("Rename lesson:", lessons[i].title);
      if (next) { lessons[i].title = next.trim(); persist(lessons); }
    }));
    listEl.querySelectorAll("[data-toggle-hide]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.toggleHide);
      lessons[i].hidden = !lessons[i].hidden;
      persist(lessons);
    }));
  }

  function addNewLesson() {
    const subjectId = document.getElementById("admin-syl-subject").value;
    const title = document.getElementById("admin-new-lesson-title").value.trim();
    const posInput = parseInt(document.getElementById("admin-new-lesson-pos").value, 10);
    if (!title) return;

    const lessons = window.LuminaApp.getSyllabusForSubject(subjectId, true);
    const newLesson = { id: `${subjectId}_${Date.now()}`, order: lessons.length + 1, title, hidden: false };
    if (!isNaN(posInput) && posInput >= 1 && posInput <= lessons.length + 1) {
      lessons.splice(posInput - 1, 0, newLesson);
    } else {
      lessons.push(newLesson);
    }
    lessons.forEach((item, i) => { item.order = i + 1; });
    window.LuminaApp.saveSyllabusForSubject(subjectId, lessons);
    document.getElementById("admin-new-lesson-title").value = "";
    renderLessonEditor();
    populateDropdowns();
    window.LuminaToast?.("Lesson inserted into syllabus!");
  }

  async function sendCustomBroadcast() {
    const title = document.getElementById("push-title").value.trim();
    const body = document.getElementById("push-body").value.trim();
    const topic = document.getElementById("push-topic").value;
    const image = document.getElementById("push-image").value.trim();
    if (!title || !body) {
      window.LuminaToast?.("Enter both title and message body.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
    try {
      await fetch(`${backendUrl}/api/v1/notify/broadcast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, topic, image })
      });
      window.LuminaToast?.("Push notification broadcast sent to all subscribers!");
    } catch (err) {
      window.LuminaToast?.(`Broadcast failed: ${err.message}`);
    }
  }

  function loadIntegrationsIntoForm() {
    const cfg = window.LuminaApp.getIntegrations();
    document.getElementById("cfg-sheets-url").value = cfg.sheetsUrl || "";
    document.getElementById("cfg-sheets-id").value = cfg.sheetsId || "";
    document.getElementById("cfg-backend-url").value = cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com";

    const links = window.LuminaApp.getSocialAndDownloadLinks();
    document.getElementById("link-tiktok").value = links.tiktok || "";
    document.getElementById("link-whatsapp").value = links.whatsapp || "";
    document.getElementById("link-telegram").value = links.telegram || "";
    document.getElementById("link-instagram").value = links.instagram || "";
    document.getElementById("link-facebook").value = links.facebook || "";
    document.getElementById("link-android").value = links.android || "";
    document.getElementById("link-ios").value = links.ios || "";
    document.getElementById("link-windows").value = links.windows || "";

    const info = window.LuminaApp.getInfoBoxConfig();
    document.getElementById("edit-info-title").value = info.title || "";
    document.getElementById("edit-info-en").value = info.en || "";
    document.getElementById("edit-info-si").value = info.si || "";
    document.getElementById("edit-info-ta").value = info.ta || "";
    document.getElementById("edit-info-enabled").checked = info.enabled !== false;
  }

  function saveIntegrations() {
    const cfg = {
      sheetsUrl: document.getElementById("cfg-sheets-url").value.trim(),
      sheetsId: document.getElementById("cfg-sheets-id").value.trim(),
      backendUrl: document.getElementById("cfg-backend-url").value.trim() || "https://lumina-edu-lk-core.onrender.com"
    };
    window.LuminaApp.saveIntegrations(cfg);
    window.LuminaToast?.("Google Sheets API & Backend config saved!");
  }

  async function testGoogleSheetsSync() {
    const cfg = window.LuminaApp.getIntegrations();
    if (!cfg.sheetsUrl) {
      window.LuminaToast?.("Enter your Google Apps Script Web App URL first.");
      return;
    }
    try {
      const res = await fetch(`${cfg.sheetsUrl}?action=ping`);
      const data = await res.json();
      window.LuminaToast?.(`Google Sheets Connected: ${data.status || "OK"}`);
    } catch {
      window.LuminaToast?.("Could not reach Sheets URL. Check deployment permissions (Anyone).");
    }
  }

  function saveLinks() {
    const links = {
      tiktok: document.getElementById("link-tiktok").value.trim(),
      whatsapp: document.getElementById("link-whatsapp").value.trim(),
      telegram: document.getElementById("link-telegram").value.trim(),
      instagram: document.getElementById("link-instagram").value.trim(),
      facebook: document.getElementById("link-facebook").value.trim(),
      android: document.getElementById("link-android").value.trim(),
      ios: document.getElementById("link-ios").value.trim(),
      windows: document.getElementById("link-windows").value.trim()
    };
    window.LuminaApp.saveSocialAndDownloadLinks(links);
    window.LuminaToast?.("Download & Contact Us links updated!");
  }

  function saveInfoBox() {
    const info = {
      title: document.getElementById("edit-info-title").value.trim(),
      en: document.getElementById("edit-info-en").value.trim(),
      si: document.getElementById("edit-info-si").value.trim(),
      ta: document.getElementById("edit-info-ta").value.trim(),
      enabled: document.getElementById("edit-info-enabled").checked,
      version: Date.now()
    };
    window.LuminaApp.saveInfoBoxConfig(info);
    window.LuminaToast?.("Trilingual Info Box published!");
  }


  // ============================================================
  // AI SITE EDITOR & 1-CLICK ROLLBACK (v5.8)
  // ============================================================
  let pendingAiPatch = null;

  function getAiBackendBase() {
    const cfg = window.LuminaApp?.getIntegrations?.() || {};
    return (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
  }

  function getSelectedAiFilePath() {
    const custom = (document.getElementById("ai-edit-custom-path")?.value || "").trim();
    if (custom) return custom.replace(/^\/+/, "");
    return document.getElementById("ai-edit-file-select")?.value || "index.html";
  }

  async function getAiAuthHeaders() {
    const headers = { "Content-Type": "application/json" };
    try {
      const user = window.firebase?.auth?.().currentUser;
      if (user) {
        const token = await user.getIdToken();
        if (token) headers["Authorization"] = `Bearer ${token}`;
      }
    } catch {}
    return headers;
  }

  function setAiEditorStatus(msg, isError = false) {
    const el = document.getElementById("ai-edit-status");
    if (!el) return;
    el.style.color = isError ? "#fca5a5" : "#93c5fd";
    el.textContent = msg;
  }

  function showAiPatchPreview(patch) {
    pendingAiPatch = patch;
    document.getElementById("ai-edit-preview-file").textContent = patch.file_path || "";
    document.getElementById("ai-edit-preview-summary").textContent = patch.summary || "Surgical patch ready.";
    document.getElementById("ai-edit-preview-old").textContent = patch.find_preview || "";
    document.getElementById("ai-edit-preview-new").textContent = patch.replace_preview || "";
    document.getElementById("ai-edit-preview-box")?.classList.remove("hidden");
  }

  function initAiSiteEditor() {
    const fileSel = document.getElementById("ai-edit-file-select");
    const customInput = document.getElementById("ai-edit-custom-path");
    const proposeBtn = document.getElementById("ai-edit-propose-btn");
    const deployBtn = document.getElementById("ai-edit-deploy-btn");
    const cancelBtn = document.getElementById("ai-edit-cancel-btn");
    const undoBtn = document.getElementById("ai-edit-undo-last-btn");
    const refreshBtn = document.getElementById("ai-edit-refresh-history-btn");
    const toggleManualBtn = document.getElementById("ai-edit-toggle-manual-btn");
    const applyManualBtn = document.getElementById("ai-edit-apply-manual-btn");

    if (!proposeBtn) return;

    fileSel?.addEventListener("change", () => loadAiFileHistory());
    refreshBtn?.addEventListener("click", () => loadAiFileHistory());

    toggleManualBtn?.addEventListener("click", () => {
      document.getElementById("ai-edit-manual-box")?.classList.toggle("hidden");
    });

    cancelBtn?.addEventListener("click", () => {
      pendingAiPatch = null;
      document.getElementById("ai-edit-preview-box")?.classList.add("hidden");
      setAiEditorStatus("Preview cancelled. Live site untouched.");
    });

    proposeBtn.addEventListener("click", async () => {
      const filePath = getSelectedAiFilePath();
      const instruction = (document.getElementById("ai-edit-command")?.value || "").trim();
      if (!instruction) {
        window.LuminaToast?.("කරන්න ඕන වෙනස මුලින්ම ලියන්න!");
        return;
      }
      proposeBtn.disabled = true;
      setAiEditorStatus(`⏳ Reading ${filePath} from GitHub & generating surgical patch...`);
      try {
        const res = await fetch(`${getAiBackendBase()}/api/ai/admin/github/propose`, {
          method: "POST",
          headers: await getAiAuthHeaders(),
          body: JSON.stringify({ file_path: filePath, edit_instruction: instruction }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
        showAiPatchPreview({ ...data, commit_message: instruction.slice(0, 90) });
        setAiEditorStatus("✅ Patch ready! පහළ preview එක බලලා Approve & Deploy ඔබන්න.");
      } catch (err) {
        setAiEditorStatus(`❌ ${err.message}`, true);
        window.LuminaToast?.(`AI Editor Error: ${err.message}`);
      } finally {
        proposeBtn.disabled = false;
      }
    });

    applyManualBtn?.addEventListener("click", async () => {
      const raw = (document.getElementById("ai-edit-manual-json")?.value || "").trim();
      if (!raw) return window.LuminaToast?.("Paste the Gemini Pro JSON patch first.");
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return setAiEditorStatus("❌ Invalid JSON format. Please paste the exact JSON patch.", true);
      }
      const filePath = (parsed.file_path || getSelectedAiFilePath()).replace(/^\/+/, "");
      if (!parsed.find_block || typeof parsed.replace_block !== "string") {
        return setAiEditorStatus("❌ JSON must include find_block and replace_block.", true);
      }
      applyManualBtn.disabled = true;
      setAiEditorStatus(`⏳ Validating pasted patch against live ${filePath}...`);
      try {
        const res = await fetch(`${getAiBackendBase()}/api/ai/admin/github/apply-patch`, {
          method: "POST",
          headers: await getAiAuthHeaders(),
          body: JSON.stringify({
            file_path: filePath,
            find_block: parsed.find_block,
            replace_block: parsed.replace_block,
            summary: parsed.summary || "Gemini Pro pasted patch",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
        showAiPatchPreview({ ...data, commit_message: parsed.commit_message || parsed.summary || "Gemini Pro patch" });
        setAiEditorStatus("✅ Pasted patch matched live file! Approve & Deploy ඔබන්න.");
      } catch (err) {
        setAiEditorStatus(`❌ ${err.message}`, true);
      } finally {
        applyManualBtn.disabled = false;
      }
    });

    deployBtn?.addEventListener("click", async () => {
      if (!pendingAiPatch) return;
      deployBtn.disabled = true;
      setAiEditorStatus(`🚀 Deploying ${pendingAiPatch.file_path} to GitHub...`);
      try {
        const res = await fetch(`${getAiBackendBase()}/api/ai/admin/github/commit`, {
          method: "POST",
          headers: await getAiAuthHeaders(),
          body: JSON.stringify({
            file_path: pendingAiPatch.file_path,
            new_content: pendingAiPatch.new_content,
            sha: pendingAiPatch.sha,
            commit_message: pendingAiPatch.commit_message || pendingAiPatch.summary || "Admin AI update",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
        document.getElementById("ai-edit-preview-box")?.classList.add("hidden");
        pendingAiPatch = null;
        setAiEditorStatus("🎉 Deployed Live! තත්පර 30–60කින් සයිට් එක update වෙනවා. සෙට් නැත්නම් 'Undo Last Change' ඔබන්න.");
        window.LuminaToast?.("Deployed to GitHub! Refresh in ~45s.");
        loadAiFileHistory();
      } catch (err) {
        setAiEditorStatus(`❌ Deploy failed: ${err.message}`, true);
      } finally {
        deployBtn.disabled = false;
      }
    });

    undoBtn?.addEventListener("click", async () => {
      const filePath = getSelectedAiFilePath();
      if (!confirm(`${filePath} එක ඊට කලින් තිබ්බ version එකට ආපහු මාරු (Rollback) කරන්නද?`)) return;
      await performAiRollback(filePath, null, 1);
    });
  }

  async function performAiRollback(filePath, targetSha = null, stepsBack = 1) {
    setAiEditorStatus(`↩️ Rolling back ${filePath}...`);
    try {
      const payload = { file_path: filePath, steps_back: stepsBack };
      if (targetSha) payload.target_commit_sha = targetSha;
      const res = await fetch(`${getAiBackendBase()}/api/ai/admin/github/rollback`, {
        method: "POST",
        headers: await getAiAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      setAiEditorStatus(`✅ Rollback සාර්ථකයි! ${filePath} එක කලින් version (${data.restored_from_sha}) එකට මාරු කළා. තත්පර 30–60කින් live වෙනවා.`);
      window.LuminaToast?.(`Rolled back ${filePath} to ${data.restored_from_sha}!`);
      loadAiFileHistory();
    } catch (err) {
      setAiEditorStatus(`❌ Rollback failed: ${err.message}`, true);
      window.LuminaToast?.(`Rollback Error: ${err.message}`);
    }
  }

  async function loadAiFileHistory() {
    const listEl = document.getElementById("ai-edit-history-list");
    if (!listEl) return;
    const filePath = getSelectedAiFilePath();
    listEl.innerHTML = `<div class="muted" style="padding:10px;">Loading version history for <code>${filePath}</code>...</div>`;
    try {
      const res = await fetch(
        `${getAiBackendBase()}/api/ai/admin/github/history?file_path=${encodeURIComponent(filePath)}&limit=10`,
        { headers: await getAiAuthHeaders() }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      const commits = data.commits || [];
      if (!commits.length) {
        listEl.innerHTML = `<div class="muted" style="padding:10px;">No commit history found for ${filePath}.</div>`;
        return;
      }
      listEl.innerHTML = commits
        .map((c) => {
          const dt = c.date ? new Date(c.date).toLocaleString() : "";
          const badge = c.is_current
            ? `<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(34,197,94,0.2);color:#86efac;">LIVE NOW</span>`
            : `<button type="button" class="btn-glass ai-restore-ver-btn" data-sha="${c.sha}" data-file="${filePath}" style="padding:5px 10px;font-size:12px;"><i class="fa-solid fa-rotate-left"></i> Restore</button>`;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);margin-bottom:8px;">
              <div style="min-width:0;">
                <div style="font-size:13px;font-weight:600;word-break:break-word;">${(c.message || "Update").replace(/</g, "&lt;")}</div>
                <div style="font-size:11px;opacity:0.65;margin-top:2px;"><code>${c.short_sha}</code> · ${dt}</div>
              </div>
              <div style="flex-shrink:0;">${badge}</div>
            </div>
          `;
        })
        .join("");

      listEl.querySelectorAll(".ai-restore-ver-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const sha = btn.dataset.sha;
          const fp = btn.dataset.file;
          if (!confirm(`${fp} එක ${sha.slice(0, 7)} version එකට Restore කරන්නද?`)) return;
          btn.disabled = true;
          await performAiRollback(fp, sha, 1);
          btn.disabled = false;
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div style="padding:10px;color:#fca5a5;font-size:13px;">History load කරන්න බැරි උනා: ${err.message}</div>`;
    }
  }

  return {
    init,
    requestOpenAdmin,
    lockAndExit,
    lockSession,
    handleAccountChanged,
    renderLoggedInUsers,
    renderBiometricDevices,
    isAuthorizedAdmin,
    isUnlocked: () => isSessionValid()
  };
})();
