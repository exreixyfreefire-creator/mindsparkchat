
// === v10.0 One-time clean slate: clear cached data from previous Firebase project ===
try {
  if (!localStorage.getItem("lumina_v10_clean_slate_done")) {
    const keepKeys = ["lumina_theme", "lumina_accent"];
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("lumina_") && !keepKeys.includes(k)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem("lumina_v10_clean_slate_done", "1");
  }
} catch (_) {}

// === v10.0 Admin Login Activity Recorder (New Logins + Again & Again Login) ===
window.LuminaLogLoginActivity = async function (userProfile, isNewSignup) {
  try {
    if (!window.LuminaFirebase?.isLive || !window.LuminaFirebase?.db || !userProfile?.uid) return;
    const db = window.LuminaFirebase.db;
    const uid = userProfile.uid;
    const now = Date.now();
    const baseData = {
      uid,
      name: userProfile.name || "Student",
      username: userProfile.username || "student",
      email: userProfile.email || "",
      phone: userProfile.phone || "",
      batchYear: userProfile.batchYear || "2027"
    };

    if (isNewSignup) {
      await db.ref(`adminLoginLogs/newLogins/${uid}`).set({
        ...baseData,
        createdAt: now
      });
    } else {
      const newSnap = await db.ref(`adminLoginLogs/newLogins/${uid}`).once("value");
      if (!newSnap.exists()) {
        await db.ref(`adminLoginLogs/newLogins/${uid}`).set({
          ...baseData,
          createdAt: now
        });
      }
    }

    const repRef = db.ref(`adminLoginLogs/repeatLogins/${uid}`);
    const repSnap = await repRef.once("value");
    const prev = repSnap.val() || { count: 0, history: [] };
    const history = Array.isArray(prev.history) ? prev.history.slice(-19) : [];
    history.push(now);
    await repRef.set({
      ...baseData,
      count: (prev.count || 0) + 1,
      lastLoginAt: now,
      history
    });
  } catch (err) {
    console.warn("Login activity log skipped:", err);
  }
};

/* ============================================================
   LUMINA EDU LK v2.4 — FIREBASE CONFIG, PRESENCE & 3-ACCOUNT SWITCHER
   - Real-time Online / Last Seen via .info/connected + onDisconnect()
   - Bulletproof 3-Account Switcher (always shows BOTH active + added accounts,
     Google select_account popup with mobile redirect fallback, 1s switch popup)
   - Strict Super Admin Allowlist: rajithathejan21@gmail.com, exreixyfreefire@gmail.com
   - Auto-seeds official channel names ("Lumina Edu LK" & "Lumina Note Sharing")
   ============================================================ */

const LUMINA_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAaFO66T32opIAp7Z4b9bbSjI25PJa5BR0",
  authDomain: "lumina-edu-lk.firebaseapp.com",
  databaseURL: "https://lumina-edu-lk-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "lumina-edu-lk",
  storageBucket: "lumina-edu-lk.firebasestorage.app",
  messagingSenderId: "313840274034",
  appId: "1:313840274034:web:b547decdd1d5d6d40c50eb",
  measurementId: "G-MWWV4WK4L3"
};

const LUMINA_VAPID_KEY = "YOUR_FIREBASE_WEB_PUSH_VAPID_KEY";
const LUMINA_SUPER_ADMIN_EMAILS = [
  "rajithathejan21@gmail.com",
  "exreixyfreefire@gmail.com"
];
const LUMINA_SUPER_ADMIN_EMAIL = LUMINA_SUPER_ADMIN_EMAILS[0];

window.LuminaFirebase = (() => {
  let app = null;
  let auth = null;
  let db = null;
  let messaging = null;
  let isLive = false;
  let currentUser = null;
  let currentProfile = null;
  let lastActiveUid = null;
  let pendingSignupData = null;
  const authReadyListeners = [];

  function isSuperAdmin(profileOrEmail) {
    let email = "";
    if (profileOrEmail !== undefined) {
      email = typeof profileOrEmail === "string"
        ? profileOrEmail
        : (profileOrEmail?.email || "");
    } else {
      email = currentProfile?.email || currentUser?.email || "";
    }
    const normalized = String(email || "").trim().toLowerCase();
    return !!normalized && LUMINA_SUPER_ADMIN_EMAILS.includes(normalized);
  }

  function init() {
    const configured =
      LUMINA_FIREBASE_CONFIG.apiKey &&
      LUMINA_FIREBASE_CONFIG.apiKey !== "YOUR_FIREBASE_API_KEY" &&
      typeof firebase !== "undefined";

    if (!configured) {
      isLive = false;
      currentUser = { uid: "local_01", email: LUMINA_SUPER_ADMIN_EMAIL, displayName: "Lumina Admin", photoURL: "./assets/lumina-logo.png" };
      currentProfile = { uid: "local_01", name: "Lumina Admin", username: "januzz", phone: "", batchYear: "2027", email: LUMINA_SUPER_ADMIN_EMAIL, dp: "./assets/lumina-logo.png", cover: "", bio: "Lumina Edu LK", isAdmin: true };
      saveAccountToSwitcher(currentProfile, "google");
      notifyReady(currentUser, currentProfile);
      return;
    }

    app = firebase.apps.length ? firebase.app() : firebase.initializeApp(LUMINA_FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.database();
    isLive = true;

    try { messaging = firebase.messaging(); } catch {}

    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    auth.getRedirectResult().catch((err) => {
      if (err && err.code && err.code !== "auth/popup-closed-by-user") {
        const errBox = document.getElementById("auth-error");
        if (errBox) {
          errBox.textContent = err.message || "Google sign-in failed. Please try again.";
          errBox.classList.remove("hidden");
        }
        window.LuminaToast?.(err.message || "Google sign-in failed.");
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && auth && auth.currentUser) {
        auth.currentUser.getIdToken(true).catch(() => {});
        setPresence(auth.currentUser.uid, true);
      }
    });

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        currentUser = null;
        currentProfile = null;
        window.LuminaAdmin?.lockSession?.({ silent: true, switchHome: true });
        document.getElementById("admin-quick-btn")?.classList.add("hidden");
        document.getElementById("lumina-splash")?.classList.add("fade-out");
        document.getElementById("auth-overlay")?.classList.remove("hidden");
        return;
      }

      // v11.8 Daily 24-Hour Auto-Lock Check (Skipped when "Don't Ask Me Login Details Again" is enabled)
      try {
        const stayUid = localStorage.getItem("lumina_stay_logged_in_uid") || "";
        if (stayUid && stayUid === user.uid) {
          localStorage.setItem("lumina_last_unlock_ts", String(Date.now()));
        } else {
          const lastUnlock = Number(localStorage.getItem("lumina_last_unlock_ts") || "0");
          const ONE_DAY_MS = 24 * 60 * 60 * 1000;
          if (lastUnlock > 0 && (Date.now() - lastUnlock) >= ONE_DAY_MS) {
            localStorage.removeItem("lumina_last_unlock_ts");
            await auth.signOut().catch(() => {});
            document.getElementById("lumina-splash")?.classList.add("fade-out");
            document.getElementById("auth-overlay")?.classList.remove("hidden");
            window.LuminaToast?.("Daily security lock active — please unlock with Face ID, PIN, or Email.");
            return;
          }
          if (!lastUnlock) {
            localStorage.setItem("lumina_last_unlock_ts", String(Date.now()));
          }
        }
      } catch (_) {}

      // v11.2 Strict Email Verification Gate: block unverified Email/Password users from entering the site
      const isPasswordUser = Array.isArray(user.providerData) &&
        user.providerData.some((p) => p && p.providerId === "password");
      if (isPasswordUser && !user.emailVerified) {
        currentUser = user;
        currentProfile = null;
        document.getElementById("lumina-splash")?.classList.add("fade-out");
        document.getElementById("auth-overlay")?.classList.remove("hidden");
        if (typeof window.LuminaEnterVerifyStep === "function") {
          let pendingProf = {};
          try { pendingProf = JSON.parse(localStorage.getItem("lumina_pending_v10_profile") || "{}"); } catch (_) {}
          window.LuminaEnterVerifyStep(user, { ...pendingProf, email: user.email, name: pendingProf.name || user.displayName || "Lumina Student" }, false);
        }
        return;
      }

      const flowMode = sessionStorage.getItem("lumina_auth_flow_mode") || "";
      if (flowMode === "login") {
        const regSnap = await db.ref(`users/${user.uid}`).once("value").catch(() => null);
        if (!regSnap || !regSnap.exists()) {
          sessionStorage.removeItem("lumina_auth_flow_mode");
          sessionStorage.removeItem("lumina_pending_switch");
          await auth.signOut().catch(() => {});
          const errBox = document.getElementById("auth-error");
          if (errBox) {
            errBox.textContent = "User Not Found! Please Create A NEW ACCOUNT";
            errBox.classList.remove("hidden");
          }
          document.getElementById("auth-overlay")?.classList.remove("hidden");
          window.LuminaToast?.("User Not Found! Please Create A NEW ACCOUNT");
          return;
        }
      }
      sessionStorage.removeItem("lumina_auth_flow_mode");

      if (!pendingSignupData) {
        try {
          const savedPending = sessionStorage.getItem("lumina_pending_signup");
          if (savedPending) pendingSignupData = JSON.parse(savedPending);
        } catch {}
      }
      sessionStorage.removeItem("lumina_pending_signup");

      document.getElementById("auth-overlay")?.classList.add("hidden");
      const hadPendingSwitch = sessionStorage.getItem("lumina_pending_switch") === "1";
      const hadJustLoggedIn = sessionStorage.getItem("lumina_just_logged_in") === "1";
      const switchedAccount = (lastActiveUid && lastActiveUid !== user.uid) || hadPendingSwitch;
      if (hadPendingSwitch) sessionStorage.removeItem("lumina_pending_switch");
      if (hadJustLoggedIn) sessionStorage.removeItem("lumina_just_logged_in");

      const prevUid = lastActiveUid;
      lastActiveUid = user.uid;
      currentUser = user;

      let profile;
      let needsOnboarding = false;
      try {
        const res = await Promise.race([
          syncOrMigrateUserProfile(user),
          new Promise((resolve) => setTimeout(() => resolve({
            profile: {
              uid: user.uid,
              name: user.displayName || (user.email ? user.email.split("@")[0] : "Lumina Student"),
              username: (user.displayName || "student").toLowerCase().replace(/[^a-z0-9_]/g, "_") + "_" + user.uid.slice(0, 4),
              email: user.email || "",
              dp: user.photoURL || "./assets/lumina-logo.png",
              cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
              bio: "Lumina Edu LK Student",
              isAdmin: isSuperAdmin(user.email)
            },
            needsOnboarding: false
          }), 4000))
        ]);
        profile = res.profile;
        needsOnboarding = res.needsOnboarding;
      } catch {
        profile = {
          uid: user.uid,
          name: user.displayName || (user.email ? user.email.split("@")[0] : "Lumina Student"),
          username: "student_" + user.uid.slice(0, 4),
          email: user.email || "",
          dp: user.photoURL || "./assets/lumina-logo.png",
          cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
          bio: "Lumina Edu LK Student",
          isAdmin: isSuperAdmin(user.email)
        };
      }
      saveAccountToSwitcher(profile, "google");
      let activeProfile = profile;
      try {
        const switchedUid = localStorage.getItem("lumina_active_switch_uid");
        if (switchedUid && switchedUid !== profile.uid) {
          const savedList = JSON.parse(localStorage.getItem("lumina_saved_accounts") || "[]");
          const matched = savedList.find((a) => a && a.uid === switchedUid);
          if (matched) {
            let merged = {
              uid: matched.uid,
              name: matched.name || "Lumina User",
              username: matched.username || "",
              email: matched.email || "",
              dp: matched.dp || "./assets/lumina-logo.png",
              cover: matched.cover || "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
              bio: matched.bio || "Lumina Edu LK Student",
              isAdmin: isSuperAdmin(matched.email)
            };
            if (db) {
              try {
                const sSnap = await Promise.race([
                  db.ref(`users/${switchedUid}`).once("value"),
                  new Promise((resolve) => setTimeout(() => resolve(null), 2200))
                ]);
                const sRemote = sSnap && sSnap.val ? sSnap.val() : null;
                if (sRemote) merged = { ...merged, ...sRemote, uid: switchedUid, isAdmin: isSuperAdmin(sRemote.email || matched.email) };
              } catch (_) {}
            }
            activeProfile = merged;
          }
        }
      } catch (_) {}
      currentProfile = activeProfile;
      saveAccountToSwitcher(currentProfile, "google");
      setupRealtimePresence(user.uid);
      ensureDefaultChannelMembership(user.uid).catch(() => {});

      if (switchedAccount && prevUid && prevUid !== user.uid) {
        window.LuminaApp?.onAccountSwitched?.(currentProfile);
      } else {
        notifyReady(currentUser, currentProfile);
        if (hadPendingSwitch || hadJustLoggedIn) {
          window.LuminaApp?.showSwitchSuccessPopup?.(currentProfile);
        }
      }

      if (needsOnboarding && !user.isAnonymous) {
        window.LuminaApp?.openOnboardingModal?.(currentProfile);
      }
    });
  }

  function setupRealtimePresence(uid) {
    if (!db || !uid) return;
    const connectedRef = db.ref(".info/connected");
    const presRef = db.ref(`presence/${uid}`);
    const userRef = db.ref(`users/${uid}`);
    connectedRef.off();
    connectedRef.on("value", (snap) => {
      if (snap.val() === true) {
        const offlineState = { online: false, lastSeen: firebase.database.ServerValue.TIMESTAMP };
        const onlineState = { online: true, lastSeen: firebase.database.ServerValue.TIMESTAMP };
        presRef.onDisconnect().update(offlineState).catch(() => {});
        userRef.onDisconnect().update(offlineState).catch(() => {});
        presRef.update(onlineState).catch(() => {});
        userRef.update(onlineState).catch(() => {});
      }
    });
  }

  function setPresence(uid, online) {
    if (!db || !uid) return;
    const state = { online: !!online, lastSeen: firebase.database.ServerValue.TIMESTAMP };
    db.ref(`presence/${uid}`).update(state).catch(() => {});
    db.ref(`users/${uid}`).update(state).catch(() => {});
  }

  function setPendingSignupData(data) {
    pendingSignupData = data;
    try {
      if (data) sessionStorage.setItem("lumina_pending_signup", JSON.stringify(data));
      else sessionStorage.removeItem("lumina_pending_signup");
    } catch {}
  }

  function setAuthFlowMode(mode) {
    try {
      if (mode) sessionStorage.setItem("lumina_auth_flow_mode", mode);
      else sessionStorage.removeItem("lumina_auth_flow_mode");
    } catch {}
  }

  async function syncOrMigrateUserProfile(user) {
    const userRef = db.ref(`users/${user.uid}`);
    const snap = await userRef.once("value");
    const existing = snap.val();

    if (existing) {
      const updates = { lastSeen: Date.now(), online: true, email: user.email || existing.email || "" };
      if (!existing.username) {
        updates.username = (existing.name || user.displayName || "student")
          .toLowerCase().replace(/[^a-z0-9_]/g, "_") + "_" + user.uid.slice(0, 4);
      }
      if (pendingSignupData) {
        if (pendingSignupData.name) updates.name = pendingSignupData.name;
        if (pendingSignupData.username) updates.username = pendingSignupData.username;
        if (pendingSignupData.phone) updates.phone = pendingSignupData.phone;
        if (typeof pendingSignupData.hidePhone === "boolean") updates.hidePhone = pendingSignupData.hidePhone;
        if (typeof pendingSignupData.hideEmail === "boolean") updates.hideEmail = pendingSignupData.hideEmail;
        if (pendingSignupData.batchYear) updates.batchYear = pendingSignupData.batchYear;
        pendingSignupData = null;
      }
      await userRef.update(updates).catch(() => {});
      return {
        profile: { ...existing, ...updates, uid: user.uid, isAdmin: isSuperAdmin(user.email || existing.email) },
        needsOnboarding: false
      };
    }

    const p = pendingSignupData || {};
    pendingSignupData = null;
    const fallbackName = p.name || user.displayName || (user.email ? user.email.split("@")[0] : "Lumina Student");
    const cleanUsername = (p.username || fallbackName)
      .toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "_") + (p.username ? "" : "_" + user.uid.slice(0, 4));

    const newProfile = {
      uid: user.uid,
      name: fallbackName,
      username: cleanUsername,
      phone: p.phone || "",
      hidePhone: !!p.hidePhone,
      hideEmail: !!p.hideEmail,
      batchYear: p.batchYear || "",
      email: user.email || "",
      dp: user.photoURL || "./assets/lumina-logo.png",
      cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
      bio: p.batchYear ? `A/L ${p.batchYear} Student` : "Lumina Edu LK Student",
      createdAt: Date.now(),
      lastSeen: Date.now(),
      online: true,
      isAdmin: isSuperAdmin(user.email)
    };
    await userRef.set(newProfile).catch(() => {});
    const needsOnboarding = !p.phone && !p.batchYear;
    return { profile: newProfile, needsOnboarding };
  }

  function saveAccountToSwitcher(profile, provider = "password") {
    if (!profile || (!profile.email && !profile.uid)) return;
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem("lumina_saved_accounts") || "[]"); } catch { saved = []; }
    const key = (profile.email || profile.uid).toLowerCase();
    const existing = saved.find((a) => (a.email || a.uid || "").toLowerCase() === key);
    saved = saved.filter((a) => (a.email || a.uid || "").toLowerCase() !== key);
    saved.unshift({
      uid: profile.uid,
      name: profile.name || existing?.name || "Lumina User",
      username: profile.username || existing?.username || "",
      email: profile.email || existing?.email || "",
      dp: profile.dp || existing?.dp || "./assets/lumina-logo.png",
      provider: provider || existing?.provider || "google"
    });
    localStorage.setItem("lumina_saved_accounts", JSON.stringify(saved.slice(0, 3)));
  }

  function getSavedAccounts() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem("lumina_saved_accounts") || "[]"); } catch { saved = []; }
    if (currentProfile && (currentProfile.email || currentProfile.uid)) {
      const key = (currentProfile.email || currentProfile.uid).toLowerCase();
      const idx = saved.findIndex((a) => (a.email || a.uid || "").toLowerCase() === key);
      const isGoogle = (currentUser?.providerData || []).some((p) => p.providerId === "google.com");
      const entry = {
        uid: currentProfile.uid,
        name: currentProfile.name || "Lumina User",
        username: currentProfile.username || "",
        email: currentProfile.email || "",
        dp: currentProfile.dp || "./assets/lumina-logo.png",
        provider: isGoogle ? "google" : (saved[idx]?.provider || "password")
      };
      if (idx >= 0) saved[idx] = { ...saved[idx], ...entry };
      else saved.unshift(entry);
      localStorage.setItem("lumina_saved_accounts", JSON.stringify(saved.slice(0, 3)));
    }
    return saved;
  }

  function removeSavedAccount(emailOrUid) {
    let saved = getSavedAccounts();
    const key = (emailOrUid || "").toLowerCase();
    saved = saved.filter((a) => (a.email || a.uid || "").toLowerCase() !== key);
    localStorage.setItem("lumina_saved_accounts", JSON.stringify(saved));
    window.LuminaApp?.renderAccountSwitcher?.();
  }

  async function addAnotherAccount() {
    if (currentProfile) {
      saveAccountToSwitcher(currentProfile, "password");
    }
    const saved = getSavedAccounts();
    if (saved.length >= 3) {
      window.LuminaToast?.("You can save up to 3 accounts. Remove one to add another.");
      return;
    }
    if (typeof window.LuminaOpenAddAccountModal === "function") {
      window.LuminaOpenAddAccountModal();
    } else {
      document.getElementById("auth-overlay")?.classList.remove("hidden");
    }
  }

  let _googlePopupBusy = false;
  async function switchToAccount(acc) {
    if (!acc || _googlePopupBusy) return;
    if (currentProfile && currentProfile.uid === acc.uid) return;
    _googlePopupBusy = true;
    try {
      if (currentProfile) {
        saveAccountToSwitcher(currentProfile, "google");
        setPresence(currentProfile.uid, false);
      }
      let nextProfile = {
        uid: acc.uid,
        name: acc.name || "Lumina User",
        username: acc.username || "",
        email: acc.email || "",
        dp: acc.dp || "./assets/lumina-logo.png",
        cover: acc.cover || "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
        bio: acc.bio || "Lumina Edu LK Student",
        batchYear: acc.batchYear || "",
        phone: acc.phone || "",
        hidePhone: !!acc.hidePhone,
        hideEmail: !!acc.hideEmail,
        isAdmin: isSuperAdmin(acc.email)
      };
      if (isLive && db && acc.uid) {
        try {
          const snap = await Promise.race([
            db.ref(`users/${acc.uid}`).once("value"),
            new Promise((resolve) => setTimeout(() => resolve(null), 2200))
          ]);
          const remote = snap && snap.val ? snap.val() : null;
          if (remote) {
            nextProfile = {
              ...nextProfile,
              ...remote,
              uid: acc.uid,
              isAdmin: isSuperAdmin(remote.email || acc.email)
            };
          }
        } catch (_) {}
      }
      currentProfile = nextProfile;
      try { localStorage.setItem("lumina_active_switch_uid", nextProfile.uid); } catch (_) {}
      saveAccountToSwitcher(currentProfile, "google");
      setupRealtimePresence(currentProfile.uid);
      ensureDefaultChannelMembership(currentProfile.uid).catch(() => {});
      window.LuminaApp?.onAccountSwitched?.(currentProfile);
    } finally {
      _googlePopupBusy = false;
    }
  }

  async function ensureDefaultChannelMembership(uid) {
    if (!db || !uid) return;
    const defaults = {
      lumina_edu_lk: {
        name: "Lumina Edu LK",
        type: "channel",
        verified: true,
        dp: "./assets/lumina-logo.png",
        description: "Official Lumina Edu LK announcements, paper releases, and updates."
      },
      lumina_note_sharing: {
        name: "Lumina Note Sharing",
        type: "channel",
        verified: true,
        dp: "./assets/lumina-logo.png",
        description: "Share short notes, past paper tips, and study resources with fellow A/L students."
      }
    };

    const updates = {};
    const newlyJoinedRooms = [];
    for (const [chId, meta] of Object.entries(defaults)) {
      const [nameSnap, memSnap] = await Promise.all([
        db.ref(`rooms/${chId}/name`).once("value").catch(() => null),
        db.ref(`rooms/${chId}/members/${uid}`).once("value").catch(() => null),
      ]);
      if (!nameSnap || !nameSnap.val() || nameSnap.val() === "Chat") {
        updates[`rooms/${chId}/name`] = meta.name;
        updates[`rooms/${chId}/type`] = meta.type;
        updates[`rooms/${chId}/verified`] = true;
        updates[`rooms/${chId}/dp`] = meta.dp;
        updates[`rooms/${chId}/description`] = meta.description;
      }
      const alreadyMember = !!(memSnap && memSnap.exists());
      updates[`rooms/${chId}/members/${uid}`] = true;
      updates[`userRooms/${uid}/${chId}`] = true;
      if (!alreadyMember) {
        updates[`rooms/${chId}/memberJoinedAt/${uid}`] = Date.now();
        newlyJoinedRooms.push(chId);
      }
    }
    await db.ref().update(updates).catch(() => {});
    if (newlyJoinedRooms.length) {
      const joinName = currentProfile?.name || currentProfile?.username || "New Member";
      for (const chId of newlyJoinedRooms) {
        db.ref(`messages/${chId}`).push({
          type: "system",
          subtype: "member_joined",
          text: `${joinName} joined`,
          joinedUid: uid,
          joinedName: joinName,
          senderId: "system",
          senderName: "System",
          ts: Date.now(),
        }).catch(() => {});
      }
    }
  }

  function onReady(cb) {
    if (currentUser && currentProfile) cb(currentUser, currentProfile);
    else authReadyListeners.push(cb);
  }

  function notifyReady(user, profile) {
    while (authReadyListeners.length) {
      const fn = authReadyListeners.shift();
      try { fn(user, profile); } catch (e) { console.error(e); }
    }
  }

  async function enablePushNotifications() {
    if (!("Notification" in window)) {
      window.LuminaToast?.("Browser does not support push notifications.");
      return false;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      window.LuminaToast?.("Notification permission denied.");
      return false;
    }
    if (messaging && LUMINA_VAPID_KEY && !LUMINA_VAPID_KEY.startsWith("YOUR_")) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const token = await messaging.getToken({ vapidKey: LUMINA_VAPID_KEY, serviceWorkerRegistration: reg });
        if (token && currentUser && db) {
          await db.ref(`users/${currentUser.uid}/fcmTokens/${token.replace(/[.#$\[\]]/g, "_")}`).set({ token, ts: Date.now() });
        }
      } catch (e) {
        console.warn("FCM token fetch skipped:", e);
      }
    }
    window.LuminaToast?.("Notifications enabled!");
    return true;
  }

  function setProfile(p) { currentProfile = p; }
  function notifyVerifiedReady(user, prof) {
    currentUser = user;
    currentProfile = prof;
    notifyReady(user, prof);
  }

  async function signOutUser() {
    try {
      if (currentProfile?.uid) setPresence(currentProfile.uid, false);
    } catch (_) {}
    try { localStorage.removeItem("lumina_last_unlock_ts"); } catch (_) {}
    try { localStorage.removeItem("lumina_active_switch_uid"); } catch (_) {}
    try { localStorage.removeItem("lumina_stay_logged_in_uid"); } catch (_) {}
    try { window.LuminaAdmin?.lockSession?.({ silent: true, switchHome: true }); } catch (_) {}
    try {
      if (auth) await auth.signOut();
    } catch (_) {}
    currentUser = null;
    currentProfile = null;
    document.getElementById("admin-quick-btn")?.classList.add("hidden");
    document.getElementById("auth-overlay")?.classList.remove("hidden");
    window.LuminaToast?.("Signed out successfully.");
  }

  return {
    init,
    onReady,
    enablePushNotifications,
    requestPushToken: enablePushNotifications,
    setProfile,
    notifyVerifiedReady,
    setPendingSignupData,
    setAuthFlowMode,
    setPresence,
    saveAccountToSwitcher,
    signOut: signOutUser,
    getSavedAccounts,
    removeSavedAccount,
    addAnotherAccount,
    switchToAccount,
    isSuperAdmin,
    SUPER_ADMIN_EMAILS: LUMINA_SUPER_ADMIN_EMAILS,
    SUPER_ADMIN_EMAIL: LUMINA_SUPER_ADMIN_EMAIL,
    get isLive() { return isLive; },
    get auth() { return auth; },
    get db() { return db; },
    get user() { return currentUser; },
    get profile() { return currentProfile; },
    set profile(p) { currentProfile = p; }
  };
})();
