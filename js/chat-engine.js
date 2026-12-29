/* ============================================================
   LUMINA EDU LK v2.3 — FULL WHATSAPP iOS PARITY MESSAGING ENGINE
   - Fixed DM Names & Official Channel Names (NEVER shows own name or "Chat")
   - Universal Cross-Platform 16kHz Mono WAV Voice Recorder (works on iPhone, Android & PC!)
   - Custom Blob / AudioContext Voice Note Player (bypasses iOS Safari 206 Range errors!)
   - Channel & Group Info Modal: Full Member List + Admin-Only Name/Description/DP Edit
   - Long-Press Message Toolbox, Swipe-Left Message Info, 3-State Ticks, Presence
   - Long-Press Chat Preview (Unread/Archive/Mute/Disappearing/Clear/Delete/Block)
   ============================================================ */

window.LuminaChat = (() => {
  const DEFAULT_COVER = "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80";
  const STICKERS = ["🔥", "🎉", "❤️", "😂", "👏", "📚", "🏆", "💯", "🧠", "✨", "🚀", "🙌", "😍", "🤯", "💪", "🎓"];
  const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "👏"];

  let rooms = {};
  let messagesByRoom = {};
  let usersDirectory = {};
  let presenceMap = {};
  let blockedUsers = {};
  let statusesList = [];

  let activeRoomId = null;
  let activeStatusId = null;
  let activeStatusQueue = [];
  let activeStatusIdx = 0;
  let statusProgressTimer = null;
  let statusVoiceRecorder = null;
  let favoriteStickers = [];
  let activeStickerTab = "favorites";
  let pendingMediaFiles = [];
  let pendingMediaMode = "media"; // "media" | "sticker"
  let pendingMediaQuality = "high"; // "standard" | "high"
  let pendingTrimStart = 0;
  let pendingTrimEnd = 0;
  let pendingTrimDuration = 0;
  let pendingTrimObjectUrl = null;
  let failedUploadsByRoom = {};
  let contextFavStickerUrl = null;
  let liveNotifTimer = null;
  let editingRoomId = null;
  let contextMsg = null;
  let contextRoomId = null;
  let forwardMsg = null;
  let replyingTo = null;
  let currentFilter = "all";
  let uiBound = false;
  let listenersAttached = false;

  // Custom WAV Voice Recorder state
  let isRecordingWav = false;
  let wavAudioCtx = null;
  let wavStream = null;
  let wavProcessor = null;
  let wavSource = null;
  let wavSamples = [];
  let wavSampleRate = 16000;

  // Custom Audio Player state
  let activeAudioEl = null;
  let activePlayBtn = null;
  let activeBlobCache = {};

  let currentAccountUid = null;
  let roomMsgRefs = {};

  let mutedRooms = {};
  let archivedRooms = {};
  let pinnedRooms = [];
  let myContacts = {};
  let activeNewChatTab = "my";
  let statusPreloadCache = new Map();
  let saveContactTargetUser = null;
  const DEFAULT_PINNED_ROOMS = ["lumina_edu_lk", "lumina_note_sharing"];
  const MAX_USER_PINNED_CHATS = 5;
  let deletedRooms = {};
  let clearedAtByRoom = {};
  let hiddenMsgIds = {};
  let manualUnreadRooms = {};
  let lastReadByRoom = {};

  let mentionQueryStart = -1;
  let initializedAt = Date.now();
  let notifiedMsgIds = new Set();

  function lsKey(base) {
    return `${base}_${currentAccountUid || "anon"}`;
  }

  function loadScopedLocalState(uid) {
    currentAccountUid = uid || "anon";
    const readJson = (k, fallback) => {
      try { return JSON.parse(localStorage.getItem(`${k}_${currentAccountUid}`) || fallback); }
      catch { return JSON.parse(fallback); }
    };
    mutedRooms = readJson("lumina_muted_rooms", "{}");
    archivedRooms = readJson("lumina_archived_rooms", "{}");
    const rawPinned = readJson("lumina_pinned_chats", "[]");
    pinnedRooms = Array.isArray(rawPinned) ? rawPinned.slice(0, MAX_USER_PINNED_CHATS) : [];
    try { myContacts = JSON.parse(localStorage.getItem(lsKey("lumina_my_contacts")) || "{}"); } catch { myContacts = {}; }
    deletedRooms = readJson("lumina_deleted_rooms", "{}");
    clearedAtByRoom = readJson("lumina_cleared_at", "{}");
    hiddenMsgIds = readJson("lumina_hidden_msgs", "{}");
    manualUnreadRooms = readJson("lumina_manual_unread", "{}");
    lastReadByRoom = readJson("lumina_last_read", "{}");
    favoriteStickers = readJson("lumina_fav_stickers", "[]");

    // Instant 0ms hydration of cached rooms & older chat messages
    const cachedRooms = readJson("lumina_rooms_cache", "{}");
    const cachedMsgs = readJson("lumina_msg_cache", "{}");
    Object.entries(cachedRooms).forEach(([id, r]) => {
      if (isUserAllowedInRoom(r, currentAccountUid)) {
        rooms[id] = { ...rooms[id], ...r, id };
      }
    });
    Object.entries(cachedMsgs).forEach(([id, list]) => {
      if (Array.isArray(list) && rooms[id]) {
        messagesByRoom[id] = list;
      }
    });
  }

  let cacheSaveTimer = null;
  function scheduleCacheSave() {
    if (!currentAccountUid) return;
    if (cacheSaveTimer) return;
    cacheSaveTimer = setTimeout(() => {
      cacheSaveTimer = null;
      try {
        localStorage.setItem(lsKey("lumina_rooms_cache"), JSON.stringify(rooms));
        const slimMsgs = {};
        Object.entries(messagesByRoom).forEach(([rid, list]) => {
          if (!rooms[rid] || !Array.isArray(list)) return;
          slimMsgs[rid] = list.slice(-50).map((m) => {
            const copy = { ...m };
            // Avoid blowing localStorage quota with huge base64 strings
            if (copy.attachmentUrl && copy.attachmentUrl.startsWith("data:") && copy.attachmentUrl.length > 60000) delete copy.attachmentUrl;
            if (copy.audioUrl && copy.audioUrl.startsWith("data:") && copy.audioUrl.length > 60000) delete copy.audioUrl;
            return copy;
          });
        });
        localStorage.setItem(lsKey("lumina_msg_cache"), JSON.stringify(slimMsgs));
      } catch {}
    }, 300);
  }

  function isSuperAdmin(profile) {
    return !!window.LuminaFirebase?.isSuperAdmin?.(profile || window.LuminaFirebase?.profile);
  }

  function isRoomAdmin(room, profile) {
    const p = profile || window.LuminaFirebase?.profile;
    if (!room || !p) return false;
    const isChannel = room.id === "lumina_edu_lk" || room.id === "lumina_note_sharing" || room.type === "channel";
    if (isChannel) {
      if (isSuperAdmin(p)) return true;
      return !!(room.admins && p.uid && room.admins[p.uid] === true);
    }
    if (room.type === "group") {
      return room.createdBy === p.uid || !!(room.admins && p.uid && room.admins[p.uid] === true);
    }
    return isSuperAdmin(p);
  }

  function getStrictDmRoomId(uid1, uid2) {
    if (!uid1 || !uid2) return null;
    if (uid1 === uid2) return `dm_${uid1}_self`;
    return ["dm", ...[uid1, uid2].sort()].join("_");
  }

  function isDmRoom(room, roomId) {
    const id = roomId || room?.id || "";
    return room?.type === "dm" || id.startsWith("dm_");
  }

  function isUserAllowedInRoom(room, uid) {
    if (!room || !uid) return false;
    const id = room.id || "";
    if (id === "lumina_edu_lk" || id === "lumina_note_sharing" || room.type === "channel") return true;
    if (id === `dm_${uid}_self`) return true;
    const membersArr = Array.isArray(room.members)
      ? room.members
      : (room.members && typeof room.members === "object" ? Object.keys(room.members) : []);
    if (isDmRoom(room, id)) {
      if (id.endsWith("_self")) return id === `dm_${uid}_self`;
      // Strict DM isolation: uid MUST be in the deterministic room ID (supports legacy rooms where members was array/empty)
      return id.includes(uid) && (!membersArr.length || membersArr.includes(uid));
    }
    return membersArr.includes(uid);
  }

  function init(profile) {
    initializedAt = Date.now();
    seedDefaultData(profile);
    loadScopedLocalState(profile?.uid);
    if (!uiBound) {
      bindUI();
      renderStickerGrid();
      renderQuickReactionBar();
      uiBound = true;
    }
    renderChatList();
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      attachFirebaseListeners();
    } else {
      renderStatusFeed();
    }
  }

  function detachAllFirebaseListeners() {
    if (!window.LuminaFirebase.isLive || !window.LuminaFirebase.db) return;
    const db = window.LuminaFirebase.db;
    try { db.ref("users").off(); } catch {}
    try { db.ref("presence").off(); } catch {}
    try { db.ref("rooms").off(); } catch {}
    try { db.ref("statuses").off(); } catch {}
    if (currentAccountUid) {
      try { db.ref(`blocks/${currentAccountUid}`).off(); } catch {}
      try { db.ref(`userReadState/${currentAccountUid}`).off(); } catch {}
      try { db.ref(`userFavoriteStickers/${currentAccountUid}`).off(); } catch {}
    }
    Object.values(roomMsgRefs).forEach((ref) => {
      try { ref.off(); } catch {}
    });
    roomMsgRefs = {};
    listenersAttached = false;
  }

  function resetForAccount(profile) {
    closeRoom();
    detachAllFirebaseListeners();
    rooms = {};
    messagesByRoom = {};
    blockedUsers = {};
    notifiedMsgIds = new Set();
    initializedAt = Date.now();
    seedDefaultData(profile);
    loadScopedLocalState(profile?.uid);
    renderChatList();
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      attachFirebaseListeners();
    }
  }

  function seedDefaultData(profile) {
    if (profile?.uid) usersDirectory[profile.uid] = profile;
    rooms = {
      lumina_edu_lk: {
        id: "lumina_edu_lk",
        name: "Lumina Edu LK",
        type: "channel",
        verified: true,
        readOnly: false,
        autoJoin: true,
        dp: "./assets/lumina-logo.png",
        description: "Official Lumina Edu LK announcements, paper releases, and updates.",
        pinnedText: "Welcome to Lumina Edu LK Official Channel! Turn on notifications for instant paper alerts.",
        members: Object.keys(usersDirectory),
        admins: {}
      },
      lumina_note_sharing: {
        id: "lumina_note_sharing",
        name: "Lumina Note Sharing",
        type: "channel",
        verified: true,
        readOnly: false,
        autoJoin: true,
        dp: "./assets/lumina-logo.png",
        description: "Share short notes, past paper tips, and study resources with fellow A/L students.",
        pinnedText: "Share short notes, past paper tips, and study resources here. Use @username to mention members.",
        members: Object.keys(usersDirectory),
        admins: {}
      }
    };
    messagesByRoom = { lumina_edu_lk: [], lumina_note_sharing: [] };
  }

  // Always resolves the RIGHT name & DP for DMs (never shows your own name!) and channels (never shows "Chat"!)
  function getContactDisplayName(uid, fallbackName) {
    if (!uid) return fallbackName || "Lumina Student";
    const c = myContacts && myContacts[uid];
    if (c && c.alias && c.alias.trim()) return c.alias.trim();
    const u = usersDirectory[uid];
    return (u && u.name) || fallbackName || "Lumina Student";
  }

  function openSaveContactModal(user) {
    if (!user || !user.uid) return;
    saveContactTargetUser = user;
    const modal = document.getElementById("save-contact-modal");
    const existing = myContacts[user.uid];
    document.getElementById("save-contact-title").textContent = existing ? "Edit Contact" : "Save Contact";
    document.getElementById("sc-avatar").src = user.dp || "./assets/lumina-logo.png";
    document.getElementById("sc-orig-name").textContent = user.name || "Lumina Student";
    document.getElementById("sc-orig-handle").textContent = `@${user.username || "student"}`;
    const input = document.getElementById("sc-alias-input");
    input.value = existing?.alias || user.name || "";
    const removeBtn = document.getElementById("sc-remove-btn");
    removeBtn?.classList.toggle("hidden", !existing);
    modal?.classList.remove("hidden");
    setTimeout(() => { input.focus(); input.select(); }, 90);
  }

  function bindSaveContactModal() {
    if (window._luminaSaveContactBound) return;
    window._luminaSaveContactBound = true;
    const modal = document.getElementById("save-contact-modal");
    document.getElementById("close-save-contact-modal")?.addEventListener("click", () => modal?.classList.add("hidden"));
    document.getElementById("sc-save-btn")?.addEventListener("click", async () => {
      if (!saveContactTargetUser?.uid) return;
      const uid = saveContactTargetUser.uid;
      const alias = (document.getElementById("sc-alias-input")?.value || "").trim() || saveContactTargetUser.name || "Lumina Contact";
      const entry = { alias, savedAt: Date.now() };
      myContacts[uid] = entry;
      localStorage.setItem(lsKey("lumina_my_contacts"), JSON.stringify(myContacts));
      const myUid = window.LuminaFirebase.profile?.uid;
      if (myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`contacts/${myUid}/${uid}`).set(entry).catch(() => {});
      }
      modal?.classList.add("hidden");
      renderChatList();
      renderNewChatUsersList();
      renderStatusFeed();
      if (activeRoomId) refreshActiveRoomHeader();
      const popupName = document.getElementById("popup-user-name");
      if (popupName && !document.getElementById("user-profile-modal")?.classList.contains("hidden")) {
        popupName.textContent = alias;
      }
      const contactBtn = document.getElementById("popup-add-contact-btn");
      if (contactBtn && !document.getElementById("user-profile-modal")?.classList.contains("hidden")) {
        contactBtn.innerHTML = `<i class="fa-solid fa-pen"></i> Edit Contact`;
      }
      window.LuminaToast?.(`Saved as "${alias}"!`);
    });
    document.getElementById("sc-remove-btn")?.addEventListener("click", async () => {
      if (!saveContactTargetUser?.uid) return;
      const uid = saveContactTargetUser.uid;
      delete myContacts[uid];
      localStorage.setItem(lsKey("lumina_my_contacts"), JSON.stringify(myContacts));
      const myUid = window.LuminaFirebase.profile?.uid;
      if (myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`contacts/${myUid}/${uid}`).remove().catch(() => {});
      }
      modal?.classList.add("hidden");
      renderChatList();
      renderNewChatUsersList();
      renderStatusFeed();
      if (activeRoomId) refreshActiveRoomHeader();
      window.LuminaToast?.("Removed from My Contacts.");
    });
  }

  function getRoomDisplayInfo(room) {
    if (!room) return { name: "Chat", dp: "./assets/lumina-logo.png" };
    const myUid = window.LuminaFirebase.profile?.uid;
    if (room.id === "lumina_edu_lk") {
      return { name: room.name && room.name !== "Chat" ? room.name : "Lumina Edu LK", dp: room.dp || "./assets/lumina-logo.png" };
    }
    if (room.id === "lumina_note_sharing") {
      return { name: room.name && room.name !== "Chat" ? room.name : "Lumina Note Sharing", dp: room.dp || "./assets/lumina-logo.png" };
    }
    if (isDmRoom(room, room.id) && myUid) {
      if (room.id === `dm_${myUid}_self` || ((room.members || []).length === 1 && room.members[0] === myUid)) {
        return { name: "My Notes (You)", dp: window.LuminaFirebase.profile?.dp || "./assets/lumina-logo.png" };
      }
      const otherUid = getOtherUserIdInDM(room);
      if (otherUid) {
        const u = usersDirectory[otherUid];
        const fallbackName = room.memberNames?.[otherUid] || (room.name && room.name !== window.LuminaFirebase.profile?.name ? room.name : "Lumina Member");
        const fallbackDp = room.memberDps?.[otherUid] || "./assets/lumina-logo.png";
        return {
          name: getContactDisplayName(otherUid, (u && u.name) || fallbackName || "Lumina Member"),
          dp: (u && u.dp) || fallbackDp
        };
      }
    }
    return { name: room.name || "Group", dp: room.dp || "./assets/lumina-logo.png" };
  }

  function ensureRoomMessageListener(roomId) {
    if (!roomId || roomMsgRefs[roomId]) return;
    const db = window.LuminaFirebase.db;
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!db || !myUid) return;
    const room = rooms[roomId];
    if (!isUserAllowedInRoom(room, myUid)) return;

    const ref = db.ref(`messages/${roomId}`).limitToLast(150);
    roomMsgRefs[roomId] = ref;

    ref.on("value", (snap) => {
      const activeUid = window.LuminaFirebase.profile?.uid;
      if (!activeUid || activeUid !== myUid) return;
      const curRoom = rooms[roomId];
      if (!isUserAllowedInRoom(curRoom, activeUid)) return;

      const msgsObj = snap.val() || {};
      const prevLen = (messagesByRoom[roomId] || []).length;
      const serverList = Object.entries(msgsObj)
        .map(([id, m]) => ({ ...m, id }))
        .sort((a, b) => (a.ts || 0) - (b.ts || 0));

      // Keep any in-flight optimistic media/text uploads not yet echoed from server
      const serverIds = new Set(serverList.map((m) => m.id));
      const pendingLocal = (messagesByRoom[roomId] || []).filter((m) => m._optimistic && !serverIds.has(m.id));
      const list = [...serverList, ...pendingLocal].sort((a, b) => (a.ts || 0) - (b.ts || 0));
      messagesByRoom[roomId] = list;
      scheduleCacheSave();

      // Mark per-member deliveredBy / seenBy (plus legacy deliveredAt / seenAt) strictly for this room
      const nowReceiptTs = Date.now();
      serverList.forEach((m) => {
        if (!m.senderId || m.senderId === activeUid) return;
        const alreadyDeliveredMe = !!(m.deliveredBy && m.deliveredBy[activeUid]);
        const alreadySeenMe = !!(m.seenBy && m.seenBy[activeUid]);
        const shouldMarkSeen = activeRoomId === roomId && shouldSendReadReceipts() && !alreadySeenMe;
        if (!alreadyDeliveredMe || shouldMarkSeen || !m.deliveredAt || (activeRoomId === roomId && shouldSendReadReceipts() && !m.seenAt)) {
          const rUpdates = {};
          if (!alreadyDeliveredMe) rUpdates[`deliveredBy/${activeUid}`] = nowReceiptTs;
          if (!m.deliveredAt) rUpdates.deliveredAt = nowReceiptTs;
          if (shouldMarkSeen) {
            rUpdates[`seenBy/${activeUid}`] = nowReceiptTs;
            rUpdates[`deliveredBy/${activeUid}`] = (m.deliveredBy && m.deliveredBy[activeUid]) || nowReceiptTs;
            if (!m.seenAt) rUpdates.seenAt = nowReceiptTs;
          }
          if (Object.keys(rUpdates).length) {
            db.ref(`messages/${roomId}/${m.id}`).update(rUpdates).catch(() => {});
          }
        }
      });

      const myHandle = (window.LuminaFirebase.profile?.username || "").toLowerCase();
      const latest = serverList[serverList.length - 1];
      if (latest && latest.ts > initializedAt && latest.senderId !== activeUid && !notifiedMsgIds.has(latest.id)) {
        notifiedMsgIds.add(latest.id);
        if (!blockedUsers[latest.senderId]) {
          delete deletedRooms[roomId];
          localStorage.setItem(lsKey("lumina_deleted_rooms"), JSON.stringify(deletedRooms));
          const isMentioned = (latest.mentions || []).some((h) => h.toLowerCase() === myHandle);
          const isMuted = !!mutedRooms[roomId];
          if ((!isMuted || isMentioned) && (document.hidden || activeRoomId !== roomId)) {
            showIncomingNotification(roomId, latest, isMentioned);
          }
        }
      }

      // Catch-up for offline/returning accounts: surface unread chats received while offline
      const lastReadTs = lastReadByRoom[roomId] || 0;
      const offlineUnread = serverList.filter((m) => (m.ts || 0) > lastReadTs && m.senderId && m.senderId !== activeUid && !blockedUsers[m.senderId]);
      if (offlineUnread.length > 0) {
        if (deletedRooms[roomId]) {
          delete deletedRooms[roomId];
          localStorage.setItem(lsKey("lumina_deleted_rooms"), JSON.stringify(deletedRooms));
        }
        const badge = document.getElementById("notif-badge");
        if (badge) badge.classList.remove("hidden");
        if (!window._luminaOfflineToastShown) {
          window._luminaOfflineToastShown = true;
          setTimeout(() => {
            const totalMissed = getUnreadNotifications().reduce((sum, x) => sum + x.count, 0);
            if (totalMissed > 0) {
              /* offline missed-messages toast removed per user request */
            }
          }, 1800);
        }
      }

      if (activeRoomId === roomId) {
        renderMessages(roomId, false);
        if (list.length > prevLen) scrollToBottom(true);
      }
      renderChatList();
      updateGlobalUnreadBadge();
    });
  }

  function attachFirebaseListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    const db = window.LuminaFirebase.db;
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!db || !myUid) return;

    // Immediately preload default channels so older messages are ready in 0ms
    ensureRoomMessageListener("lumina_edu_lk");
    ensureRoomMessageListener("lumina_note_sharing");

    db.ref("users").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([uid, u]) => {
        usersDirectory[uid] = { ...u, uid, dp: u.dp || "./assets/lumina-logo.png", cover: u.cover || DEFAULT_COVER };
      });
      renderNewChatUsersList();
      refreshActiveRoomHeader();
      renderChatList();
    });

    db.ref("presence").on("value", (snap) => {
      presenceMap = snap.val() || {};
      refreshActiveRoomHeader();
      renderNewChatUsersList();
    });

    db.ref(`blocks/${myUid}`).on("value", (snap) => {
      blockedUsers = snap.val() || {};
      updateBlockedUI();
    });

    db.ref(`userReadState/${myUid}`).on("value", (snap) => {
      const remoteReads = snap.val() || {};
      let changed = false;
      Object.entries(remoteReads).forEach(([rId, ts]) => {
        const num = Number(ts) || 0;
        if (num > (lastReadByRoom[rId] || 0)) {
          lastReadByRoom[rId] = num;
          changed = true;
        }
      });
      if (changed) {
        localStorage.setItem(lsKey("lumina_last_read"), JSON.stringify(lastReadByRoom));
        renderChatList();
        updateGlobalUnreadBadge();
      }
    });

    db.ref("rooms").on("value", (snap) => {
      const val = snap.val() || {};
      const uid = window.LuminaFirebase.profile?.uid;
      if (!uid) return;

      const allowedIds = new Set(["lumina_edu_lk", "lumina_note_sharing"]);
      Object.entries(val).forEach(([id, r]) => {
        if (!r || typeof r !== "object") return;
        const membersArr = Array.isArray(r.members) ? r.members : (r.members && typeof r.members === 'object' ? Object.keys(r.members) : []);
        const inferredType = r.type || (id.startsWith("dm_") ? "dm" : (id === "lumina_edu_lk" || id === "lumina_note_sharing" ? "channel" : "group"));
        const candidate = { ...r, id, type: inferredType, members: membersArr };
        if (!isUserAllowedInRoom(candidate, uid)) return;

        allowedIds.add(id);
        const existing = rooms[id] || {};
        rooms[id] = {
          ...existing,
          ...r,
          id,
          type: inferredType,
          name: r.name || existing.name || (id === "lumina_edu_lk" ? "Lumina Edu LK" : id === "lumina_note_sharing" ? "Lumina Note Sharing" : "Group"),
          dp: r.dp || existing.dp || "./assets/lumina-logo.png",
          description: r.description || existing.description || existing.pinnedText || "",
          members: membersArr.length ? membersArr : (existing.members || []),
          admins: r.admins || existing.admins || {}
        };
        // Preload messages immediately for EVERY allowed room -> 0ms open!
        ensureRoomMessageListener(id);
      });

      // Prune any room this account is NOT allowed in
      Object.keys(rooms).forEach((id) => {
        if (!allowedIds.has(id) && !isUserAllowedInRoom(rooms[id], uid)) {
          delete rooms[id];
          if (roomMsgRefs[id]) {
            try { roomMsgRefs[id].off(); } catch {}
            delete roomMsgRefs[id];
          }
        }
      });

      scheduleCacheSave();
      renderChatList();
      refreshActiveRoomHeader();
    });

    db.ref(`userFavoriteStickers/${myUid}`).on("value", (snap) => {
      const val = snap.val();
      if (val && typeof val === "object") {
        const list = Array.isArray(val) ? val.filter(Boolean) : Object.values(val).filter(Boolean);
        favoriteStickers = list;
        localStorage.setItem(lsKey("lumina_fav_stickers"), JSON.stringify(favoriteStickers));
        renderStickerGrid();
      }
    });

    // Sync saved custom contacts from Firebase
    if (myUid) {
      db.ref(`contacts/${myUid}`).on("value", (snap) => {
        myContacts = snap.val() || {};
        localStorage.setItem(lsKey("lumina_my_contacts"), JSON.stringify(myContacts));
        renderChatList();
        renderNewChatUsersList();
        if (activeRoomId) refreshActiveRoomHeader();
        renderStatusFeed();
      });
    }

    db.ref("statuses").on("value", (snap) => {
      const val = snap.val() || {};
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const fresh = [];
      Object.entries(val).forEach(([id, s]) => {
        if (!s) return;
        if ((s.ts || 0) <= cutoff) {
          // Auto-delete expired (>24h) status from Firebase
          db.ref(`statuses/${id}`).remove().catch(() => {});
        } else {
          fresh.push({ ...s, id });
        }
      });
      statusesList = fresh.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      renderStatusFeed();
      preloadAllStatuses(statusesList);
      if (activeStatusId) updateOpenStatusViewer();
    });
  }

  function shouldSendReadReceipts() {
    return localStorage.getItem("lumina_privacy_read_receipts") !== "false";
  }

  function formatPresence(uid) {
    const u = usersDirectory[uid];
    const p = presenceMap[uid] || u;
    if (!p) return "Offline";
    const myPrivacy = localStorage.getItem("lumina_privacy_last_seen")
      || window.LuminaFirebase.profile?.privacy?.lastSeen
      || "everyone";
    const targetPrivacy = u?.privacy?.lastSeen || "everyone";
    const isSavedInMyContacts = !!(myContacts && myContacts[uid]);

    // Strict reciprocal WhatsApp rule
    if (myPrivacy === "nobody" || targetPrivacy === "nobody") {
      return "Tap name to view profile";
    }
    if (myPrivacy === "contacts" && !isSavedInMyContacts) {
      return "Tap name to view profile";
    }
    if (targetPrivacy === "contacts" && !isSavedInMyContacts) {
      return "Tap name to view profile";
    }

    if (p.online) return "Online";
    if (!p.lastSeen) return "Offline";
    const d = new Date(p.lastSeen);
    const now = new Date();
    const timeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return `Last seen today at ${timeStr}`;
    return `Last seen ${d.toLocaleDateString([], { day: "numeric", month: "short" })} at ${timeStr}`;
  }

  function getOtherUserIdInDM(room) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!room || !myUid || !isDmRoom(room, room.id)) return null;
    if (room.id === `dm_${myUid}_self`) return null;
    const members = Array.isArray(room.members) ? room.members : Object.keys(room.members || {});
    const found = members.find((u) => u && u !== myUid && u !== "self");
    if (found) return found;
    // Fallback: parse deterministic dm_<uid1>_<uid2>
    if (room.id && room.id.startsWith("dm_")) {
      const rest = room.id.slice(3);
      if (rest.startsWith(myUid + "_")) return rest.slice(myUid.length + 1);
      if (rest.endsWith("_" + myUid)) return rest.slice(0, rest.length - myUid.length - 1);
    }
    return null;
  }

  function refreshActiveRoomHeader() {
    if (!activeRoomId || !rooms[activeRoomId]) return;
    const room = rooms[activeRoomId];
    const disp = getRoomDisplayInfo(room);
    document.getElementById("active-room-dp").src = disp.dp;
    document.getElementById("active-room-name").textContent = disp.name;

    const subEl = document.getElementById("active-room-sub");
    if (!subEl) return;

    const disappearTag = room.disappearMs ? ` • ⏱ ${room.disappearMs === 86400000 ? "24h" : "7d"}` : "";
    if (room.type === "channel") {
      subEl.textContent = `Official Channel • ${(room.members || []).length} members • Tap for info${disappearTag}`;
    } else if (room.type === "dm") {
      const otherUid = getOtherUserIdInDM(room);
      if (!otherUid) {
        subEl.textContent = `Message yourself • Personal Notes${disappearTag}`;
      } else {
        const statusStr = formatPresence(otherUid);
        subEl.innerHTML = statusStr === "Online"
          ? `<span style="color:#4ade80;font-weight:700;">● Online</span>${disappearTag}`
          : `${escapeHtml(statusStr)}${disappearTag}`;
      }
    } else {
      subEl.textContent = `${(room.members || []).length} participants • Tap for info${disappearTag}`;
    }
    updateBlockedUI();
  }

  function updateBlockedUI() {
    if (!activeRoomId) return;
    const room = rooms[activeRoomId];
    const otherUid = getOtherUserIdInDM(room);
    const isBlocked = !!(otherUid && blockedUsers[otherUid]);
    const canPost = (!room?.readOnly || window.LuminaFirebase.profile?.isAdmin) && !isBlocked;
    document.getElementById("chat-blocked-banner")?.classList.toggle("hidden", !isBlocked);
    document.getElementById("chat-composer")?.classList.toggle("hidden", !canPost);
    document.getElementById("chat-readonly-banner")?.classList.toggle("hidden", isBlocked || canPost);
  }

  function showIncomingNotification(roomId, msg, isMentioned) {
    const room = rooms[roomId];
    const disp = getRoomDisplayInfo(room);
    const isDm = isDmRoom(room, roomId);
    const title = isMentioned
      ? `${msg.senderName} mentioned you in ${disp.name}`
      : (isDm ? (msg.senderName || disp.name) : `${msg.senderName} • ${disp.name}`);
    const body = msg.stickerUrl
      ? (msg.stickerType === "video" ? "🎬 Video Sticker" : "🖼️ Sticker")
      : (msg.isSticker ? `Sent a sticker ${msg.text}` : (msg.album?.length ? `📷 Photo Album (${msg.album.length})${msg.text ? " — " + msg.text : ""}` : (msg.text || (msg.audioUrl ? "🎤 Voice message" : (msg.attachmentType?.startsWith("audio/") ? `🎵 ${msg.attachmentName || "Music"}` : (msg.attachmentName || "📎 Media"))))));
    const dp = msg.senderDp || "./assets/lumina-logo.png";

    // Gorgeous Top Slide-Down Live Notification Banner with Circular Sender DP
    const banner = document.getElementById("live-chat-notif-banner");
    if (banner) {
      banner.innerHTML = `
        <img class="live-notif-dp" src="${dp}" alt="" />
        <div class="live-notif-body">
          <div class="live-notif-title">${escapeHtml(title)}</div>
          <div class="live-notif-text">${escapeHtml(body.slice(0, 95))}</div>
        </div>
      `;
      banner.classList.remove("hidden");
      banner.onclick = () => {
        banner.classList.add("hidden");
        window.LuminaApp?.switchView?.("messages");
        openRoom(roomId);
      };
      if (liveNotifTimer) clearTimeout(liveNotifTimer);
      liveNotifTimer = setTimeout(() => banner.classList.add("hidden"), 4200);
    }

    // Native OS / Background Notification with Sender DP
    if ("Notification" in window && Notification.permission === "granted") {
      const opts = {
        body: body.slice(0, 140),
        icon: dp,
        badge: "./assets/icon-192.png",
        tag: roomId,
        renotify: true
      };
      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts)).catch(() => {
          try { new Notification(title, opts); } catch {}
        });
      } else {
        try { new Notification(title, opts); } catch {}
      }
    }
  }

  // ---- CHANNEL / GROUP INFO MODAL (Members List + Strict Admin Edit + Super Admin Promotion) ----
  async function toggleRoomAdmin(roomId, targetUid, makeAdmin) {
    const room = rooms[roomId];
    if (!room) return;
    const isChannel = room.id === "lumina_edu_lk" || room.id === "lumina_note_sharing" || room.type === "channel";
    const me = window.LuminaFirebase.profile;
    if (isChannel && !isSuperAdmin(me)) {
      window.LuminaToast?.("Only the Channel Owner can manage channel admins.");
      return;
    }
    if (!isChannel && !isRoomAdmin(room, me)) {
      window.LuminaToast?.("Only Group Admins can promote or remove admins.");
      return;
    }
    if (!isChannel && targetUid === room.createdBy) {
      window.LuminaToast?.("Group Creator cannot be demoted.");
      return;
    }
    room.admins = room.admins || {};
    if (makeAdmin) room.admins[targetUid] = true;
    else delete room.admins[targetUid];

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      if (makeAdmin) {
        await window.LuminaFirebase.db.ref(`rooms/${roomId}/admins/${targetUid}`).set(true).catch(() => {});
      } else {
        await window.LuminaFirebase.db.ref(`rooms/${roomId}/admins/${targetUid}`).remove().catch(() => {});
      }
    }
    openRoomInfoModal(room);
    window.LuminaToast?.(makeAdmin ? "Member promoted to Admin!" : "Admin role removed.");
  }

  async function addMemberToGroup(roomId, targetUid) {
    const room = rooms[roomId];
    if (!room || !isRoomAdmin(room, window.LuminaFirebase.profile)) {
      window.LuminaToast?.("Only Group Admins can add members.");
      return;
    }
    const existingArr = Array.isArray(room.members)
      ? [...room.members]
      : (room.members && typeof room.members === "object" ? Object.keys(room.members) : []);
    if (!existingArr.includes(targetUid)) existingArr.push(targetUid);
    room.members = existingArr;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const joinedUser = usersDirectory[targetUid];
      const joinedName = joinedUser?.name || joinedUser?.username || "New Member";
      await window.LuminaFirebase.db.ref(`rooms/${roomId}/members`).set(existingArr).catch(() => {});
      await window.LuminaFirebase.db.ref(`rooms/${roomId}/memberJoinedAt/${targetUid}`).set(Date.now()).catch(() => {});
      await window.LuminaFirebase.db.ref(`userRooms/${targetUid}/${roomId}`).set(true).catch(() => {});
      await window.LuminaFirebase.db.ref(`messages/${roomId}`).push({
        type: "system",
        subtype: "member_joined",
        text: `${joinedName} joined`,
        joinedUid: targetUid,
        joinedName,
        senderId: "system",
        senderName: "System",
        ts: Date.now(),
      }).catch(() => {});
    }
    openRoomInfoModal(room);
    window.LuminaToast?.("Member added to group!");
  }

  function openRoomInfoModal(room) {
    editingRoomId = room.id;
    const disp = getRoomDisplayInfo(room);
    const coverEl = document.getElementById("ri-cover");
    if (coverEl) {
      coverEl.src = room.cover || "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80";
      coverEl.onclick = () => window.LuminaLightbox?.open(coverEl.src);
    }
    const dpEl = document.getElementById("ri-dp");
    dpEl.src = disp.dp;
    dpEl.onclick = () => window.LuminaLightbox?.open(disp.dp);
    document.getElementById("ri-name").textContent = disp.name;
    document.getElementById("ri-desc").textContent = room.description || room.pinnedText || "Lumina Edu LK Community";

    const me = window.LuminaFirebase.profile;
    const canEdit = isRoomAdmin(room, me);
    const isChannel = room.id === "lumina_edu_lk" || room.id === "lumina_note_sharing" || room.type === "channel";
    const iAmSuper = isSuperAdmin(me);
    const editBox = document.getElementById("ri-admin-edit-box");
    editBox.classList.toggle("hidden", !canEdit);
    if (canEdit) {
      document.getElementById("ri-edit-name").value = disp.name;
      document.getElementById("ri-edit-desc").value = room.description || room.pinnedText || "";
    }

    const rawMembers = Array.isArray(room.members)
      ? room.members
      : (room.members && typeof room.members === "object" ? Object.keys(room.members) : []);
    const memberIds = Array.from(new Set(isChannel ? [...rawMembers, ...Object.keys(usersDirectory)] : rawMembers))
      .filter((u) => u && u !== "u_admin");

    // Admin Add Members UI (for Groups only)
    const addWrap = document.getElementById("ri-add-member-wrap");
    if (addWrap) {
      const showAdd = canEdit && room.type === "group";
      addWrap.classList.toggle("hidden", !showAdd);
      if (showAdd) {
        const searchIn = document.getElementById("ri-add-member-search");
        const resEl = document.getElementById("ri-add-member-results");
        const renderAddCandidates = () => {
          const q = (searchIn?.value || "").trim().toLowerCase();
          const cleanQ = q.replace(/^@/, "");
          const candidates = Object.values(usersDirectory).filter((u) => {
            if (!u || !u.uid || memberIds.includes(u.uid)) return false;
            if (!q) return true;
            if (u.hidePhone) return (u.username || "").toLowerCase().includes(cleanQ);
            return (u.name || "").toLowerCase().includes(q) || (u.username || "").toLowerCase().includes(cleanQ) || (u.phone || "").toLowerCase().includes(q);
          }).slice(0, 12);
          resEl.innerHTML = candidates.length
            ? candidates.map((u) => `
                <div class="new-chat-user-row" style="display:flex;align-items:center;gap:8px;padding:6px;">
                  <img src="${u.dp || "./assets/lumina-logo.png"}" style="width:30px;height:30px;border-radius:50%;object-fit:cover;" />
                  <div style="flex:1;min-width:0;">
                    <div style="font-weight:700;font-size:0.82rem;">${escapeHtml(u.name || "Student")}</div>
                    <div class="muted" style="font-size:0.7rem;">@${escapeHtml(u.username || "user")}</div>
                  </div>
                  <button type="button" class="btn-primary sm" data-add-grp-uid="${u.uid}" style="padding:4px 10px;font-size:0.72rem;">+ Add</button>
                </div>
              `).join("")
            : `<div class="muted" style="font-size:0.76rem;padding:4px;">No more members to add.</div>`;
          resEl.querySelectorAll("[data-add-grp-uid]").forEach((b) => {
            b.addEventListener("click", (ev) => {
              ev.stopPropagation();
              addMemberToGroup(room.id, b.dataset.addGrpUid);
            });
          });
        };
        if (searchIn) searchIn.oninput = renderAddCandidates;
        renderAddCandidates();
      }
    }

    document.getElementById("ri-members-count").textContent = `${memberIds.length} members`;
    const listEl = document.getElementById("ri-members-list");
    listEl.innerHTML = memberIds.map((uid) => {
      const u = usersDirectory[uid] || { uid, name: "Lumina Student", username: "student", dp: "./assets/lumina-logo.png" };
      const isOnline = !!(presenceMap[uid]?.online || u.online);
      const isCreator = isChannel ? isSuperAdmin(u) : (room.createdBy === uid);
      const isAddedAdmin = !!(room.admins && room.admins[uid] === true);
      const badgeHtml = isCreator
        ? '<span class="paper-tag" style="font-size:0.64rem;padding:2px 6px;background:rgba(255,204,0,0.2);color:#ffd60a;">Creator</span>'
        : isAddedAdmin
          ? '<span class="paper-tag" style="font-size:0.64rem;padding:2px 6px;">Admin</span>'
          : "";
      const canPromoteThis = isChannel ? (iAmSuper && !isCreator) : (canEdit && !isCreator && uid !== me?.uid);
      const promoteBtn = canPromoteThis
        ? `<button type="button" class="btn-glass sm" data-toggle-admin="${uid}" data-make-admin="${isAddedAdmin ? "0" : "1"}" style="font-size:0.72rem;padding:4px 8px;flex-shrink:0;">${isAddedAdmin ? "Remove Admin" : "+ Admin"}</button>`
        : "";
      return `
        <div class="new-chat-user-row" data-ri-member="${uid}" style="display:flex;align-items:center;gap:10px;">
          <div class="new-chat-avatar-wrap">
            <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
            ${isOnline ? '<span class="online-dot-badge"></span>' : ""}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(u.name || "Lumina Student")} ${badgeHtml}</div>
            <div class="muted" style="font-size:0.74rem;">@${escapeHtml(u.username || "student")}${u.batchYear ? ` • ${u.batchYear} A/L` : ""}</div>
          </div>
          ${promoteBtn}
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-toggle-admin]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleRoomAdmin(room.id, btn.dataset.toggleAdmin, btn.dataset.makeAdmin === "1");
      });
    });

    listEl.querySelectorAll("[data-ri-member]").forEach((row) => {
      row.addEventListener("click", () => {
        document.getElementById("room-info-modal").classList.add("hidden");
        openProfileByUid(row.dataset.riMember);
      });
    });

    document.getElementById("room-info-modal").classList.remove("hidden");
  }

  async function saveRoomAdminEdits() {
    if (!editingRoomId || !rooms[editingRoomId]) return;
    if (!isRoomAdmin(rooms[editingRoomId], window.LuminaFirebase.profile)) {
      window.LuminaToast?.("Only Group / Channel Admins can edit details.");
      return;
    }
    const saveBtn = document.getElementById("ri-save-btn");
    const newName = document.getElementById("ri-edit-name").value.trim();
    const newDesc = document.getElementById("ri-edit-desc").value.trim();
    const dpFile = document.getElementById("ri-edit-dp-file")?.files?.[0];
    const coverFile = document.getElementById("ri-edit-cover-file")?.files?.[0];

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Saving...`;
    }
    try {
      const updates = {};
      if (newName) updates.name = newName;
      updates.description = newDesc;
      updates.pinnedText = newDesc;

      if (dpFile) {
        window.LuminaToast?.("Uploading profile photo...");
        updates.dp = await uploadFileToR2(dpFile, "group_avatars");
      }
      if (coverFile) {
        window.LuminaToast?.("Uploading cover photo...");
        updates.cover = await uploadFileToR2(coverFile, "group_covers");
      }

      rooms[editingRoomId] = { ...rooms[editingRoomId], ...updates };
      if (updates.dp && document.getElementById("ri-dp")) document.getElementById("ri-dp").src = updates.dp;
      if (updates.cover && document.getElementById("ri-cover")) document.getElementById("ri-cover").src = updates.cover;
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`rooms/${editingRoomId}`).update(updates);
      }
      if (document.getElementById("ri-edit-dp-file")) document.getElementById("ri-edit-dp-file").value = "";
      if (document.getElementById("ri-edit-cover-file")) document.getElementById("ri-edit-cover-file").value = "";
      refreshActiveRoomHeader();
      renderChatList();
      document.getElementById("room-info-modal").classList.add("hidden");
      window.LuminaToast?.("Channel / Group info updated!");
    } catch (err) {
      window.LuminaToast?.(`Failed to update info: ${err?.message || "Please retry"}`);
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Save Changes`;
      }
    }
  }

  function bindUI() {
    document.getElementById("chat-search-input")?.addEventListener("input", renderChatList);
    document.querySelectorAll("[data-chat-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-chat-filter]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilter = btn.dataset.chatFilter;
        renderChatList();
      });
    });

    document.getElementById("chat-back-btn")?.addEventListener("click", closeRoom);
    document.getElementById("chat-send-btn")?.addEventListener("click", () => sendMessage());

    const input = document.getElementById("chat-message-input");
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    input?.addEventListener("input", handleMentionInput);

    document.getElementById("chat-sticker-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById("sticker-popover")?.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      const pop = document.getElementById("sticker-popover");
      if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target) && e.target.id !== "chat-sticker-btn") {
        pop.classList.add("hidden");
      }
    });

    const openActiveRoomProfile = () => {
      if (!activeRoomId) return;
      const room = rooms[activeRoomId];
      if (!room) return;
      if (room.type === "dm") {
        const otherUid = getOtherUserIdInDM(room);
        if (otherUid && usersDirectory[otherUid]) {
          showProfileModal(usersDirectory[otherUid]);
          return;
        }
        showProfileModal(window.LuminaFirebase.profile);
        return;
      }
      openRoomInfoModal(room);
    };
    document.getElementById("active-room-meta-trigger")?.addEventListener("click", openActiveRoomProfile);
    document.getElementById("active-room-dp")?.addEventListener("click", openActiveRoomProfile);

    document.getElementById("close-room-info-modal")?.addEventListener("click", () => {
      document.getElementById("room-info-modal").classList.add("hidden");
    });
    document.getElementById("ri-save-btn")?.addEventListener("click", saveRoomAdminEdits);

    document.getElementById("chat-unblock-inline-btn")?.addEventListener("click", () => {
      const otherUid = getOtherUserIdInDM(rooms[activeRoomId]);
      if (otherUid) toggleBlockUser(otherUid);
    });

    document.getElementById("cancel-reply-btn")?.addEventListener("click", () => {
      replyingTo = null;
      document.getElementById("reply-preview-bar").classList.add("hidden");
    });

    document.getElementById("chat-mute-btn")?.addEventListener("click", () => {
      if (!activeRoomId) return;
      toggleMuteRoom(activeRoomId);
    });

    document.getElementById("chat-wallpaper-btn")?.addEventListener("click", () => {
      if (!activeRoomId) return;
      const existing = getRoomWallpaper(activeRoomId);
      if (existing) {
        openWallpaperActionSheet(activeRoomId);
      } else {
        document.getElementById("chat-wallpaper-file")?.click();
      }
    });

    document.getElementById("chat-wallpaper-file")?.addEventListener("change", async (e) => {
      const rawFile = e.target.files?.[0];
      e.target.value = "";
      if (!rawFile || !activeRoomId) return;
      let file = rawFile;
      let readyDataUrl = null;
      if (window.LuminaCropper?.open) {
        const cropped = await window.LuminaCropper.open({
          file: rawFile,
          shape: "wallpaper",
          title: "Move and scale wallpaper",
        });
        if (!cropped) return;
        file = cropped instanceof Blob ? cropped : (cropped.file || rawFile);
        readyDataUrl = cropped?.dataUrl || null;
      }
      try {
        const dataUrl = readyDataUrl || await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        saveRoomWallpaper(activeRoomId, dataUrl);
        applyRoomWallpaper(activeRoomId);
        window.LuminaToast?.("Chat wallpaper updated!");
      } catch (err) {
        window.LuminaToast?.("Wallpaper save failed (image too large)");
      }
    });

    document.getElementById("chat-attach-btn")?.addEventListener("click", () => {
      document.getElementById("chat-file-input")?.click();
    });
    document.getElementById("chat-file-input")?.addEventListener("change", handleFileAttachment);
    document.getElementById("chat-voice-btn")?.addEventListener("click", toggleVoiceRecording);

    const scroller = document.getElementById("chat-messages-scroll");
    const scrollBtn = document.getElementById("scroll-bottom-btn");
    scroller?.addEventListener("scroll", () => {
      const distFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      scrollBtn.classList.toggle("hidden", distFromBottom < 140);
    });
    scrollBtn?.addEventListener("click", () => {
      scrollToBottom(true);
      if (activeRoomId) markRoomAsRead(activeRoomId);
    });

    document.getElementById("close-user-profile-modal")?.addEventListener("click", () => {
      document.getElementById("user-profile-modal").classList.add("hidden");
    });

    document.getElementById("new-dm-btn")?.addEventListener("click", () => {
      renderNewChatUsersList();
      document.getElementById("new-chat-modal").classList.remove("hidden");
      document.getElementById("new-chat-user-search")?.focus();
    });
    document.getElementById("close-new-chat-modal")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
    });
    document.getElementById("new-chat-user-search")?.addEventListener("input", renderNewChatUsersList);
    document.getElementById("nc-tab-my-contacts")?.addEventListener("click", () => {
      activeNewChatTab = "my";
      document.getElementById("nc-tab-my-contacts")?.classList.add("active");
      document.getElementById("nc-tab-all-users")?.classList.remove("active");
      renderNewChatUsersList();
    });
    document.getElementById("nc-tab-all-users")?.addEventListener("click", () => {
      activeNewChatTab = "all";
      document.getElementById("nc-tab-all-users")?.classList.add("active");
      document.getElementById("nc-tab-my-contacts")?.classList.remove("active");
      renderNewChatUsersList();
    });
    bindSaveContactModal();
    if (window.LuminaBindPullDownSearch) {
      window.LuminaBindPullDownSearch(
        document.getElementById("chat-list-container"),
        document.getElementById("chat-pulldown-search"),
        document.getElementById("chat-search-input")
      );
    }
    document.getElementById("nc-new-group-btn")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
      createNewGroup();
    });
    document.getElementById("nc-self-chat-btn")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
      openSelfNotesChat();
    });
    document.getElementById("new-group-btn")?.addEventListener("click", createNewGroup);

    // Message Long-Press Context Menu Actions
    const msgOverlay = document.getElementById("msg-context-overlay");
    msgOverlay?.addEventListener("click", (e) => {
      if (e.target === msgOverlay) closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-fav-sticker")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m && m.stickerUrl) {
        if (favoriteStickers.some((s) => s.url === m.stickerUrl)) {
          removeFavoriteSticker(m.stickerUrl);
        } else {
          saveFavoriteSticker(m.stickerUrl, m.stickerType || "image");
        }
      }
    });
    document.getElementById("msg-ctx-reply")?.addEventListener("click", () => {
      if (contextMsg) startReplyTo(contextMsg);
      closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-copy")?.addEventListener("click", () => {
      if (contextMsg?.text) {
        navigator.clipboard?.writeText(contextMsg.text).catch(() => {});
        window.LuminaToast?.("Message copied!");
      }
      closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-ask-ai")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (!m || !activeRoomId) return;
      const room = rooms[activeRoomId];
      const roomName = room ? getRoomDisplayInfo(room).name : "Lumina Chat";
      const snippet = m.text || (m.audioUrl ? "🎤 Voice message" : m.attachmentName ? `📎 ${m.attachmentName}` : "Media");
      window.LuminaAI?.askAboutMessage?.({
        sender: m.senderName || "Member",
        text: snippet,
        roomName,
        mediaUrl: m.attachmentUrl || "",
      });
    });
    document.getElementById("msg-ctx-info")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) openMessageInfoModal(m);
    });
    document.getElementById("msg-ctx-forward")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) openForwardModal(m);
    });
    document.getElementById("msg-ctx-delete")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) openDeleteConfirmModal(activeRoomId, m);
    });

    const delModal = document.getElementById("delete-msg-confirm-modal");
    const closeDelModal = () => {
      pendingDeleteTarget = null;
      delModal?.classList.add("hidden");
    };
    document.getElementById("close-delete-confirm")?.addEventListener("click", closeDelModal);
    document.getElementById("btn-delete-cancel")?.addEventListener("click", closeDelModal);
    delModal?.addEventListener("click", (e) => { if (e.target === delModal) closeDelModal(); });
    document.getElementById("btn-delete-for-me")?.addEventListener("click", () => {
      const target = pendingDeleteTarget;
      closeDelModal();
      if (target) deleteMessage(target.roomId, target.msg, "me");
    });
    document.getElementById("btn-delete-for-everyone")?.addEventListener("click", () => {
      const target = pendingDeleteTarget;
      closeDelModal();
      if (target) deleteMessage(target.roomId, target.msg, "everyone");
    });

    // Chat List Long-Press Preview & Actions
    const cpOverlay = document.getElementById("chat-preview-overlay");
    cpOverlay?.addEventListener("click", (e) => {
      if (e.target === cpOverlay) closeChatPreviewMenu();
    });
    document.getElementById("cp-pin")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (!rId) return;
      if (DEFAULT_PINNED_ROOMS.includes(rId)) {
        window.LuminaToast?.("Lumina Edu LK & Note Sharing are pinned by default.");
        return;
      }
      const idx = pinnedRooms.indexOf(rId);
      if (idx >= 0) {
        pinnedRooms.splice(idx, 1);
        window.LuminaToast?.("Chat unpinned");
      } else {
        if (pinnedRooms.length >= MAX_USER_PINNED_CHATS) {
          window.LuminaToast?.(`You can pin up to ${MAX_USER_PINNED_CHATS} chats`);
          return;
        }
        pinnedRooms.unshift(rId);
        window.LuminaToast?.("Chat pinned to top!");
      }
      localStorage.setItem(lsKey("lumina_pinned_chats"), JSON.stringify(pinnedRooms));
      const myUid = window.LuminaFirebase.profile?.uid;
      if (myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        window.LuminaFirebase.db.ref(`users/${myUid}/pinnedChats`).set(pinnedRooms).catch(() => {});
      }
      renderChatList();
    });
    document.getElementById("cp-unread")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (!rId) return;
      manualUnreadRooms[rId] = !manualUnreadRooms[rId];
      localStorage.setItem(lsKey("lumina_manual_unread"), JSON.stringify(manualUnreadRooms));
      renderChatList();
    });
    document.getElementById("cp-archive")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (!rId) return;
      archivedRooms[rId] = !archivedRooms[rId];
      localStorage.setItem(lsKey("lumina_archived_rooms"), JSON.stringify(archivedRooms));
      renderChatList();
      window.LuminaToast?.(archivedRooms[rId] ? "Chat archived" : "Chat unarchived");
    });
    document.getElementById("cp-mute")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) toggleMuteRoom(rId);
    });
    document.getElementById("cp-disappear")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) cycleDisappearingMessages(rId);
    });
    document.getElementById("cp-clear")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) clearChatMessages(rId);
    });
    document.getElementById("cp-block")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      const otherUid = getOtherUserIdInDM(rooms[rId]);
      if (otherUid) toggleBlockUser(otherUid);
    });
    document.getElementById("cp-delete")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) deleteChatRoom(rId);
    });

    document.getElementById("close-msg-info")?.addEventListener("click", closeMessageInfoModal);
    document.getElementById("msg-info-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "msg-info-modal") closeMessageInfoModal();
    });
    document.getElementById("close-forward-modal")?.addEventListener("click", () => {
      document.getElementById("forward-modal").classList.add("hidden");
    });

    document.getElementById("add-status-btn")?.addEventListener("click", () => {
      document.getElementById("status-composer-modal").classList.remove("hidden");
    });
    document.getElementById("close-status-composer")?.addEventListener("click", () => {
      document.getElementById("status-composer-modal").classList.add("hidden");
    });
    document.getElementById("publish-status-btn")?.addEventListener("click", publishRichStatus);
    document.getElementById("close-status-viewer")?.addEventListener("click", () => {
      activeStatusId = null;
      document.getElementById("status-viewer-modal").classList.add("hidden");
    });
    document.getElementById("sv-reply-send")?.addEventListener("click", sendStatusReply);
  }

  function persistFavoriteStickers() {
    localStorage.setItem(lsKey("lumina_fav_stickers"), JSON.stringify(favoriteStickers));
    const myUid = window.LuminaFirebase.profile?.uid;
    if (myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`userFavoriteStickers/${myUid}`).set(favoriteStickers).catch(() => {});
    }
    renderStickerGrid();
  }

  function saveFavoriteSticker(url, type = "image") {
    if (!url) return;
    if (!favoriteStickers.some((s) => s.url === url)) {
      favoriteStickers.unshift({ id: "stk_" + Date.now(), url, type });
      favoriteStickers = favoriteStickers.slice(0, 40);
      persistFavoriteStickers();
      window.LuminaToast?.("Added to Favorite Stickers!");
    } else {
      window.LuminaToast?.("Already in your Favorite Stickers.");
    }
  }

  function removeFavoriteSticker(url) {
    if (!url) return;
    favoriteStickers = favoriteStickers.filter((s) => s.url !== url);
    persistFavoriteStickers();
    window.LuminaToast?.("Removed from Favorite Stickers.");
  }

  function openFavStickerRemoveMenu(url) {
    contextFavStickerUrl = url;
    document.getElementById("fav-sticker-ctx-overlay")?.classList.remove("hidden");
  }

  function closeFavStickerRemoveMenu() {
    contextFavStickerUrl = null;
    document.getElementById("fav-sticker-ctx-overlay")?.classList.add("hidden");
  }

  function bindStickerDrawerControls() {
    if (window._luminaStickerDrawerBound) return;
    window._luminaStickerDrawerBound = true;
    document.querySelectorAll("[data-sticker-tab]").forEach((t) => {
      t.addEventListener("click", () => {
        activeStickerTab = t.dataset.stickerTab;
        document.querySelectorAll("[data-sticker-tab]").forEach((b) => b.classList.toggle("active", b === t));
        renderStickerGrid();
      });
    });
    document.getElementById("fav-stk-remove-btn")?.addEventListener("click", () => {
      const u = contextFavStickerUrl;
      closeFavStickerRemoveMenu();
      if (u) removeFavoriteSticker(u);
    });
    document.getElementById("fav-stk-cancel-btn")?.addEventListener("click", closeFavStickerRemoveMenu);
    document.getElementById("fav-sticker-ctx-overlay")?.addEventListener("click", (e) => {
      if (e.target.id === "fav-sticker-ctx-overlay") closeFavStickerRemoveMenu();
    });
    document.getElementById("create-media-sticker-btn")?.addEventListener("click", () => {
      document.getElementById("sticker-media-input")?.click();
    });
    document.getElementById("sticker-media-input")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !activeRoomId) return;
      const isVid = file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name || "");
      document.getElementById("sticker-popover")?.classList.add("hidden");
      if (isVid) {
        openMediaCaptionModal([file], "sticker");
      } else {
        await createAndSendSticker(file, false, null, null, activeRoomId);
      }
    });
  }

  async function createAndSendSticker(file, isVid, startSec, endSec, lockedRoomId) {
    if (!file || !lockedRoomId) return;
    const progressEl = document.getElementById("chat-upload-progress");
    const labelEl = document.getElementById("chat-upload-label");
    const prefix = isVid ? "Creating your video sticker" : "Creating your photo sticker";
    if (labelEl) labelEl.textContent = `${prefix}... 0%`;
    progressEl?.classList.remove("hidden");

    try {
      const uploadFile = isVid ? file : await compressPhotoToStandard(file, 512, 0.85);
      const url = await uploadFileToR2WithProgress(
        uploadFile,
        "stickers",
        {
          mode: isVid ? "sticker" : "raw",
          startSec: isVid ? startSec : null,
          endSec: isVid ? endSec : null
        },
        (pct) => {
          const disp = isVid ? Math.min(95, Math.round(pct * 0.85)) : pct;
          if (labelEl) labelEl.textContent = `${prefix}... ${disp}%`;
        },
        () => {
          if (isVid && labelEl) labelEl.textContent = `${prefix}... 92%`;
        }
      );
      if (labelEl) labelEl.textContent = `${prefix}... 100%`;
      const sType = isVid ? "video" : "image";
      saveFavoriteSticker(url, sType);
      sendMessage({ _targetRoomId: lockedRoomId, text: "", isSticker: true, stickerUrl: url, stickerType: sType });
    } catch {
      addFailedUploadBubble(lockedRoomId, {
        kind: isVid ? "video_sticker" : "photo_sticker",
        files: [file],
        caption: "",
        quality: "standard",
        startSec,
        endSec,
        previewName: isVid ? "Video Sticker" : "Photo Sticker"
      });
    } finally {
      progressEl?.classList.add("hidden");
    }
  }

  function renderStickerGrid() {
    bindStickerDrawerControls();
    const grid = document.getElementById("sticker-grid");
    if (!grid) return;
    if (activeStickerTab === "favorites") {
      grid.classList.add("fav-mode");
      if (!favoriteStickers.length) {
        grid.innerHTML = `<div class="muted" style="text-align:center;padding:14px 6px;font-size:0.78rem;">No favorite stickers yet. Tap <strong>+ Photo / Video</strong> or press &amp; hold any sticker in chat to add!</div>`;
        return;
      }
      const soundStickers = favoriteStickers.map((s, idx) => ({ ...s, idx })).filter((s) => s.type === "video");
      const photoStickers = favoriteStickers.map((s, idx) => ({ ...s, idx })).filter((s) => s.type !== "video");
      const sectionsHtml = [];
      if (soundStickers.length) {
        sectionsHtml.push(`
          <div class="sticker-fav-section">
            <div class="sticker-section-label"><i class="fa-solid fa-volume-high" style="color:var(--accent);"></i> Sound Stickers (${soundStickers.length})</div>
            <div class="sticker-section-grid">
              ${soundStickers.map((s) => `
                <button type="button" class="sticker-fav-item" data-fav-idx="${s.idx}" title="Tap to send • Hold to remove">
                  <video data-blob-video="${s.url}" muted loop autoplay playsinline webkit-playsinline preload="auto"></video>
                </button>
              `).join("")}
            </div>
          </div>
        `);
      }
      if (photoStickers.length) {
        sectionsHtml.push(`
          <div class="sticker-fav-section">
            <div class="sticker-section-label"><i class="fa-regular fa-image" style="color:var(--accent);"></i> Photo Stickers (${photoStickers.length})</div>
            <div class="sticker-section-grid">
              ${photoStickers.map((s) => `
                <button type="button" class="sticker-fav-item" data-fav-idx="${s.idx}" title="Tap to send • Hold to remove">
                  <img src="${s.url}" alt="Sticker" />
                </button>
              `).join("")}
            </div>
          </div>
        `);
      }
      grid.innerHTML = sectionsHtml.join("");
      grid.querySelectorAll("[data-fav-idx]").forEach((btn) => {
        let holdTimer = null;
        let longPressed = false;
        const st = favoriteStickers[Number(btn.dataset.favIdx)];
        if (!st) return;

        btn.addEventListener("touchstart", () => {
          longPressed = false;
          holdTimer = setTimeout(() => {
            longPressed = true;
            openFavStickerRemoveMenu(st.url);
          }, 420);
        }, { passive: true });
        btn.addEventListener("touchmove", () => { clearTimeout(holdTimer); }, { passive: true });
        btn.addEventListener("touchend", () => { clearTimeout(holdTimer); });
        btn.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openFavStickerRemoveMenu(st.url);
        });
        btn.addEventListener("click", (e) => {
          if (longPressed) {
            e.preventDefault();
            longPressed = false;
            return;
          }
          document.getElementById("sticker-popover")?.classList.add("hidden");
          sendMessage({ text: "", isSticker: true, stickerUrl: st.url, stickerType: st.type || "image" });
        });
      });
      hydrateBlobVideos(grid);
      return;
    }

    grid.classList.remove("fav-mode");
    grid.innerHTML = STICKERS.map((s) => `<button type="button" class="sticker-btn" data-sticker="${s}">${s}</button>`).join("");
    grid.querySelectorAll("[data-sticker]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("sticker-popover")?.classList.add("hidden");
        sendMessage({ text: btn.dataset.sticker, isSticker: true });
      });
    });
  }

  function renderQuickReactionBar() {
    const bar = document.getElementById("msg-ctx-reactions");
    if (!bar) return;
    bar.innerHTML = QUICK_REACTIONS.map((em) => `<button type="button" class="ios-reaction-btn" data-quick-react="${em}">${em}</button>`).join("");
    bar.querySelectorAll("[data-quick-react]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = contextMsg;
        closeMsgContextMenu();
        if (m && activeRoomId) toggleReaction(activeRoomId, m, btn.dataset.quickReact);
      });
    });
  }

  async function toggleReaction(roomId, msg, emoji) {
    const current = (msg.reactions && msg.reactions[emoji]) || 0;
    const next = current + 1;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`messages/${roomId}/${msg.id}/reactions/${emoji}`).set(next).catch(() => {});
    } else {
      msg.reactions = msg.reactions || {};
      msg.reactions[emoji] = next;
      renderMessages(roomId, false);
    }
  }

  function getDeletedByDisplayName(m) {
    const uid = m?.deletedByUid || m?.senderId;
    const dirUser = uid ? usersDirectory[uid] : null;
    return dirUser?.name || m?.deletedByName || m?.senderName || "User";
  }

  function openMsgContextMenu(msg) {
    contextMsg = msg;
    const isDeleted = !!msg.deletedForEveryone;
    const preview = isDeleted
      ? `This Message Deleted By "${getDeletedByDisplayName(msg)}"`
      : (msg.stickerUrl
        ? (msg.stickerType === "video" ? "🎬 Video Sticker" : "🖼️ Photo Sticker")
        : (msg.text || (msg.audioUrl ? "🎤 Voice message" : msg.attachmentName || "📎 Media")));
    document.getElementById("msg-ctx-preview").textContent = preview;
    const myUid = window.LuminaFirebase.profile?.uid;
    const isMine = !!(myUid && msg.senderId === myUid);
    ["msg-ctx-reply", "msg-ctx-ask-ai", "msg-ctx-forward", "msg-ctx-copy", "msg-ctx-reactions"].forEach((id) => {
      document.getElementById(id)?.classList.toggle("hidden", isDeleted);
    });
    document.getElementById("msg-ctx-info")?.classList.toggle("hidden", isDeleted || !isMine);
    const favBtn = document.getElementById("msg-ctx-fav-sticker");
    if (favBtn) {
      if (!isDeleted && msg.stickerUrl) {
        const alreadyFav = favoriteStickers.some((s) => s.url === msg.stickerUrl);
        favBtn.innerHTML = alreadyFav
          ? '<span>Remove from Favorites</span><i class="fa-solid fa-star-half-stroke"></i>'
          : '<span>Add to Favorites</span><i class="fa-solid fa-star"></i>';
        favBtn.classList.remove("hidden");
      } else {
        favBtn.classList.add("hidden");
      }
    }
    document.getElementById("msg-context-overlay").classList.remove("hidden");
  }

  function closeMsgContextMenu() {
    contextMsg = null;
    document.getElementById("msg-context-overlay").classList.add("hidden");
  }

  let activeMsgInfoRef = null;
  let activeMsgInfoCb = null;

  function formatReceiptDatePill(ts) {
    if (!ts) return "Today";
    const d = new Date(ts);
    const now = new Date();
    const todayStr = now.toDateString();
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (d.toDateString() === todayStr) return "Today";
    if (d.toDateString() === yest.toDateString()) return "Yesterday";
    return d.toLocaleDateString([], { day: "numeric", month: "short", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
  }

  function formatReceiptTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const now = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return `today ${hh}:${mm}`;
    if (d.toDateString() === yest.toDateString()) return `yesterday ${hh}:${mm}`;
    const dm = d.toLocaleDateString([], { day: "numeric", month: "short" });
    return `${dm} ${hh}:${mm}`;
  }

  function getReceiptAvatarHtml(uid) {
    const u = usersDirectory[uid] || {};
    const dp = u.dp || "";
    const hasCustomDp = dp && !dp.includes("lumina-logo.png");
    if (hasCustomDp) {
      return `<img class="msg-info-avatar" src="${escapeHtml(dp)}" alt="" />`;
    }
    const palettes = [
      ["rgba(244,63,94,0.22)", "#fb7185"],
      ["rgba(245,158,11,0.22)", "#fbbf24"],
      ["rgba(20,184,166,0.22)", "#2dd4bf"],
      ["rgba(99,102,241,0.24)", "#a5b4fc"],
      ["rgba(236,72,153,0.22)", "#f472b6"],
      ["rgba(56,189,248,0.22)", "#7dd3fc"]
    ];
    let hash = 0;
    const s = String(uid || "u");
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    const [bg, fg] = palettes[hash % palettes.length];
    return `<span class="msg-info-avatar-ph" style="background:${bg};color:${fg};"><i class="fa-solid fa-user"></i></span>`;
  }

  function getReceiptDisplayName(uid) {
    const u = usersDirectory[uid];
    if (myContacts?.[uid]?.alias) return myContacts[uid].alias;
    if (u?.name) return u.name;
    if (u?.username) return `@${u.username}`;
    return "Lumina User";
  }

  function renderReceiptEntries(container, entries, emptyText) {
    if (!container) return;
    if (!entries.length) {
      container.innerHTML = `<div class="msg-info-empty-row">${escapeHtml(emptyText)}</div>`;
      return;
    }
    container.innerHTML = entries.map(({ uid, ts }) => `
      <div class="msg-info-member-row">
        ${getReceiptAvatarHtml(uid)}
        <span class="msg-info-member-name">${escapeHtml(getReceiptDisplayName(uid))}</span>
        <span class="msg-info-member-time">${escapeHtml(formatReceiptTime(ts))}</span>
      </div>
    `).join("");
  }

  function populateMessageInfoUI(msg, roomId) {
    const room = rooms[roomId] || rooms[activeRoomId] || {};
    const isGroupLike = room.type === "group" || room.type === "channel";
    const fmtLegacy = (ts) => (ts ? new Date(ts).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Pending");

    const previewText = msg.stickerUrl
      ? (msg.stickerType === "video" ? "🎬 Video Sticker" : "🖼️ Photo Sticker")
      : (msg.text || (msg.audioUrl ? "🎤 Voice message" : msg.attachmentName || "📎 Media"));

    const datePill = document.getElementById("msg-info-date-pill");
    const previewEl = document.getElementById("msg-info-preview");
    const bubbleTimeEl = document.getElementById("msg-info-bubble-time");
    const bubbleTickEl = document.getElementById("msg-info-bubble-tick");
    if (datePill) datePill.textContent = formatReceiptDatePill(msg.ts);
    if (previewEl) previewEl.textContent = previewText;
    if (bubbleTimeEl && msg.ts) {
      const d = new Date(msg.ts);
      bubbleTimeEl.textContent = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }
    if (bubbleTickEl) bubbleTickEl.innerHTML = renderTickIcon(msg, room);

    const groupSec = document.getElementById("msg-info-group-sections");
    const dmSec = document.getElementById("msg-info-dm-sections");

    if (isGroupLike) {
      groupSec?.classList.remove("hidden");
      dmSec?.classList.add("hidden");

      const seenMap = msg.seenBy && typeof msg.seenBy === "object" ? msg.seenBy : {};
      const deliveredMap = msg.deliveredBy && typeof msg.deliveredBy === "object" ? msg.deliveredBy : {};
      const senderId = msg.senderId || "";
      const myUid = window.LuminaFirebase.profile?.uid || "";

      const readEntries = Object.entries(seenMap)
        .filter(([uid, ts]) => uid && uid !== senderId && uid !== myUid && Number(ts) > 0)
        .map(([uid, ts]) => ({ uid, ts: Number(ts) }))
        .sort((a, b) => b.ts - a.ts);
      const readUidSet = new Set(readEntries.map((x) => x.uid));

      const deliveredEntries = Object.entries(deliveredMap)
        .filter(([uid, ts]) => uid && uid !== senderId && uid !== myUid && !readUidSet.has(uid) && Number(ts) > 0)
        .map(([uid, ts]) => ({ uid, ts: Number(ts) }))
        .sort((a, b) => b.ts - a.ts);

      const readCountEl = document.getElementById("msg-info-read-count");
      const delCountEl = document.getElementById("msg-info-delivered-count");
      if (readCountEl) readCountEl.textContent = String(readEntries.length);
      if (delCountEl) delCountEl.textContent = String(deliveredEntries.length);

      renderReceiptEntries(
        document.getElementById("msg-info-read-list"),
        readEntries,
        "No one has read this yet"
      );
      renderReceiptEntries(
        document.getElementById("msg-info-delivered-list"),
        deliveredEntries,
        readEntries.length > 0 ? "Everyone who received it has read it" : "Waiting for delivery..."
      );

      const legacyNote = document.getElementById("msg-info-legacy-note");
      if (legacyNote) {
        if (!readEntries.length && !deliveredEntries.length && (msg.seenAt || msg.deliveredAt)) {
          legacyNote.textContent = "This message was sent before per-member receipts were enabled.";
          legacyNote.classList.remove("hidden");
        } else {
          legacyNote.classList.add("hidden");
        }
      }

      // Lazy-fetch any missing member profiles so names/DPs populate accurately
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        const missingUids = [...readEntries, ...deliveredEntries]
          .map((e) => e.uid)
          .filter((uid) => !usersDirectory[uid]);
        if (missingUids.length) {
          Promise.all(missingUids.map(async (uid) => {
            try {
              const snap = await window.LuminaFirebase.db.ref(`users/${uid}`).once("value");
              if (snap.val()) usersDirectory[uid] = { ...snap.val(), uid };
            } catch {}
          })).then(() => {
            if (!document.getElementById("msg-info-modal")?.classList.contains("hidden")) {
              renderReceiptEntries(document.getElementById("msg-info-read-list"), readEntries, "No one has read this yet");
              renderReceiptEntries(document.getElementById("msg-info-delivered-list"), deliveredEntries, readEntries.length > 0 ? "Everyone who received it has read it" : "Waiting for delivery...");
            }
          });
        }
      }
    } else {
      groupSec?.classList.add("hidden");
      dmSec?.classList.remove("hidden");
      const otherUid = getOtherUserIdInDM(room);
      const dmSeenTs = (otherUid && msg.seenBy?.[otherUid]) || msg.seenAt || null;
      const dmDelTs = (otherUid && msg.deliveredBy?.[otherUid]) || msg.deliveredAt || null;
      document.getElementById("msg-info-sent").textContent = fmtLegacy(msg.ts);
      document.getElementById("msg-info-delivered").textContent = dmDelTs ? fmtLegacy(dmDelTs) : "Not delivered yet";
      document.getElementById("msg-info-seen").textContent = dmSeenTs ? fmtLegacy(dmSeenTs) : "Not read yet";
    }
  }

  function closeMessageInfoModal() {
    if (activeMsgInfoRef && activeMsgInfoCb) {
      try { activeMsgInfoRef.off("value", activeMsgInfoCb); } catch {}
    }
    activeMsgInfoRef = null;
    activeMsgInfoCb = null;
    document.getElementById("msg-info-modal")?.classList.add("hidden");
  }

  function openMessageInfoModal(msg) {
    closeMessageInfoModal();
    const roomId = activeRoomId;
    if (!msg || !roomId) return;
    populateMessageInfoUI(msg, roomId);
    document.getElementById("msg-info-modal")?.classList.remove("hidden");
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db && msg.id) {
      const ref = window.LuminaFirebase.db.ref(`messages/${roomId}/${msg.id}`);
      const cb = (snap) => {
        const val = snap.val();
        if (val) populateMessageInfoUI({ ...msg, ...val, id: msg.id }, roomId);
      };
      activeMsgInfoRef = ref;
      activeMsgInfoCb = cb;
      ref.on("value", cb, () => {});
    }
  }

  function openForwardModal(msg) {
    forwardMsg = msg;
    const listEl = document.getElementById("forward-rooms-list");
    const targets = Object.values(rooms).filter((r) => !deletedRooms[r.id]);
    listEl.innerHTML = targets.map((r) => {
      const disp = getRoomDisplayInfo(r);
      return `
        <div class="new-chat-user-row" data-fwd-room="${r.id}">
          <img src="${disp.dp}" alt="" />
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(disp.name)}</div>
            <div class="muted" style="font-size:0.74rem;">${r.type.toUpperCase()}</div>
          </div>
          <i class="fa-solid fa-paper-plane" style="color:var(--accent);"></i>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-fwd-room]").forEach((row) => {
      row.addEventListener("click", async () => {
        const targetRoomId = row.dataset.fwdRoom;
        document.getElementById("forward-modal").classList.add("hidden");
        const prevRoom = activeRoomId;
        activeRoomId = targetRoomId;
        await sendMessage({
          text: forwardMsg.text || "",
          isSticker: !!forwardMsg.isSticker,
          audioUrl: forwardMsg.audioUrl || null,
          audioType: forwardMsg.audioType || null,
          audioDuration: forwardMsg.audioDuration || null,
          attachmentUrl: forwardMsg.attachmentUrl || null,
          attachmentName: forwardMsg.attachmentName || null,
          attachmentType: forwardMsg.attachmentType || null,
          forwarded: true
        });
        activeRoomId = prevRoom;
        forwardMsg = null;
        window.LuminaToast?.(`Forwarded to ${getRoomDisplayInfo(rooms[targetRoomId]).name}!`);
      });
    });
    document.getElementById("forward-modal").classList.remove("hidden");
  }

  let pendingDeleteTarget = null;

  function openDeleteConfirmModal(roomId, msg) {
    if (!roomId || !msg) return;
    pendingDeleteTarget = { roomId, msg };
    const myUid = window.LuminaFirebase.profile?.uid;
    const canDeleteEveryone = !!(myUid && msg.senderId === myUid && !msg.deletedForEveryone);
    const btnEveryone = document.getElementById("btn-delete-for-everyone");
    if (btnEveryone) btnEveryone.classList.toggle("hidden", !canDeleteEveryone);
    document.getElementById("delete-msg-confirm-modal")?.classList.remove("hidden");
  }

  async function deleteMessage(roomId, msg, mode = "me") {
    const myProfile = window.LuminaFirebase.profile || {};
    const myUid = myProfile.uid;
    if (mode === "everyone" && myUid && msg.senderId === myUid) {
      const deleterName = myProfile.name || myProfile.username || msg.senderName || "User";
      const tombstone = {
        deletedForEveryone: true,
        deletedByUid: myUid,
        deletedByName: deleterName,
        deletedAt: Date.now(),
        text: "",
        attachmentUrl: null,
        attachmentName: null,
        attachmentType: null,
        audioUrl: null,
        audioType: null,
        audioDuration: null,
        stickerUrl: null,
        stickerType: null,
        album: null,
        isSticker: false,
        reactions: null,
        replyTo: null,
        forwarded: false
      };
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`messages/${roomId}/${msg.id}`).update(tombstone).catch(() => {});
      }
      if (Array.isArray(messagesByRoom[roomId])) {
        const idx = messagesByRoom[roomId].findIndex((x) => x.id === msg.id);
        if (idx >= 0) messagesByRoom[roomId][idx] = { ...messagesByRoom[roomId][idx], ...tombstone };
      }
      renderMessages(roomId, false);
      renderChatList();
      window.LuminaToast?.("Deleted for everyone");
    } else {
      hiddenMsgIds[msg.id] = true;
      localStorage.setItem(lsKey("lumina_hidden_msgs"), JSON.stringify(hiddenMsgIds));
      renderMessages(roomId, false);
      renderChatList();
      window.LuminaToast?.("Deleted for me");
    }
  }

  function startReplyTo(msg) {
    replyingTo = {
      id: msg.id,
      senderName: msg.senderName,
      text: (msg.text || (msg.audioUrl ? "Voice message" : msg.attachmentName || "Media")).slice(0, 80)
    };
    document.getElementById("reply-preview-sender").textContent = replyingTo.senderName;
    document.getElementById("reply-preview-text").textContent = replyingTo.text;
    document.getElementById("reply-preview-bar").classList.remove("hidden");
    document.getElementById("chat-message-input")?.focus();
  }

  function openChatPreviewMenu(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    contextRoomId = roomId;
    document.getElementById("cp-title").textContent = getRoomDisplayInfo(room).name;

    const myUid = window.LuminaFirebase.profile?.uid;
    const visibleMsgs = getVisibleMessages(roomId).slice(-5);
    const msgsBox = document.getElementById("cp-messages");
    msgsBox.innerHTML = visibleMsgs.length
      ? visibleMsgs.map((m) => `
          <div class="chat-preview-bubble ${m.senderId === myUid ? "mine" : ""}">
            <div style="font-size:0.7rem;opacity:0.75;font-weight:700;">${escapeHtml(m.senderName)}</div>
            <div>${escapeHtml(m.text || (m.audioUrl ? "🎤 Voice message" : m.attachmentName || "📎 Media"))}</div>
          </div>
        `).join("")
      : `<div class="muted" style="text-align:center;padding:18px;">No messages yet</div>`;

    const pinBtn = document.getElementById("cp-pin");
    if (pinBtn) {
      const isDefaultPin = DEFAULT_PINNED_ROOMS.includes(roomId);
      pinBtn.classList.toggle("hidden", isDefaultPin);
      if (!isDefaultPin) {
        const isPinned = pinnedRooms.includes(roomId);
        pinBtn.querySelector("span").textContent = isPinned ? "Unpin Chat" : "Pin Chat";
      }
    }
    document.querySelector("#cp-unread span").textContent = manualUnreadRooms[roomId] ? "Mark as Read" : "Mark as Unread";
    document.querySelector("#cp-archive span").textContent = archivedRooms[roomId] ? "Unarchive" : "Archive";
    document.querySelector("#cp-mute span").textContent = mutedRooms[roomId] ? "Unmute" : "Mute";
    const dMs = room.disappearMs || 0;
    document.querySelector("#cp-disappear span").textContent =
      dMs === 86400000 ? "Disappearing: 24h" : dMs === 604800000 ? "Disappearing: 7d" : "Disappearing: Off";

    const otherUid = getOtherUserIdInDM(room);
    const blockBtn = document.getElementById("cp-block");
    blockBtn.classList.toggle("hidden", !otherUid);
    if (otherUid) {
      document.querySelector("#cp-block span").textContent = blockedUsers[otherUid] ? "Unblock User" : "Block User";
    }

    document.getElementById("chat-preview-overlay").classList.remove("hidden");
  }

  function closeChatPreviewMenu() {
    contextRoomId = null;
    document.getElementById("chat-preview-overlay").classList.add("hidden");
  }

  function toggleMuteRoom(roomId) {
    mutedRooms[roomId] = !mutedRooms[roomId];
    localStorage.setItem(lsKey("lumina_muted_rooms"), JSON.stringify(mutedRooms));
    updateMuteIcon();
    window.LuminaToast?.(mutedRooms[roomId] ? "Chat muted (still notified on @mentions)" : "Chat unmuted");
  }

  async function cycleDisappearingMessages(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    const current = room.disappearMs || 0;
    const next = current === 0 ? 86400000 : current === 86400000 ? 604800000 : 0;
    room.disappearMs = next;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`rooms/${roomId}/disappearMs`).set(next).catch(() => {});
    }
    const label = next === 86400000 ? "24 hours" : next === 604800000 ? "7 days" : "Off";
    window.LuminaToast?.(`Disappearing messages set to: ${label}`);
    refreshActiveRoomHeader();
    if (activeRoomId === roomId) renderMessages(roomId, false);
  }

  function clearChatMessages(roomId) {
    clearedAtByRoom[roomId] = Date.now();
    localStorage.setItem(lsKey("lumina_cleared_at"), JSON.stringify(clearedAtByRoom));
    if (activeRoomId === roomId) renderMessages(roomId, false);
    renderChatList();
    window.LuminaToast?.("Chat cleared!");
  }

  function deleteChatRoom(roomId) {
    if (roomId === "lumina_edu_lk" || roomId === "lumina_note_sharing") {
      window.LuminaToast?.("Official Lumina channels can be archived or muted.");
      return;
    }
    deletedRooms[roomId] = true;
    localStorage.setItem(lsKey("lumina_deleted_rooms"), JSON.stringify(deletedRooms));
    if (activeRoomId === roomId) closeRoom();
    renderChatList();
    window.LuminaToast?.("Chat deleted from your list.");
  }

  async function toggleBlockUser(otherUid) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!myUid || !otherUid) return;
    const nextBlocked = !blockedUsers[otherUid];
    if (nextBlocked) blockedUsers[otherUid] = true;
    else delete blockedUsers[otherUid];

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`blocks/${myUid}/${otherUid}`).set(nextBlocked ? true : null).catch(() => {});
    }
    updateBlockedUI();
    window.LuminaToast?.(nextBlocked ? "User blocked." : "User unblocked.");
  }

  function renderNewChatUsersList() {
    const listEl = document.getElementById("new-chat-users-list");
    if (!listEl) return;
    const q = (document.getElementById("new-chat-user-search")?.value || "").toLowerCase();
    const myUid = window.LuminaFirebase.profile?.uid;
    const rawAll = Object.values(usersDirectory).filter((u) => u && u.uid !== myUid && u.uid !== "u_admin");
    const rawMy = rawAll.filter((u) => !!(myContacts && myContacts[u.uid]));

    const myCntEl = document.getElementById("nc-my-count");
    const allCntEl = document.getElementById("nc-all-count");
    if (myCntEl) myCntEl.textContent = String(rawMy.length);
    if (allCntEl) allCntEl.textContent = String(rawAll.length);

    const pool = activeNewChatTab === "my" ? rawMy : rawAll;
    const filtered = pool
      .filter((u) => {
        if (!q) return true;
        const cleanQ = q.replace(/^@/, "");
        const alias = (myContacts[u.uid]?.alias || "").toLowerCase();
        if (alias.includes(q)) return true;
        if (u.hidePhone && !alias) {
          return (u.username || "").toLowerCase().includes(cleanQ) || (u.name || "").toLowerCase().includes(q);
        }
        return (
          (u.name || "").toLowerCase().includes(q) ||
          (u.username || "").toLowerCase().includes(cleanQ) ||
          (!u.hidePhone && (u.phone || "").toLowerCase().includes(q)) ||
          (!u.hideEmail && (u.email || "").toLowerCase().includes(q))
        );
      })
      .sort((a, b) => getContactDisplayName(a.uid, a.name).localeCompare(getContactDisplayName(b.uid, b.name)));

    if (!filtered.length) {
      listEl.innerHTML = `<div class="muted" style="text-align:center;padding:18px;">${
        activeNewChatTab === "my"
          ? "No saved contacts yet. Open <strong>Contacts on Lumina</strong> to save friends!"
          : "No matching users found."
      }</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((u) => {
      const dispName = getContactDisplayName(u.uid, u.name || "Lumina Student");
      const isSaved = !!myContacts[u.uid];
      const isOnline = formatPresence(u.uid) === "Online";
      const subParts = [`@${u.username || "student"}`];
      if (!u.hidePhone && u.phone) subParts.push(u.phone);
      if (!u.hideEmail && u.email) subParts.push(u.email);
      if (u.batchYear) subParts.push(`${u.batchYear} A/L`);
      return `
        <div class="new-chat-user-row" data-start-dm="${u.uid}">
          <div class="new-chat-avatar-wrap">
            <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
            ${isOnline ? '<span class="online-dot-badge"></span>' : ""}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(dispName)}</div>
            <div class="muted" style="font-size:0.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(subParts.join(" • "))}</div>
          </div>
          <button type="button" class="nc-edit-contact-btn" data-edit-contact="${u.uid}" title="${isSaved ? "Edit Contact" : "Save Contact"}">
            <i class="fa-solid ${isSaved ? "fa-pen" : "fa-user-plus"}"></i>
          </button>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-edit-contact]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const target = usersDirectory[btn.dataset.editContact];
        if (target) openSaveContactModal(target);
      });
    });

    listEl.querySelectorAll("[data-start-dm]").forEach((row) => {
      row.addEventListener("click", () => {
        const target = usersDirectory[row.dataset.startDm];
        document.getElementById("new-chat-modal").classList.add("hidden");
        if (target) openOrCreateDM(target);
      });
    });
  }

  function getVisibleMessages(roomId) {
    const msgs = messagesByRoom[roomId] || [];
    const room = rooms[roomId];
    const myUid = window.LuminaFirebase.profile?.uid;
    const clearedAt = clearedAtByRoom[roomId] || 0;
    const disappearMs = room?.disappearMs || 0;
    const cutoff = disappearMs > 0 ? Date.now() - disappearMs : 0;

    let allowedSenders = null;
    if (room && isDmRoom(room, roomId) && myUid) {
      const otherUid = getOtherUserIdInDM(room);
      allowedSenders = new Set(otherUid ? [myUid, otherUid] : [myUid]);
    }

    return msgs.filter((m) =>
      !hiddenMsgIds[m.id] &&
      (m.ts || 0) > clearedAt &&
      (m.ts || 0) > cutoff &&
      (!allowedSenders || !m.senderId || allowedSenders.has(m.senderId))
    );
  }

  function getUnreadCount(roomId) {
    if (activeRoomId === roomId) return 0;
    const msgs = getVisibleMessages(roomId);
    const lastRead = lastReadByRoom[roomId] || 0;
    const myUid = window.LuminaFirebase.profile?.uid;
    const isGroupLike = rooms[roomId]?.type === "group" || rooms[roomId]?.type === "channel";
    const realUnread = msgs.filter((m) => {
      if (m.senderId === myUid || (m.ts || 0) <= lastRead) return false;
      const seenByMe = !!(myUid && m.seenBy && m.seenBy[myUid]);
      return isGroupLike ? !seenByMe : (!seenByMe && !m.seenAt);
    }).length;
    return manualUnreadRooms[roomId] ? Math.max(1, realUnread) : realUnread;
  }

  function markRoomAsRead(roomId) {
    const msgs = getVisibleMessages(roomId);
    const latestTs = msgs.length ? msgs[msgs.length - 1].ts : Date.now();
    lastReadByRoom[roomId] = Math.max(latestTs, Date.now());
    delete manualUnreadRooms[roomId];
    localStorage.setItem(lsKey("lumina_last_read"), JSON.stringify(lastReadByRoom));
    localStorage.setItem(lsKey("lumina_manual_unread"), JSON.stringify(manualUnreadRooms));

    const myUid = window.LuminaFirebase.profile?.uid;
    if (myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`userReadState/${myUid}/${roomId}`).set(lastReadByRoom[roomId]).catch(() => {});
    }
    if (myUid && shouldSendReadReceipts() && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const db = window.LuminaFirebase.db;
      const nowTs = Date.now();
      msgs.forEach((m) => {
        if (!m.senderId || m.senderId === myUid) return;
        const seenByMe = !!(m.seenBy && m.seenBy[myUid]);
        const deliveredByMe = !!(m.deliveredBy && m.deliveredBy[myUid]);
        if (!seenByMe || !deliveredByMe || !m.seenAt) {
          const upd = {};
          if (!deliveredByMe) upd[`deliveredBy/${myUid}`] = nowTs;
          if (!seenByMe) upd[`seenBy/${myUid}`] = nowTs;
          if (!m.deliveredAt) upd.deliveredAt = nowTs;
          if (!m.seenAt) upd.seenAt = nowTs;
          if (Object.keys(upd).length) {
            db.ref(`messages/${roomId}/${m.id}`).update(upd).catch(() => {});
          }
        }
      });
    }

    renderChatList();
    updateGlobalUnreadBadge();
  }

  function updateGlobalUnreadBadge() {
    const total = Object.keys(rooms)
      .filter((id) => !deletedRooms[id] && !archivedRooms[id])
      .reduce((sum, id) => sum + getUnreadCount(id), 0);
    const badge = document.getElementById("nav-unread-badge");
    if (!badge) return;
    badge.textContent = String(total);
    badge.classList.toggle("hidden", total === 0);
  }

  function renderChatList() {
    const container = document.getElementById("chat-list-container");
    if (!container) return;
    const q = (document.getElementById("chat-search-input")?.value || "").toLowerCase();

    const items = Object.values(rooms).filter((r) => {
      if (deletedRooms[r.id]) return false;
      const isArch = !!archivedRooms[r.id];
      if (currentFilter === "archived") return isArch;
      if (isArch) return false;
      const myUidFilter = window.LuminaFirebase.profile?.uid;
      const isDm = isDmRoom(r, r.id);
      if (currentFilter === "chats" && !isDm) return false;
      if (currentFilter === "channels" && r.type !== "channel") return false;
      if (currentFilter === "groups" && r.type !== "group") return false;
      if (currentFilter === "unread" && getUnreadCount(r.id) === 0) return false;
      // Never show empty DMs in chat list when user only viewed a contact/member
      if (isDm && r.id !== `dm_${myUidFilter}_self` && r.id !== activeRoomId) {
        if (getVisibleMessages(r.id).length === 0) return false;
      }
      const disp = getRoomDisplayInfo(r);
      if (q && !disp.name.toLowerCase().includes(q)) return false;
      return true;
    });

    items.sort((a, b) => {
      const pa = pinnedRooms.indexOf(a.id);
      const pb = pinnedRooms.indexOf(b.id);
      if (pa !== -1 || pb !== -1) {
        if (pa !== -1 && pb !== -1) return pa - pb;
        return pa !== -1 ? -1 : 1;
      }
      const da = DEFAULT_PINNED_ROOMS.indexOf(a.id);
      const db = DEFAULT_PINNED_ROOMS.indexOf(b.id);
      if (da !== -1 || db !== -1) {
        if (da !== -1 && db !== -1) return da - db;
        return da !== -1 ? -1 : 1;
      }
      const la = getVisibleMessages(a.id).slice(-1)[0]?.ts || 0;
      const lb = getVisibleMessages(b.id).slice(-1)[0]?.ts || 0;
      return lb - la;
    });

    if (!items.length) {
      container.innerHTML = `<div class="muted" style="text-align:center;padding:28px 14px;font-size:0.85rem;">No chats in this view.</div>`;
      updateGlobalUnreadBadge();
      return;
    }

    container.innerHTML = items.map((r) => {
      const disp = getRoomDisplayInfo(r);
      const msgs = getVisibleMessages(r.id);
      const last = msgs[msgs.length - 1];
      const unread = getUnreadCount(r.id);
      const timeStr = last ? new Date(last.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      const myUid = window.LuminaFirebase.profile?.uid;
      const sentTickHtml = (last && myUid && last.senderId === myUid) ? `<span class="chat-list-tick">${renderTickIcon(last)}</span>` : "";
      const isDeletedLast = !!last?.deletedForEveryone;
      const isGroupOrChannel = r.type === "group" || r.type === "channel";
      let senderPrefix = "";
      if (last && isGroupOrChannel && !isDeletedLast && last.type !== "system") {
        if (myUid && last.senderId === myUid) {
          senderPrefix = "You: ";
        } else if (last.senderId) {
          const sName = getContactDisplayName(last.senderId, last.senderName || "Member");
          senderPrefix = `${sName}: `;
        } else if (last.senderName) {
          senderPrefix = `${last.senderName}: `;
        }
      }
      const rawPreview = last ? (isDeletedLast ? `This Message Deleted By "${getDeletedByDisplayName(last)}"` : (last.text || (last.audioUrl ? "🎤 Voice message" : last.attachmentName ? `📎 ${last.attachmentName}` : "Media"))) : "Tap to start chatting";
      const preview = senderPrefix ? `${senderPrefix}${rawPreview}` : rawPreview;
      return `
        <div class="chat-item ${activeRoomId === r.id ? "active" : ""}" data-room-id="${r.id}">
          <img src="${disp.dp}" alt="${escapeHtml(disp.name)}" />
          <div class="chat-item-body">
            <div class="chat-item-top">
              <span class="chat-item-name">${escapeHtml(disp.name)} ${r.verified ? '<i class="fa-solid fa-circle-check" style="color:var(--accent);font-size:0.75rem;"></i>' : ""} ${mutedRooms[r.id] ? '<i class="fa-solid fa-bell-slash muted" style="font-size:0.72rem;"></i>' : ""}</span>
              <span class="chat-item-time">${(pinnedRooms.includes(r.id) || DEFAULT_PINNED_ROOMS.includes(r.id)) ? '<i class="fa-solid fa-thumbtack chat-pin-icon" title="Pinned"></i> ' : ""}${timeStr}</span>
            </div>
            <div class="chat-item-bottom">
              <span class="chat-item-preview ${isDeletedLast ? "deleted-preview" : ""}">${isDeletedLast ? "" : sentTickHtml}${escapeHtml(preview)}</span>
              ${unread > 0 ? `<span class="unread-pill">${unread}</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".chat-item").forEach((el) => {
      const roomId = el.dataset.roomId;
      let pressTimer = null;
      let didLongPress = false;

      let downX = 0, downY = 0;
      el.addEventListener("touchstart", (e) => {
        didLongPress = false;
        downX = e.touches?.[0]?.clientX || 0;
        downY = e.touches?.[0]?.clientY || 0;
        pressTimer = setTimeout(() => {
          didLongPress = true;
          try { navigator.vibrate?.(12); } catch {}
          openChatPreviewMenu(roomId);
        }, 440);
      }, { passive: true });
      el.addEventListener("touchmove", (e) => {
        const dx = Math.abs((e.touches?.[0]?.clientX || 0) - downX);
        const dy = Math.abs((e.touches?.[0]?.clientY || 0) - downY);
        if (dx > 8 || dy > 8) clearTimeout(pressTimer);
      }, { passive: true });
      el.addEventListener("touchend", () => clearTimeout(pressTimer));
      // Laptop / Desktop left-mouse-button hold to open chat popup
      el.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        didLongPress = false;
        downX = e.clientX;
        downY = e.clientY;
        pressTimer = setTimeout(() => {
          didLongPress = true;
          openChatPreviewMenu(roomId);
        }, 520);
      });
      el.addEventListener("mousemove", (e) => {
        if (!pressTimer) return;
        if (Math.abs(e.clientX - downX) > 8 || Math.abs(e.clientY - downY) > 8) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      });
      el.addEventListener("mouseup", () => { clearTimeout(pressTimer); pressTimer = null; });
      el.addEventListener("mouseleave", () => { clearTimeout(pressTimer); pressTimer = null; });
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openChatPreviewMenu(roomId);
      });
      el.addEventListener("click", () => {
        if (didLongPress) { didLongPress = false; return; }
        openRoom(roomId);
      });
    });

    updateGlobalUnreadBadge();
  }

  function stopAllChatMedia() {
    document.querySelectorAll("#chat-messages video, #sticker-grid video").forEach((v) => {
      try {
        v.muted = true;
        v.pause();
      } catch {}
    });
    if (activeAudioEl) {
      try { activeAudioEl.pause(); } catch {}
      if (activePlayBtn) activePlayBtn.innerHTML = `<i class="fa-solid fa-play"></i>`;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") stopAllChatMedia();
  });

  function getWallpaperStorageKey(roomId) {
    const uid = window.LuminaFirebase?.profile?.uid || "guest";
    return `lumina_chat_wp_${uid}_${roomId}`;
  }
  function getRoomWallpaper(roomId) {
    try { return localStorage.getItem(getWallpaperStorageKey(roomId)) || ""; } catch (_) { return ""; }
  }
  function saveRoomWallpaper(roomId, dataUrl) {
    try {
      if (dataUrl) localStorage.setItem(getWallpaperStorageKey(roomId), dataUrl);
      else localStorage.removeItem(getWallpaperStorageKey(roomId));
    } catch (_) {
      window.LuminaToast?.("Storage full — clearing older cached wallpaper...");
    }
  }
  function applyRoomWallpaper(roomId) {
    const scroller = document.getElementById("chat-messages-scroll");
    if (!scroller) return;
    const wp = getRoomWallpaper(roomId);
    if (wp) {
      scroller.style.setProperty("--chat-wp-url", `url("${wp}")`);
      scroller.classList.add("has-wallpaper");
    } else {
      scroller.style.removeProperty("--chat-wp-url");
      scroller.classList.remove("has-wallpaper");
    }
  }
  function openWallpaperActionSheet(roomId) {
    let sheet = document.getElementById("lumina-wp-sheet");
    if (sheet) sheet.remove();
    sheet = document.createElement("div");
    sheet.id = "lumina-wp-sheet";
    sheet.style.cssText = "position:fixed;inset:0;z-index:99990;background:rgba(2,6,18,0.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:flex-end;justify-content:center;padding:18px;";
    sheet.innerHTML = `
      <div style="width:100%;max-width:380px;background:rgba(15,23,42,0.92);border:1px solid rgba(255,255,255,0.16);border-radius:22px;padding:16px;box-shadow:0 20px 50px rgba(0,0,0,0.55);display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:14px;font-weight:700;color:#fff;text-align:center;margin-bottom:2px;">Chat Wallpaper</div>
        <button type="button" id="wp-change-btn" style="padding:12px;border-radius:14px;border:1px solid color-mix(in srgb, var(--accent, #38bdf8) 55%, transparent);background:color-mix(in srgb, var(--accent, #38bdf8) 18%, transparent);color:#fff;font-weight:600;cursor:pointer;">🖼️ Choose New Wallpaper</button>
        <button type="button" id="wp-reset-btn" style="padding:12px;border-radius:14px;border:1px solid rgba(248,113,113,0.4);background:rgba(239,68,68,0.15);color:#fca5a5;font-weight:600;cursor:pointer;">🗑️ Reset to Default</button>
        <button type="button" id="wp-cancel-btn" style="padding:11px;border-radius:14px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#cbd5e1;font-weight:600;cursor:pointer;">Cancel</button>
      </div>
    `;
    sheet.onclick = (ev) => { if (ev.target === sheet) sheet.remove(); };
    document.body.appendChild(sheet);
    document.getElementById("wp-change-btn").onclick = () => {
      sheet.remove();
      document.getElementById("chat-wallpaper-file")?.click();
    };
    document.getElementById("wp-reset-btn").onclick = () => {
      saveRoomWallpaper(roomId, "");
      applyRoomWallpaper(roomId);
      sheet.remove();
      window.LuminaToast?.("Chat wallpaper reset to default");
    };
    document.getElementById("wp-cancel-btn").onclick = () => sheet.remove();
  }

  function openRoom(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    stopAllChatMedia();
    activeRoomId = roomId;
    applyRoomWallpaper(roomId);
    delete deletedRooms[roomId];
    document.querySelector(".chat-layout")?.classList.add("room-open");
    document.body.classList.add("in-chat-room");
    document.getElementById("chat-empty-state").classList.add("hidden");
    document.getElementById("chat-active-shell").classList.remove("hidden");

    document.getElementById("active-room-verified").classList.toggle("hidden", !room.verified);

    const pinnedBar = document.getElementById("chat-pinned-bar");
    const desc = room.description || room.pinnedText;
    if (desc) {
      document.getElementById("chat-pinned-text").textContent = desc;
      pinnedBar.classList.remove("hidden");
    } else {
      pinnedBar.classList.add("hidden");
    }

    refreshActiveRoomHeader();
    updateMuteIcon();
    renderMessages(roomId, true);
    markRoomAsRead(roomId);
    window.LuminaApp?.updateBackButton?.();
  }

  function closeRoom() {
    stopAllChatMedia();
    document.querySelector(".chat-layout")?.classList.remove("room-open");
    document.body.classList.remove("in-chat-room");
    activeRoomId = null;
    window.LuminaApp?.updateBackButton?.();
  }

  function updateMuteIcon() {
    const btn = document.getElementById("chat-mute-btn");
    if (!btn || !activeRoomId) return;
    const isMuted = !!mutedRooms[activeRoomId];
    btn.innerHTML = isMuted ? `<i class="fa-solid fa-bell-slash"></i>` : `<i class="fa-solid fa-bell"></i>`;
  }

  function renderTickIcon(m, roomOverride = null) {
    const room = roomOverride || rooms[activeRoomId];
    if (room && room.type === "group" && room.members && typeof room.members === "object") {
      const otherMembers = Object.keys(room.members).filter((uid) => uid !== m.senderId && room.members[uid]);
      const seenCount = m.seenBy ? otherMembers.filter((uid) => !!m.seenBy[uid]).length : 0;
      const deliveredCount = m.deliveredBy
        ? otherMembers.filter((uid) => !!m.deliveredBy[uid] || !!m.seenBy?.[uid]).length
        : 0;
      if (otherMembers.length > 0 && seenCount >= otherMembers.length) {
        return '<i class="fa-solid fa-check-double" title="Seen by everyone" style="color:#38bdf8;"></i>';
      }
      if (deliveredCount > 0 || m.deliveredAt || m.seenAt) {
        return '<i class="fa-solid fa-check-double" title="Delivered" style="color:rgba(255,255,255,0.65);"></i>';
      }
      return '<i class="fa-solid fa-check" title="Sent" style="color:rgba(255,255,255,0.52);"></i>';
    }
    if (m.seenAt || (m.seenBy && Object.keys(m.seenBy).some((u) => u !== m.senderId))) {
      return '<i class="fa-solid fa-check-double" title="Seen" style="color:#38bdf8;"></i>';
    }
    if (m.deliveredAt || (m.deliveredBy && Object.keys(m.deliveredBy).some((u) => u !== m.senderId))) {
      return '<i class="fa-solid fa-check-double" title="Delivered" style="color:rgba(255,255,255,0.62);"></i>';
    }
    return '<i class="fa-solid fa-check" title="Sent" style="color:rgba(255,255,255,0.52);"></i>';
  }

  // ---- BULLETPROOF CUSTOM VOICE NOTE PLAYER (Fetches as Blob -> Zero iOS Safari Error!) ----
  function hydrateBlobVideos(container) {
    if (!container) return;
    container.querySelectorAll("video[data-blob-video]").forEach((vid) => {
      const url = vid.dataset.blobVideo;
      if (!url) return;
      const applySrc = (src) => {
        if (vid.src === src) return;
        vid.src = src;
        vid.load();
        if (vid.dataset.stkMaxPlays && !vid._stkLimitBound) {
          vid._stkLimitBound = true;
          vid._stkPlayCount = 0;
          vid.addEventListener("ended", () => {
            vid._stkPlayCount = (vid._stkPlayCount || 0) + 1;
            const maxP = Number(vid.dataset.stkMaxPlays) || 3;
            if (vid._stkPlayCount < maxP && document.body.classList.contains("in-chat-room")) {
              vid.currentTime = 0;
              vid.play().catch(() => {});
            } else {
              vid.pause();
            }
          });
        }
        if (vid.hasAttribute("autoplay")) {
          vid.muted = true;
          vid._stkPlayCount = 0;
          vid.play().catch(() => {});
        }
      };
      if (url.startsWith("blob:") || url.startsWith("data:")) {
        applySrc(url);
        return;
      }
      if (activeBlobCache[url]) {
        applySrc(activeBlobCache[url]);
        return;
      }
      fetch(url)
        .then((res) => (res.ok ? res.blob() : Promise.reject(new Error("fetch failed"))))
        .then((blob) => {
          const typed = blob.type && blob.type.startsWith("video/") ? blob : new Blob([blob], { type: "video/mp4" });
          const blobUrl = URL.createObjectURL(typed);
          activeBlobCache[url] = blobUrl;
          applySrc(blobUrl);
        })
        .catch(() => {
          applySrc(url + "#t=0.001");
        });
    });
  }

  async function playCustomVoiceNote(btn, url) {
    const barFill = btn.parentElement.querySelector(".vn-progress-fill");
    const timeLabel = btn.parentElement.querySelector(".vn-time");

    if (activePlayBtn === btn && activeAudioEl) {
      if (!activeAudioEl.paused) {
        activeAudioEl.pause();
        btn.innerHTML = `<i class="fa-solid fa-play"></i>`;
      } else {
        activeAudioEl.play().catch(() => {});
        btn.innerHTML = `<i class="fa-solid fa-pause"></i>`;
      }
      return;
    }

    if (activeAudioEl) {
      activeAudioEl.pause();
      if (activePlayBtn) activePlayBtn.innerHTML = `<i class="fa-solid fa-play"></i>`;
    }

    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
    try {
      let playSrc = url;
      if (!url.startsWith("data:") && !url.startsWith("blob:")) {
        if (!activeBlobCache[url]) {
          const res = await fetch(url);
          if (!res.ok) throw new Error("Fetch failed");
          const blob = await res.blob();
          activeBlobCache[url] = URL.createObjectURL(blob);
        }
        playSrc = activeBlobCache[url];
      }

      const audio = new Audio(playSrc);
      audio.playsInline = true;
      activeAudioEl = audio;
      activePlayBtn = btn;

      audio.addEventListener("timeupdate", () => {
        if (audio.duration && isFinite(audio.duration)) {
          const pct = (audio.currentTime / audio.duration) * 100;
          if (barFill) barFill.style.width = `${pct}%`;
          if (timeLabel) {
            const s = Math.floor(audio.currentTime);
            timeLabel.textContent = `0:${String(s).padStart(2, "0")}`;
          }
        }
      });
      audio.addEventListener("ended", () => {
        btn.innerHTML = `<i class="fa-solid fa-play"></i>`;
        if (barFill) barFill.style.width = "0%";
      });

      await audio.play();
      btn.innerHTML = `<i class="fa-solid fa-pause"></i>`;
    } catch {
      btn.innerHTML = `<i class="fa-solid fa-play"></i>`;
      window.LuminaToast?.("Could not play this older voice note. Record a new voice note to test!");
    }
  }

  function renderMessages(roomId, scrollInitial) {
    if (roomId !== activeRoomId) return;
    const listEl = document.getElementById("chat-messages-list");
    if (!listEl) return;
    const msgs = getVisibleMessages(roomId);
    const myUid = window.LuminaFirebase.profile?.uid;
    const lastRead = lastReadByRoom[roomId] || 0;
    const unreadCount = getUnreadCount(roomId);

    let unreadBannerInserted = false;
    const htmlParts = [];

    const curRoomObj = rooms[roomId] || {};
    const amRoomAdmin = isRoomAdmin(curRoomObj, window.LuminaFirebase.profile);
    const myJoinedAt = curRoomObj.memberJoinedAt && myUid ? Number(curRoomObj.memberJoinedAt[myUid] || 0) : 0;
    const myHistoryShared = !!(curRoomObj.historySharedWith && myUid && curRoomObj.historySharedWith[myUid]);

    msgs.forEach((m) => {
      if (myJoinedAt > 0 && !amRoomAdmin && !myHistoryShared && m.type !== "system" && (m.ts || 0) < (myJoinedAt - 2000)) {
        return;
      }
      if (m.type === "system") {
        const isJoinedEvent = m.subtype === "member_joined" && m.joinedUid;
        const alreadyShared = isJoinedEvent && !!(curRoomObj.historySharedWith && curRoomObj.historySharedWith[m.joinedUid]);
        const adminActionHtml = (isJoinedEvent && amRoomAdmin)
          ? (alreadyShared
              ? `<span class="sys-history-sent"><i class="fa-solid fa-check-double"></i> History sent</span>`
              : `<button type="button" class="sys-send-history-btn" data-share-history-uid="${escapeHtml(m.joinedUid)}" data-share-history-name="${escapeHtml(m.joinedName || "Member")}"><i class="fa-solid fa-clock-rotate-left"></i> Send message history</button>`)
          : "";
        htmlParts.push(`
          <div class="msg-system-wrap">
            <div class="msg-system-pill">
              <span>${escapeHtml(m.text || "System notice")}</span>
              ${adminActionHtml}
            </div>
          </div>
        `);
        return;
      }

      if (!unreadBannerInserted && unreadCount > 0 && (m.ts || 0) > lastRead && m.senderId !== myUid) {
        unreadBannerInserted = true;
        htmlParts.push(`<div class="unread-divider" id="unread-banner-anchor">You have Unread Messages (${unreadCount})</div>`);
      }

      const mine = m.senderId === myUid;
      const timeStr = new Date(m.ts || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (m.deletedForEveryone) {
        const deletedByName = getDeletedByDisplayName(m);
        htmlParts.push(`
          <div class="msg-row ${mine ? "mine" : ""}">
            ${!mine ? `<img class="msg-avatar" src="${m.senderDp || "./assets/lumina-logo.png"}" data-profile-uid="${m.senderId}" alt="" />` : ""}
            <div class="msg-bubble" data-msg-id="${m.id}">
              <div class="msg-deleted-tombstone"><i class="fa-solid fa-ban" style="font-size:0.78rem;opacity:0.75;"></i><span>This Message Deleted By &ldquo;${escapeHtml(deletedByName)}&rdquo;</span></div>
              <div class="msg-meta"><span>${timeStr}</span></div>
            </div>
          </div>
        `);
        return;
      }
      const formattedText = (m.isSticker && !m.stickerUrl)
        ? `<div class="sticker-msg">${escapeHtml(m.text)}</div>`
        : formatMessageWithMentions(m.text || "");
      const reactionsHtml = m.reactions
        ? `<div class="msg-reactions">${Object.entries(m.reactions).map(([em, c]) => `<span class="reaction-chip" data-react="${m.id}" data-emoji="${em}">${em} ${c}</span>`).join("")}</div>`
        : "";

      let mediaHtml = "";
      if (m.stickerUrl) {
        if (m.stickerType === "video") {
          mediaHtml = `
            <div class="media-sticker-wrap">
              <video data-blob-video="${m.stickerUrl}" data-stk-max-plays="3" autoplay muted playsinline webkit-playsinline preload="auto"></video>
              <button type="button" class="sticker-mute-btn" data-toggle-stk-mute="1" title="Unmute / Mute"><i class="fa-solid fa-volume-xmark"></i></button>
            </div>`;
        } else {
          mediaHtml = `
            <div class="media-sticker-wrap">
              <img src="${m.stickerUrl}" alt="Sticker" />
            </div>`;
        }
      } else if (Array.isArray(m.album) && m.album.length > 0) {
        const showTiles = m.album.slice(0, 4);
        const extra = m.album.length - 4;
        mediaHtml = `
          <div class="chat-album-grid">
            ${showTiles.map((it, idx) => `
              <div class="chat-album-tile" data-open-album-msg="${m.id}" data-album-idx="${idx}">
                <img src="${it.url}" alt="${escapeHtml(it.name || "Photo")}" />
                ${idx === 3 && extra > 0 ? `<div class="chat-album-more">+${extra}</div>` : ""}
              </div>
            `).join("")}
          </div>`;
      } else if (m.audioUrl) {
        const durStr = m.audioDuration ? `0:${String(Math.round(m.audioDuration)).padStart(2, "0")}` : "Voice";
        mediaHtml = `
          <div class="vn-custom-player">
            <button type="button" class="vn-play-btn" data-play-voice="${m.audioUrl}"><i class="fa-solid fa-play"></i></button>
            <div class="vn-track"><div class="vn-progress-fill"></div></div>
            <span class="vn-time">${durStr}</span>
          </div>`;
      } else if (m.attachmentUrl) {
        if (m.attachmentType?.startsWith("image/")) {
          mediaHtml = `<img src="${m.attachmentUrl}" class="clickable-zoom" data-open-photo-msg="${m.id}" style="max-width:240px;border-radius:12px;margin-top:6px;display:block;cursor:zoom-in;" />`;
        } else if (m.attachmentType?.startsWith("video/")) {
          mediaHtml = `
            <div style="margin-top:6px;position:relative;cursor:pointer;" data-open-video-msg="${m.id}">
              <video data-blob-video="${m.attachmentUrl}" muted playsinline webkit-playsinline preload="metadata" style="max-width:250px;max-height:260px;border-radius:12px;display:block;background:#000;"></video>
              <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;">
                <span style="width:46px;height:46px;border-radius:50%;background:rgba(0,0,0,0.58);color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.1rem;"><i class="fa-solid fa-play"></i></span>
              </div>
            </div>`;
        } else if (m.attachmentType?.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(m.attachmentName || "")) {
          mediaHtml = `
            <div class="chat-music-card">
              <div style="font-size:0.8rem;font-weight:700;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-music" style="color:var(--accent);"></i> <span style="word-break:break-word;">${escapeHtml(m.attachmentName || "Music")}</span></div>
              <div class="chat-music-player">
                <button type="button" class="vn-play-btn" data-play-voice="${m.attachmentUrl}"><i class="fa-solid fa-play"></i></button>
                <div class="vn-track"><div class="vn-progress-fill"></div></div>
                <span class="vn-time">0:00</span>
              </div>
              <button type="button" class="btn-glass sm" data-direct-save="${m.attachmentUrl}" data-save-name="${escapeHtml(m.attachmentName || "Lumina_Music.mp3")}" data-save-kind="music" style="font-size:0.74rem;padding:4px 10px;align-self:flex-start;"><i class="fa-solid fa-download"></i> Save Music</button>
            </div>`;
        } else if (m.attachmentType === "application/pdf" || (m.attachmentName || "").toLowerCase().endsWith(".pdf")) {
          mediaHtml = `
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              <button class="resource-btn" onclick="window.LuminaPDFViewer.open('${m.attachmentUrl}','${escapeHtml(m.attachmentName || "File.pdf")}')"><i class="fa-solid fa-file-pdf"></i> ${escapeHtml(m.attachmentName || "Open PDF")}</button>
              <button type="button" class="btn-glass sm" data-direct-save="${m.attachmentUrl}" data-save-name="${escapeHtml(m.attachmentName || "Document.pdf")}" data-save-kind="file" style="font-size:0.74rem;padding:6px 10px;"><i class="fa-solid fa-download"></i> Save</button>
            </div>`;
        } else {
          mediaHtml = `
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              <button type="button" class="resource-btn" data-direct-save="${m.attachmentUrl}" data-save-name="${escapeHtml(m.attachmentName || "File")}" data-save-kind="file"><i class="fa-solid fa-file-arrow-down"></i> ${escapeHtml(m.attachmentName || "Save File")}</button>
            </div>`;
        }
      }

      htmlParts.push(`
        <div class="msg-row ${mine ? "mine" : ""}">
          <span class="msg-swipe-reply-icon" aria-hidden="true"><i class="fa-solid fa-reply"></i></span>
          ${!mine ? `<img class="msg-avatar" src="${m.senderDp || "./assets/lumina-logo.png"}" data-profile-uid="${m.senderId}" alt="" />` : ""}
          <div class="msg-bubble" data-msg-id="${m.id}">
            ${m.forwarded ? '<div class="forwarded-tag"><i class="fa-solid fa-share"></i> Forwarded</div>' : ""}
            <div class="msg-sender" data-profile-uid="${m.senderId}">${escapeHtml(m.senderName || "Student")}</div>
            ${m.replyTo ? `<div class="msg-reply-quote"><strong>${escapeHtml(m.replyTo.senderName)}</strong><div>${escapeHtml(m.replyTo.text)}</div></div>` : ""}
            ${formattedText ? `<div class="msg-text">${formattedText}</div>` : ""}
            ${mediaHtml}
            ${reactionsHtml}
            <div class="msg-meta">
              <span>${timeStr}</span>
              ${mine ? renderTickIcon(m) : ""}
            </div>
          </div>
        </div>
      `);
    });

    const failedList = failedUploadsByRoom[roomId] || [];
    failedList.forEach((fu) => {
      const fTime = new Date(fu.ts || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const thumbHtml = fu.thumbUrl
        ? `<img src="${fu.thumbUrl}" style="max-width:190px;max-height:160px;object-fit:cover;border-radius:10px;display:block;margin-top:6px;opacity:0.75;" />`
        : `<div class="muted" style="font-size:0.82rem;margin-top:4px;"><i class="fa-solid fa-file-circle-exclamation" style="color:#ff453a;"></i> ${escapeHtml(fu.previewName || "Media")}</div>`;
      htmlParts.push(`
        <div class="msg-row mine">
          <div class="msg-bubble msg-failed-bubble">
            <div class="msg-sender">${escapeHtml(window.LuminaFirebase.profile?.name || "You")}</div>
            ${fu.caption ? `<div class="msg-text">${escapeHtml(fu.caption)}</div>` : ""}
            ${thumbHtml}
            <button type="button" class="msg-retry-btn" data-retry-upload="${fu.id}">
              <i class="fa-solid fa-rotate-right"></i> Unable to upload, Retry
            </button>
            <div class="msg-meta"><span>${fTime}</span> <i class="fa-solid fa-circle-exclamation" style="color:#ff453a;"></i></div>
          </div>
        </div>
      `);
    });

    listEl.innerHTML = htmlParts.join("");
    listEl.querySelectorAll("[data-retry-upload]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        retryFailedUpload(roomId, btn.dataset.retryUpload);
      });
    });

    listEl.querySelectorAll("[data-play-voice]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        playCustomVoiceNote(btn, btn.dataset.playVoice);
      });
    });
    listEl.querySelectorAll("[data-mention-handle]").forEach((el) => {
      el.addEventListener("click", (e) => { e.preventDefault(); openProfileByHandle(el.dataset.mentionHandle); });
    });
    listEl.querySelectorAll("[data-profile-uid]").forEach((el) => {
      el.addEventListener("click", () => openProfileByUid(el.dataset.profileUid));
    });
    listEl.querySelectorAll("[data-toggle-stk-mute]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const vid = btn.parentElement?.querySelector("video");
        if (!vid) return;
        vid.muted = !vid.muted;
        if (!vid.muted) {
          vid.volume = 1.0;
          vid._stkPlayCount = 0;
          if (vid.ended || vid.paused) {
            vid.currentTime = 0;
            vid.play().catch(() => {});
          }
        }
        btn.innerHTML = vid.muted
          ? '<i class="fa-solid fa-volume-xmark"></i>'
          : '<i class="fa-solid fa-volume-high"></i>';
      });
    });
    listEl.querySelectorAll("[data-fav-stk-url]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        saveFavoriteSticker(btn.dataset.favStkUrl, btn.dataset.favStkType || "image");
      });
    });
    listEl.querySelectorAll("[data-direct-save]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        window.LuminaDirectSave?.(btn.dataset.directSave, btn.dataset.saveName, btn.dataset.saveKind);
      });
    });
    const openMsgInLightbox = (msgObj, startIdx = 0) => {
      if (!msgObj) return;
      const items = Array.isArray(msgObj.album) && msgObj.album.length
        ? msgObj.album
        : [{ url: msgObj.attachmentUrl, name: msgObj.attachmentName || "Lumina_Photo.jpg" }];
      const isMine = msgObj.senderId === myUid;
      window.LuminaLightbox?.open({
        items,
        index: startIdx,
        caption: msgObj.text || "",
        canDeleteEveryone: isMine,
        onDeleteMe: () => {
          hiddenMsgIds[msgObj.id] = true;
          localStorage.setItem(lsKey("lumina_hidden_msgs"), JSON.stringify(hiddenMsgIds));
          renderMessages(roomId, false);
          renderChatList();
          window.LuminaToast?.("Deleted for me");
        },
        onDeleteEveryone: () => deleteMessage(roomId, msgObj, "everyone")
      });
    };
    listEl.querySelectorAll("[data-open-photo-msg]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const mObj = msgs.find((x) => x.id === el.dataset.openPhotoMsg);
        openMsgInLightbox(mObj, 0);
      });
    });
    listEl.querySelectorAll("[data-open-video-msg]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const mObj = msgs.find((x) => x.id === el.dataset.openVideoMsg);
        if (!mObj) return;
        const isMine = mObj.senderId === myUid;
        window.LuminaLightbox?.open({
          items: [{ url: mObj.attachmentUrl, blobUrl: activeBlobCache[mObj.attachmentUrl] || "", name: mObj.attachmentName || "Lumina_Video.mp4", type: mObj.attachmentType || "video/mp4" }],
          index: 0,
          caption: mObj.text || "",
          canDeleteEveryone: isMine,
          onDeleteMe: () => {
            hiddenMsgIds[mObj.id] = true;
            localStorage.setItem(lsKey("lumina_hidden_msgs"), JSON.stringify(hiddenMsgIds));
            renderMessages(roomId, false);
            renderChatList();
            window.LuminaToast?.("Deleted for me");
          },
          onDeleteEveryone: () => deleteMessage(roomId, mObj, "everyone")
        });
      });
    });
    hydrateBlobVideos(listEl);
    listEl.querySelectorAll("[data-open-album-msg]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const mObj = msgs.find((x) => x.id === el.dataset.openAlbumMsg);
        openMsgInLightbox(mObj, Number(el.dataset.albumIdx) || 0);
      });
    });
    listEl.querySelectorAll("[data-zoom-src]").forEach((el) => {
      el.addEventListener("click", () => window.LuminaLightbox?.open(el.dataset.zoomSrc));
    });

    listEl.querySelectorAll(".msg-bubble").forEach((el) => {
      const msgObj = msgs.find((x) => x.id === el.dataset.msgId);
      if (!msgObj) return;
      const rowEl = el.closest(".msg-row");
      const replyIcon = rowEl?.querySelector(".msg-swipe-reply-icon");

      let holdTimer = null;
      let startX = 0;
      let startY = 0;
      let gestureMode = ""; // "" | "vertical" | "right" | "left"
      let lastDx = 0;
      let vibratedRight = false;

      const resetSwipeVisual = () => {
        el.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "";
        if (replyIcon) {
          replyIcon.style.transition = "opacity 0.18s ease, transform 0.2s ease";
          replyIcon.style.opacity = "0";
          replyIcon.style.transform = "translateY(-50%) scale(0.55)";
          replyIcon.classList.remove("ready");
        }
        setTimeout(() => {
          el.style.transition = "";
          if (replyIcon) replyIcon.style.transition = "";
        }, 240);
      };

      el.addEventListener("touchstart", (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        gestureMode = "";
        lastDx = 0;
        vibratedRight = false;
        el.style.transition = "";
        holdTimer = setTimeout(() => openMsgContextMenu(msgObj), 420);
      }, { passive: true });

      el.addEventListener("touchmove", (e) => {
        if (e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - startX;
        const dy = Math.abs(e.touches[0].clientY - startY);
        if (Math.abs(dx) > 10 || dy > 10) clearTimeout(holdTimer);

        if (!gestureMode) {
          if (dy > 12 && dy >= Math.abs(dx)) {
            gestureMode = "vertical";
            return;
          }
          if (dx > 10 && dx > dy * 1.15 && !msgObj.deletedForEveryone) {
            gestureMode = "right";
          } else if (dx < -10 && Math.abs(dx) > dy * 1.15) {
            gestureMode = "left";
          }
        }
        if (gestureMode === "vertical") return;

        lastDx = dx;
        if (gestureMode === "right") {
          e.stopPropagation();
          const shift = Math.min(Math.max(dx * 0.78, 0), 72);
          el.style.transform = `translateX(${shift}px)`;
          const pct = Math.min(1, shift / 42);
          if (replyIcon) {
            replyIcon.style.opacity = String(pct);
            replyIcon.style.transform = `translateY(-50%) scale(${(0.55 + pct * 0.45).toFixed(2)})`;
            replyIcon.classList.toggle("ready", shift >= 42);
          }
          if (shift >= 42 && !vibratedRight) {
            vibratedRight = true;
            try { navigator.vibrate?.(12); } catch {}
          }
        } else if (gestureMode === "left") {
          const shift = Math.max(Math.min(dx * 0.78, 0), -64);
          el.style.transform = `translateX(${shift}px)`;
        }
      }, { passive: true });

      el.addEventListener("touchend", (e) => {
        clearTimeout(holdTimer);
        const dx = e.changedTouches[0].clientX - startX;
        const dy = Math.abs(e.changedTouches[0].clientY - startY);
        const mode = gestureMode;
        gestureMode = "";
        resetSwipeVisual();
        if (mode === "right" && dx >= 50 && dy < 48 && !msgObj.deletedForEveryone) {
          e.stopPropagation();
          startReplyTo(msgObj);
        } else if (mode === "left" && dx <= -50 && dy < 48) {
          openMessageInfoModal(msgObj);
        }
      });

      el.addEventListener("touchcancel", () => {
        clearTimeout(holdTimer);
        gestureMode = "";
        resetSwipeVisual();
      });

      // Laptop / Desktop left-mouse-button hold on message bubble to open toolbox
      let mDownX = 0, mDownY = 0, mHoldTimer = null;
      el.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        mDownX = e.clientX;
        mDownY = e.clientY;
        mHoldTimer = setTimeout(() => openMsgContextMenu(msgObj), 520);
      });
      el.addEventListener("mousemove", (e) => {
        if (!mHoldTimer) return;
        if (Math.abs(e.clientX - mDownX) > 8 || Math.abs(e.clientY - mDownY) > 8) {
          clearTimeout(mHoldTimer);
          mHoldTimer = null;
        }
      });
      el.addEventListener("mouseup", () => { clearTimeout(mHoldTimer); mHoldTimer = null; });
      el.addEventListener("mouseleave", () => { clearTimeout(mHoldTimer); mHoldTimer = null; });

      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openMsgContextMenu(msgObj);
      });
    });

    listEl.querySelectorAll("[data-share-history-uid]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const targetUid = btn.dataset.shareHistoryUid;
        const targetName = btn.dataset.shareHistoryName || "Member";
        if (!targetUid || !activeRoomId) return;
        btn.disabled = true;
        btn.textContent = "Sending...";
        if (!rooms[activeRoomId].historySharedWith) rooms[activeRoomId].historySharedWith = {};
        rooms[activeRoomId].historySharedWith[targetUid] = true;
        if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
          await window.LuminaFirebase.db.ref(`rooms/${activeRoomId}/historySharedWith/${targetUid}`).set(true).catch(() => {});
        }
        window.LuminaToast?.(`Message history sent to ${targetName}!`);
        renderMessages(activeRoomId, false);
      });
    });

    const scrollUnread = document.getElementById("scroll-unread-count");
    if (scrollUnread) {
      scrollUnread.textContent = String(unreadCount);
      scrollUnread.classList.toggle("hidden", unreadCount === 0);
    }

    if (scrollInitial) {
      const anchor = document.getElementById("unread-banner-anchor");
      if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "center" });
      else scrollToBottom(false);
    }
  }

  function formatMessageWithMentions(text) {
    if (!text) return "";
    const safe = escapeHtml(text);
    return safe.replace(/@([a-zA-Z0-9_]+)/g, (_, handle) => {
      return `<a href="#" class="mention-link" data-mention-handle="${handle}">@${handle}</a>`;
    });
  }

  function handleMentionInput(e) {
    const val = e.target.value;
    const caret = e.target.selectionStart || val.length;
    const before = val.slice(0, caret);
    const match = before.match(/@([a-zA-Z0-9_]*)$/);
    const popover = document.getElementById("mention-popover");

    if (!match || !activeRoomId) {
      popover.classList.add("hidden");
      mentionQueryStart = -1;
      return;
    }

    mentionQueryStart = caret - match[0].length;
    const query = match[1].toLowerCase();
    const room = rooms[activeRoomId];
    const myUid = window.LuminaFirebase.profile?.uid;
    let allowedUids = [];
    if (room) {
      if (isDmRoom(room, activeRoomId)) {
        const otherUid = getOtherUserIdInDM(room);
        if (otherUid && otherUid !== myUid) allowedUids = [otherUid];
      } else {
        const rawMembers = Array.isArray(room.members) ? room.members : Object.keys(room.members || {});
        allowedUids = rawMembers.filter((u) => u && u !== myUid && u !== "self");
      }
    }
    const candidates = allowedUids
      .map((uid) => usersDirectory[uid])
      .filter(Boolean)
      .filter((u) => (u.username || "").toLowerCase().includes(query) || (u.name || "").toLowerCase().includes(query));

    if (!candidates.length) {
      popover.classList.add("hidden");
      return;
    }

    const list = document.getElementById("mention-list");
    list.innerHTML = candidates.map((u) => `
      <div class="mention-option" data-pick-handle="${escapeHtml(u.username)}">
        <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
        <div>
          <div style="font-weight:700;font-size:0.86rem;">${escapeHtml(u.name)}</div>
          <div class="muted" style="font-size:0.75rem;">@${escapeHtml(u.username)}</div>
        </div>
      </div>
    `).join("");

    list.querySelectorAll(".mention-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const handle = opt.dataset.pickHandle;
        const input = document.getElementById("chat-message-input");
        const after = input.value.slice(caret);
        input.value = input.value.slice(0, mentionQueryStart) + `@${handle} ` + after;
        popover.classList.add("hidden");
        input.focus();
      });
    });

    popover.classList.remove("hidden");
  }

  function sendMessage(extraPayload = {}) {
    const payload = { ...extraPayload };
    const targetRoomId = payload._targetRoomId || activeRoomId;
    delete payload._targetRoomId;
    if (!targetRoomId) return;

    const room = rooms[targetRoomId];
    const me = window.LuminaFirebase.profile;
    if (!room || !me || !isUserAllowedInRoom(room, me.uid)) {
      window.LuminaToast?.("Cannot send message to this chat.");
      return;
    }

    const otherUid = getOtherUserIdInDM(room);
    if (isDmRoom(room, targetRoomId)) {
      const expectedDmId = otherUid ? getStrictDmRoomId(me.uid, otherUid) : `dm_${me.uid}_self`;
      if (targetRoomId !== expectedDmId) {
        window.LuminaToast?.("DM security check blocked cross-room send.");
        return;
      }
      if (otherUid && blockedUsers[otherUid]) {
        window.LuminaToast?.("Unblock this user to send a message.");
        return;
      }
    }

    const input = document.getElementById("chat-message-input");
    const text = payload.text !== undefined ? payload.text : (input?.value || "").trim();
    if (!text && !payload.attachmentUrl && !payload.audioUrl && !payload.stickerUrl && !(payload.album && payload.album.length)) return;

    const mentions = [...String(text).matchAll(/@([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
    const recipientOnline = otherUid ? !!(presenceMap[otherUid]?.online || usersDirectory[otherUid]?.online) : false;
    const isSelfChat = isDmRoom(room, targetRoomId) && !otherUid;

    const msg = {
      senderId: me.uid,
      senderName: me.name,
      senderDp: me.dp || "./assets/lumina-logo.png",
      text,
      mentions,
      replyTo: replyingTo || null,
      ts: Date.now(),
      deliveredAt: (recipientOnline || isSelfChat) ? Date.now() : null,
      seenAt: isSelfChat ? Date.now() : null,
      ...payload
    };

    if (payload.text === undefined && input) input.value = "";
    replyingTo = null;
    document.getElementById("reply-preview-bar")?.classList.add("hidden");
    document.getElementById("mention-popover")?.classList.add("hidden");

    // ZERO-DELAY OPTIMISTIC UI: render immediately in 0ms, sync to Firebase in background
    let msgId = "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    let pushRef = null;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      pushRef = window.LuminaFirebase.db.ref(`messages/${targetRoomId}`).push();
      msgId = pushRef.key;
    }

    messagesByRoom[targetRoomId] = messagesByRoom[targetRoomId] || [];
    messagesByRoom[targetRoomId].push({ ...msg, id: msgId, _optimistic: true });
    scheduleCacheSave();

    if (activeRoomId === targetRoomId) {
      renderMessages(targetRoomId, false);
      scrollToBottom(true);
    }
    renderChatList();

    if (pushRef) {
      pushRef.set(msg).catch(() => {
        window.LuminaToast?.("Message failed to sync. Check connection.");
      });
    }

    triggerChatPushNotification(targetRoomId, msg);
  }

  async function triggerChatPushNotification(roomId, msg) {
    const cfg = window.LuminaApp.getIntegrations();
    const disp = getRoomDisplayInfo(rooms[roomId]);
    if (cfg.backendUrl) {
      fetch(`${cfg.backendUrl.replace(/\/$/, "")}/api/v1/notify/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          roomName: disp.name,
          senderId: msg.senderId,
          senderName: msg.senderName,
          senderDp: msg.senderDp,
          text: msg.text || (msg.audioUrl ? "Voice message" : "Sent an attachment"),
          mentions: msg.mentions || [],
          bypassMuteForMentions: true
        })
      }).catch(() => {});
    }
  }

  function fmtSecTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function compressPhotoToStandard(file, maxDim = 1600, quality = 0.80) {
    return new Promise((resolve) => {
      try {
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          URL.revokeObjectURL(objUrl);
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (!blob) return resolve(file);
            const baseName = (file.name || "photo.jpg").replace(/\.[^.]+$/, "");
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          }, "image/jpeg", quality);
        };
        img.onerror = () => { URL.revokeObjectURL(objUrl); resolve(file); };
        img.src = objUrl;
      } catch {
        resolve(file);
      }
    });
  }

  function uploadFileToR2WithProgress(file, folder = "chat_media", opts = {}, onProgress = null, onProcessing = null) {
    const cfg = window.LuminaApp.getIntegrations();
    if (!cfg.backendUrl) {
      return Promise.reject(new Error("Backend URL not configured"));
    }
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder);
      if (opts.mode) fd.append("mode", opts.mode);
      if (typeof opts.startSec === "number" && !Number.isNaN(opts.startSec)) {
        fd.append("start_sec", String(opts.startSec));
      }
      if (typeof opts.endSec === "number" && !Number.isNaN(opts.endSec) && opts.endSec > (opts.startSec || 0)) {
        fd.append("end_sec", String(opts.endSec));
      }

      const xhr = new XMLHttpRequest();
      xhr.timeout = 14000;
      xhr.open("POST", `${cfg.backendUrl.replace(/\/$/, "")}/api/v1/upload/media`, true);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && typeof onProgress === "function") {
          const pct = Math.min(99, Math.max(0, Math.round((ev.loaded / ev.total) * 100)));
          onProgress(pct);
        }
      };
      xhr.upload.onload = () => {
        if (typeof onProcessing === "function") onProcessing();
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText || "{}");
            if (data.url) {
              if (typeof onProgress === "function") onProgress(100);
              return resolve(data.url);
            }
          } catch {}
        }
        reject(new Error(`Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error("Network connection error"));
      xhr.ontimeout = () => reject(new Error("Upload timed out"));
      xhr.send(fd);
    });
  }

  async function uploadFileToR2(fileOrObj, folder = "chat_media") {
    const actualFile = fileOrObj instanceof Blob ? fileOrObj : (fileOrObj?.file || fileOrObj);
    const presetDataUrl = !(fileOrObj instanceof Blob) ? fileOrObj?.dataUrl : null;
    if (!(actualFile instanceof Blob)) {
      if (presetDataUrl) return presetDataUrl;
      throw new Error("Invalid file selected");
    }
    try {
      return await uploadFileToR2WithProgress(actualFile, folder);
    } catch {
      if (presetDataUrl) return presetDataUrl;
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(actualFile);
      });
    }
  }

  function addFailedUploadBubble(roomId, item) {
    if (!roomId) return;
    failedUploadsByRoom[roomId] = failedUploadsByRoom[roomId] || [];
    let thumbUrl = null;
    try {
      const f0 = item.files?.[0];
      if (f0 && f0.type?.startsWith("image/")) thumbUrl = URL.createObjectURL(f0);
    } catch {}
    failedUploadsByRoom[roomId].push({
      id: "fail_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      ts: Date.now(),
      thumbUrl,
      ...item
    });
    if (activeRoomId === roomId) {
      renderMessages(roomId, false);
      scrollToBottom(true);
    }
  }

  async function retryFailedUpload(roomId, failId) {
    const list = failedUploadsByRoom[roomId] || [];
    const idx = list.findIndex((x) => x.id === failId);
    if (idx < 0) return;
    const item = list[idx];
    list.splice(idx, 1);
    renderMessages(roomId, false);
    if (item.kind === "video_sticker" || item.kind === "photo_sticker") {
      await createAndSendSticker(item.files[0], item.kind === "video_sticker", item.startSec, item.endSec, roomId);
    } else {
      await uploadAndSendMediaFiles(item.files, item.caption || "", {
        quality: item.quality || "high",
        startSec: item.startSec,
        endSec: item.endSec,
        targetRoomId: roomId
      });
    }
  }

  let composerItems = []; // [{ file, kind, objUrl, imgEl, cropIdx, texts: [{text,color,x,y}], stickers: [{emoji,x,y}], trimStart, trimEnd, duration }]
  let composerActiveIdx = 0;
  const CROP_RATIOS = [
    { label: "Original", ratio: null },
    { label: "1:1 Square", ratio: 1 },
    { label: "4:5 Portrait", ratio: 4 / 5 },
    { label: "16:9 Wide", ratio: 16 / 9 }
  ];

  function cleanupTrimPreview() {
    const vid = document.getElementById("mc-trim-video");
    if (vid) {
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
    }
    composerItems.forEach((it) => {
      if (it.objUrl) { try { URL.revokeObjectURL(it.objUrl); } catch {} }
    });
    composerItems = [];
    composerActiveIdx = 0;
    if (pendingTrimObjectUrl) {
      try { URL.revokeObjectURL(pendingTrimObjectUrl); } catch {}
      pendingTrimObjectUrl = null;
    }
  }

  function updateWaTrimUI() {
    const item = composerItems[composerActiveIdx];
    if (!item || item.kind !== "video") return;
    const dur = Math.max(0.1, item.duration || 1);
    const leftPct = Math.max(0, Math.min(95, (item.trimStart / dur) * 100));
    const rightPct = Math.max(0, Math.min(95, ((dur - item.trimEnd) / dur) * 100));
    const maskL = document.getElementById("wa-trim-mask-left");
    const maskR = document.getElementById("wa-trim-mask-right");
    const win = document.getElementById("wa-trim-window");
    if (maskL) maskL.style.width = `${leftPct}%`;
    if (maskR) maskR.style.width = `${rightPct}%`;
    if (win) { win.style.left = `${leftPct}%`; win.style.right = `${rightPct}%`; }

    const selDur = Math.max(0.5, item.trimEnd - item.trimStart);
    const estMb = ((item.file.size * (selDur / dur)) / (1024 * 1024)).toFixed(1);
    const pill = document.getElementById("wa-trim-info-pill");
    if (pill) pill.textContent = `${fmtSecTime(selDur)} • ${estMb} MB`;
  }

  function extractFilmstripFrames(videoUrl, duration) {
    const framesEl = document.getElementById("wa-trim-frames");
    if (!framesEl) return;
    framesEl.innerHTML = "";
    const count = 8;
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = videoUrl;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 64;
    const ctx = c.getContext("2d");
    let idx = 0;

    const captureNext = () => {
      if (idx >= count || !composerItems.length) {
        v.removeAttribute("src");
        v.load();
        return;
      }
      const t = Math.min(Math.max(0.05, (duration * idx) / count), Math.max(0.1, duration - 0.1));
      v.currentTime = t;
    };
    v.onseeked = () => {
      try {
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const img = document.createElement("img");
        img.src = c.toDataURL("image/jpeg", 0.55);
        framesEl.appendChild(img);
      } catch {}
      idx++;
      captureNext();
    };
    v.onloadeddata = () => captureNext();
  }

  function drawPhotoEditorCanvas(item) {
    const canvas = document.getElementById("wa-mc-photo-canvas");
    if (!canvas || !item || !item.imgEl) return;
    const img = item.imgEl;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const ratio = CROP_RATIOS[item.cropIdx || 0]?.ratio || null;

    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (ratio) {
      if (iw / ih > ratio) {
        sw = ih * ratio;
        sx = (iw - sw) / 2;
      } else {
        sh = iw / ratio;
        sy = (ih - sh) / 2;
      }
    }

    const maxPreview = 900;
    let cw = sw, ch = sh;
    if (cw > maxPreview || ch > maxPreview) {
      if (cw >= ch) { ch = Math.round((ch * maxPreview) / cw); cw = maxPreview; }
      else { cw = Math.round((cw * maxPreview) / ch); ch = maxPreview; }
    }
    canvas.width = Math.max(1, Math.round(cw));
    canvas.height = Math.max(1, Math.round(ch));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    // Render draggable DOM overlays synced to this photo
    renderComposerOverlays(item);
  }

  function renderComposerOverlays(item) {
    const layer = document.getElementById("wa-mc-overlay-layer");
    if (!layer) return;
    layer.innerHTML = "";
    if (!item || item.kind !== "image") return;

    const makeDraggable = (el, obj) => {
      let dragging = false;
      const moveAt = (clientX, clientY) => {
        const rect = layer.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        obj.x = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width));
        obj.y = Math.max(0.08, Math.min(0.92, (clientY - rect.top) / rect.height));
        el.style.left = `${obj.x * 100}%`;
        el.style.top = `${obj.y * 100}%`;
      };
      el.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        dragging = true;
        el.setPointerCapture?.(e.pointerId);
      });
      el.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        moveAt(e.clientX, e.clientY);
      });
      el.addEventListener("pointerup", () => { dragging = false; });
    };

    (item.texts || []).forEach((t) => {
      const el = document.createElement("div");
      el.className = "wa-drag-overlay-item";
      el.style.left = `${t.x * 100}%`;
      el.style.top = `${t.y * 100}%`;
      el.style.color = t.color || "#ffffff";
      el.style.fontSize = "1.35rem";
      el.textContent = t.text;
      makeDraggable(el, t);
      layer.appendChild(el);
    });

    (item.stickers || []).forEach((st) => {
      const el = document.createElement("div");
      el.className = "wa-drag-overlay-item";
      el.style.left = `${st.x * 100}%`;
      el.style.top = `${st.y * 100}%`;
      el.style.fontSize = "2.6rem";
      el.textContent = st.emoji;
      makeDraggable(el, st);
      layer.appendChild(el);
    });
  }

  function bakeEditedPhotoFile(item, quality = "high") {
    const hasEdits = (item.cropIdx || 0) > 0 || (item.texts && item.texts.length > 0) || (item.stickers && item.stickers.length > 0);
    if (!hasEdits) {
      return quality === "standard" ? compressPhotoToStandard(item.file) : Promise.resolve(item.file);
    }
    return new Promise((resolve) => {
      const img = item.imgEl;
      if (!img) return resolve(item.file);
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const ratio = CROP_RATIOS[item.cropIdx || 0]?.ratio || null;
      let sx = 0, sy = 0, sw = iw, sh = ih;
      if (ratio) {
        if (iw / ih > ratio) { sw = ih * ratio; sx = (iw - sw) / 2; }
        else { sh = iw / ratio; sy = (ih - sh) / 2; }
      }
      let outW = sw, outH = sh;
      if (quality === "standard") {
        const maxDim = 1600;
        if (outW > maxDim || outH > maxDim) {
          if (outW >= outH) { outH = Math.round((outH * maxDim) / outW); outW = maxDim; }
          else { outW = Math.round((outW * maxDim) / outH); outH = maxDim; }
        }
      }
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(outW));
      c.height = Math.max(1, Math.round(outH));
      const ctx = c.getContext("2d");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const textPx = Math.max(24, Math.round(c.width * 0.065));
      (item.texts || []).forEach((t) => {
        ctx.font = `800 ${textPx}px system-ui, -apple-system, sans-serif`;
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = Math.round(textPx * 0.25);
        ctx.fillStyle = t.color || "#ffffff";
        ctx.fillText(t.text, t.x * c.width, t.y * c.height);
      });
      const stkPx = Math.max(44, Math.round(c.width * 0.13));
      (item.stickers || []).forEach((st) => {
        ctx.shadowBlur = 0;
        ctx.font = `${stkPx}px system-ui, apple color emoji, segoe ui emoji, sans-serif`;
        ctx.fillText(st.emoji, st.x * c.width, st.y * c.height);
      });

      const q = quality === "high" ? 0.95 : 0.80;
      c.toBlob((blob) => {
        if (!blob) return resolve(item.file);
        const baseName = (item.file.name || "photo").replace(/\.[^.]+$/, "");
        resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
      }, "image/jpeg", q);
    });
  }

  function renderComposerActiveItem() {
    const item = composerItems[composerActiveIdx];
    if (!item) return;

    const photoCanvas = document.getElementById("wa-mc-photo-canvas");
    const vidWrap = document.getElementById("wa-mc-video-wrap");
    const vidEl = document.getElementById("mc-trim-video");
    const docCard = document.getElementById("wa-mc-doc-card");
    const trimWrap = document.getElementById("wa-trim-wrap");
    const cropBtn = document.getElementById("wa-mc-crop-btn");
    const stkBtn = document.getElementById("wa-mc-sticker-btn");
    const txtBtn = document.getElementById("wa-mc-text-btn");
    const undoBtn = document.getElementById("wa-mc-undo-btn");
    const playBtn = document.getElementById("wa-mc-play-btn");
    const stickerBadge = document.getElementById("wa-trim-sticker-badge");

    document.getElementById("wa-text-editor-bar")?.classList.add("hidden");
    document.getElementById("wa-sticker-picker-bar")?.classList.add("hidden");

    if (item.kind === "image") {
      vidWrap?.classList.add("hidden");
      if (vidEl) vidEl.pause();
      docCard?.classList.add("hidden");
      trimWrap?.classList.add("hidden");
      photoCanvas?.classList.remove("hidden");
      cropBtn?.classList.remove("hidden");
      stkBtn?.classList.remove("hidden");
      txtBtn?.classList.remove("hidden");
      undoBtn?.classList.remove("hidden");

      if (!item.imgEl) {
        const img = new Image();
        img.onload = () => {
          item.imgEl = img;
          drawPhotoEditorCanvas(item);
        };
        img.src = item.objUrl;
      } else {
        drawPhotoEditorCanvas(item);
      }
    } else if (item.kind === "video") {
      photoCanvas?.classList.add("hidden");
      docCard?.classList.add("hidden");
      cropBtn?.classList.add("hidden");
      stkBtn?.classList.add("hidden");
      txtBtn?.classList.add("hidden");
      undoBtn?.classList.add("hidden");
      document.getElementById("wa-mc-overlay-layer").innerHTML = "";
      vidWrap?.classList.remove("hidden");
      trimWrap?.classList.remove("hidden");
      stickerBadge?.classList.toggle("hidden", pendingMediaMode !== "sticker");

      if (vidEl) {
        vidEl.pause();
        vidEl.src = item.objUrl;
        vidEl.muted = false;
        if (playBtn) playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
        vidEl.onloadedmetadata = () => {
          const dur = Number.isFinite(vidEl.duration) && vidEl.duration > 0 ? vidEl.duration : 10;
          if (!item.duration) {
            item.duration = dur;
            item.trimStart = 0;
            item.trimEnd = dur;
          }
          updateWaTrimUI();
          extractFilmstripFrames(item.objUrl, dur);
        };
        vidEl.ontimeupdate = () => {
          if (item.trimEnd > 0 && vidEl.currentTime >= item.trimEnd) {
            vidEl.pause();
            vidEl.currentTime = item.trimStart || 0;
            if (playBtn) playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
          }
        };
      }
    } else {
      photoCanvas?.classList.add("hidden");
      vidWrap?.classList.add("hidden");
      trimWrap?.classList.add("hidden");
      cropBtn?.classList.add("hidden");
      stkBtn?.classList.add("hidden");
      txtBtn?.classList.add("hidden");
      undoBtn?.classList.add("hidden");
      document.getElementById("wa-mc-overlay-layer").innerHTML = "";
      if (docCard) {
        const isAud = item.file.type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|aac)$/i.test(item.file.name || "");
        const icon = isAud ? "fa-music" : "fa-file-lines";
        const mb = (item.file.size / (1024 * 1024)).toFixed(2);
        docCard.innerHTML = `<i class="fa-solid ${icon}" style="font-size:2.4rem;color:#25d366;display:block;margin-bottom:10px;"></i><div style="font-weight:700;font-size:0.95rem;word-break:break-word;">${escapeHtml(item.file.name)}</div><div class="muted" style="font-size:0.8rem;margin-top:4px;">${mb} MB • Lossless Original</div>`;
        docCard.classList.remove("hidden");
      }
    }

    // Highlight active thumbnail in album strip
    document.querySelectorAll(".wa-album-thumb").forEach((el, i) => {
      el.classList.toggle("active", i === composerActiveIdx);
    });
  }

  function bindMediaCaptionModal() {
    if (window._luminaMediaCapBound) return;
    window._luminaMediaCapBound = true;

    const updateQualityBadge = () => {
      const hdBtn = document.getElementById("wa-mc-hd-btn");
      const qLab = document.getElementById("wa-mc-quality-label");
      const isHigh = pendingMediaQuality === "high";
      hdBtn?.classList.toggle("active", isHigh);
      if (qLab) {
        if (pendingMediaMode === "sticker") {
          qLab.textContent = "Video Sticker (Fast H.264 + Sound)";
        } else if (composerItems.length > 1) {
          qLab.textContent = isHigh ? `Album: High Quality (Original) • ${composerItems.length} items` : `Album: Standard Quality • ${composerItems.length} items`;
        } else {
          qLab.textContent = isHigh ? "High Quality (Original)" : "Standard Quality";
        }
      }
    };

    document.getElementById("wa-mc-hd-btn")?.addEventListener("click", () => {
      pendingMediaQuality = pendingMediaQuality === "high" ? "standard" : "high";
      updateQualityBadge();
      window.LuminaToast?.(pendingMediaQuality === "high" ? "High Quality (Original) selected for all media" : "Standard Quality selected");
    });

    document.getElementById("wa-mc-crop-btn")?.addEventListener("click", () => {
      const item = composerItems[composerActiveIdx];
      if (!item || item.kind !== "image") return;
      item.cropIdx = ((item.cropIdx || 0) + 1) % CROP_RATIOS.length;
      drawPhotoEditorCanvas(item);
      window.LuminaToast?.(`Crop: ${CROP_RATIOS[item.cropIdx].label}`);
    });

    document.getElementById("wa-mc-text-btn")?.addEventListener("click", () => {
      document.getElementById("wa-sticker-picker-bar")?.classList.add("hidden");
      const bar = document.getElementById("wa-text-editor-bar");
      bar?.classList.toggle("hidden");
      if (bar && !bar.classList.contains("hidden")) document.getElementById("wa-text-input")?.focus();
    });

    document.getElementById("wa-text-add-cancel")?.addEventListener("click", () => {
      document.getElementById("wa-text-editor-bar")?.classList.add("hidden");
    });

    document.getElementById("wa-text-add-confirm")?.addEventListener("click", () => {
      const item = composerItems[composerActiveIdx];
      const txt = (document.getElementById("wa-text-input")?.value || "").trim();
      const color = document.getElementById("wa-text-color")?.value || "#ffffff";
      document.getElementById("wa-text-editor-bar")?.classList.add("hidden");
      if (!item || item.kind !== "image" || !txt) return;
      document.getElementById("wa-text-input").value = "";
      item.texts = item.texts || [];
      item.texts.push({ text: txt, color, x: 0.5, y: 0.5 });
      renderComposerOverlays(item);
    });

    document.getElementById("wa-mc-sticker-btn")?.addEventListener("click", () => {
      document.getElementById("wa-text-editor-bar")?.classList.add("hidden");
      const bar = document.getElementById("wa-sticker-picker-bar");
      if (!bar) return;
      if (bar.classList.contains("hidden")) {
        bar.innerHTML = STICKERS.map((em) => `<button type="button" class="sticker-btn" data-add-photo-stk="${em}" style="font-size:1.45rem;padding:4px;">${em}</button>`).join("");
        bar.querySelectorAll("[data-add-photo-stk]").forEach((b) => {
          b.addEventListener("click", () => {
            const item = composerItems[composerActiveIdx];
            bar.classList.add("hidden");
            if (!item || item.kind !== "image") return;
            item.stickers = item.stickers || [];
            item.stickers.push({ emoji: b.dataset.addPhotoStk, x: 0.5, y: 0.5 });
            renderComposerOverlays(item);
          });
        });
        bar.classList.remove("hidden");
      } else {
        bar.classList.add("hidden");
      }
    });

    document.getElementById("wa-mc-undo-btn")?.addEventListener("click", () => {
      const item = composerItems[composerActiveIdx];
      if (!item || item.kind !== "image") return;
      item.cropIdx = 0;
      item.texts = [];
      item.stickers = [];
      drawPhotoEditorCanvas(item);
      window.LuminaToast?.("Edits reset for this photo");
    });

    // Video preview play/pause & mute
    document.getElementById("wa-mc-play-btn")?.addEventListener("click", () => {
      const vid = document.getElementById("mc-trim-video");
      const btn = document.getElementById("wa-mc-play-btn");
      const item = composerItems[composerActiveIdx];
      if (!vid || !item) return;
      if (vid.paused) {
        if (vid.currentTime < (item.trimStart || 0) || vid.currentTime >= (item.trimEnd || vid.duration)) {
          vid.currentTime = item.trimStart || 0;
        }
        vid.play().catch(() => {});
        if (btn) btn.innerHTML = '<i class="fa-solid fa-pause"></i>';
      } else {
        vid.pause();
        if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i>';
      }
    });

    document.getElementById("wa-trim-mute-btn")?.addEventListener("click", (e) => {
      const vid = document.getElementById("mc-trim-video");
      if (!vid) return;
      vid.muted = !vid.muted;
      e.currentTarget.innerHTML = vid.muted
        ? '<i class="fa-solid fa-volume-xmark"></i>'
        : '<i class="fa-solid fa-volume-high"></i>';
    });

    // WhatsApp Yellow Filmstrip Drag Handles
    const track = document.getElementById("wa-trim-track");
    const bindTrimHandle = (handleId, side) => {
      const h = document.getElementById(handleId);
      if (!h || !track) return;
      let dragging = false;
      h.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        dragging = true;
        h.setPointerCapture?.(e.pointerId);
      });
      h.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const item = composerItems[composerActiveIdx];
        if (!item || item.kind !== "video" || !item.duration) return;
        const rect = track.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const t = frac * item.duration;
        const vid = document.getElementById("mc-trim-video");
        if (side === "left") {
          item.trimStart = Math.max(0, Math.min(t, item.trimEnd - 0.5));
          if (vid) vid.currentTime = item.trimStart;
        } else {
          item.trimEnd = Math.min(item.duration, Math.max(t, item.trimStart + 0.5));
          if (vid) vid.currentTime = item.trimEnd;
        }
        updateWaTrimUI();
      });
      h.addEventListener("pointerup", () => { dragging = false; });
    };
    bindTrimHandle("wa-trim-handle-left", "left");
    bindTrimHandle("wa-trim-handle-right", "right");

    document.getElementById("close-media-caption-modal")?.addEventListener("click", () => {
      cleanupTrimPreview();
      pendingMediaFiles = [];
      document.getElementById("media-caption-modal")?.classList.add("hidden");
    });

    document.getElementById("mc-send-btn")?.addEventListener("click", async () => {
      const caption = (document.getElementById("mc-caption-input")?.value || "").trim();
      const mode = pendingMediaMode;
      const quality = pendingMediaQuality;
      const lockedRoomId = activeRoomId;
      const itemsSnapshot = [...composerItems];
      document.getElementById("media-caption-modal")?.classList.add("hidden");

      if (!itemsSnapshot.length || !lockedRoomId) {
        cleanupTrimPreview();
        return;
      }

      if (mode === "sticker") {
        const it = itemsSnapshot[0];
        const isTrimmed = it.duration > 0 && (it.trimStart > 0.1 || it.trimEnd < it.duration - 0.1);
        const startSec = isTrimmed ? it.trimStart : 0;
        const endSec = isTrimmed ? it.trimEnd : it.duration || null;
        const fileToSend = it.file;
        cleanupTrimPreview();
        createAndSendSticker(fileToSend, true, startSec, endSec, lockedRoomId);
        return;
      }

      // Bake per-item photo edits (each photo keeps its own crop/text/stickers; global quality applies to ALL!)
      const finalFiles = [];
      let singleStart = null;
      let singleEnd = null;
      for (let i = 0; i < itemsSnapshot.length; i++) {
        const it = itemsSnapshot[i];
        if (it.kind === "image") {
          finalFiles.push(await bakeEditedPhotoFile(it, quality));
        } else {
          finalFiles.push(it.file);
          if (itemsSnapshot.length === 1 && it.kind === "video" && it.duration > 0) {
            if (it.trimStart > 0.2 || it.trimEnd < it.duration - 0.2) {
              singleStart = it.trimStart;
              singleEnd = it.trimEnd;
            }
          }
        }
      }
      cleanupTrimPreview();
      uploadAndSendMediaFiles(finalFiles, caption, {
        quality,
        startSec: singleStart,
        endSec: singleEnd,
        targetRoomId: lockedRoomId,
        alreadyProcessedImages: true
      });
    });

    window._luminaUpdateComposerQualityBadge = updateQualityBadge;
  }

  function openMediaCaptionModal(files, mode = "media") {
    bindMediaCaptionModal();
    cleanupTrimPreview();
    pendingMediaFiles = files;
    pendingMediaMode = mode;
    pendingMediaQuality = "high";

    const isVideoFile = (f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name || "");
    const isImageFile = (f) => f.type.startsWith("image/");

    composerItems = files.map((f) => ({
      file: f,
      kind: isImageFile(f) ? "image" : (isVideoFile(f) ? "video" : "other"),
      objUrl: URL.createObjectURL(f),
      imgEl: null,
      cropIdx: 0,
      texts: [],
      stickers: [],
      trimStart: 0,
      trimEnd: 0,
      duration: 0
    }));
    composerActiveIdx = 0;

    const capInput = document.getElementById("mc-caption-input");
    const capWrap = document.getElementById("mc-caption-wrap");
    const hdBtn = document.getElementById("wa-mc-hd-btn");
    const strip = document.getElementById("wa-album-strip");

    if (capInput) capInput.value = "";
    capWrap?.classList.toggle("hidden", mode === "sticker");

    const hasPhotoOrVideo = composerItems.some((it) => it.kind === "image" || it.kind === "video");
    hdBtn?.classList.toggle("hidden", mode === "sticker" || !hasPhotoOrVideo);

    if (strip) {
      if (composerItems.length > 1) {
        strip.innerHTML = composerItems.map((it, idx) => `
          <div class="wa-album-thumb ${idx === 0 ? "active" : ""}" data-composer-idx="${idx}">
            ${it.kind === "image"
              ? `<img src="${it.objUrl}" alt="" />`
              : (it.kind === "video"
                ? `<video src="${it.objUrl}#t=0.001" muted playsinline></video>`
                : `<i class="fa-solid fa-file" style="color:#fff;"></i>`)}
          </div>
        `).join("");
        strip.querySelectorAll("[data-composer-idx]").forEach((el) => {
          el.addEventListener("click", () => {
            composerActiveIdx = Number(el.dataset.composerIdx) || 0;
            renderComposerActiveItem();
          });
        });
        strip.classList.remove("hidden");
      } else {
        strip.innerHTML = "";
        strip.classList.add("hidden");
      }
    }

    window._luminaUpdateComposerQualityBadge?.();
    renderComposerActiveItem();
    document.getElementById("media-caption-modal")?.classList.remove("hidden");
  }

  async function handleFileAttachment(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length || !activeRoomId) return;
    const me = window.LuminaFirebase.profile;
    if (!isUserAllowedInRoom(rooms[activeRoomId], me?.uid)) return;
    openMediaCaptionModal(files, "media");
  }

  async function uploadAndSendMediaFiles(files, caption = "", options = {}) {
    const lockedRoomId = options.targetRoomId || activeRoomId;
    if (!files.length || !lockedRoomId) return;
    const quality = options.quality || "high";
    const startSec = options.startSec ?? null;
    const endSec = options.endSec ?? null;
    const progressEl = document.getElementById("chat-upload-progress");
    const labelEl = document.getElementById("chat-upload-label");
    progressEl?.classList.remove("hidden");

    const isVideoFile = (f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name || "");
    const isImageFile = (f) => f.type.startsWith("image/");

    try {
      const allImages = files.every(isImageFile);
      if (allImages && files.length > 1) {
        const uploaded = [];
        const pcts = new Array(files.length).fill(0);
        const updateAlbumPct = () => {
          const avg = Math.round(pcts.reduce((a, b) => a + b, 0) / files.length);
          if (labelEl) labelEl.textContent = `Uploading Album (${files.length} photos • ${quality === "high" ? "High" : "Standard"})... ${avg}%`;
        };
        updateAlbumPct();
        for (let i = 0; i < files.length; i++) {
          const orig = files[i];
          const toSend = (quality === "standard" && !options.alreadyProcessedImages) ? await compressPhotoToStandard(orig) : orig;
          const url = await uploadFileToR2WithProgress(toSend, "chat_albums", { mode: "raw" }, (p) => {
            pcts[i] = p;
            updateAlbumPct();
          });
          uploaded.push({ url, name: orig.name, type: toSend.type || orig.type });
        }
        sendMessage({
          _targetRoomId: lockedRoomId,
          album: uploaded,
          attachmentUrl: uploaded[0].url,
          attachmentName: `Album (${uploaded.length} photos)`,
          attachmentType: "image/album",
          text: caption
        });
      } else {
        for (let i = 0; i < files.length; i++) {
          const orig = files[i];
          const isImg = isImageFile(orig);
          const isVid = isVideoFile(orig);
          const toSend = (isImg && quality === "standard" && !options.alreadyProcessedImages) ? await compressPhotoToStandard(orig) : orig;
          const vidMode = isVid ? (quality === "standard" ? "video_standard" : "video_high") : "raw";
          const useTrim = isVid && files.length === 1;
          if (labelEl) labelEl.textContent = `Uploading ${orig.name} (${i + 1}/${files.length})... 0%`;
          const url = await uploadFileToR2WithProgress(
            toSend,
            "chat_media",
            {
              mode: vidMode,
              startSec: useTrim ? startSec : null,
              endSec: useTrim ? endSec : null
            },
            (pct) => {
              if (labelEl) labelEl.textContent = `Uploading ${orig.name} (${i + 1}/${files.length})... ${pct}%`;
            },
            () => {
              if (isVid && labelEl) labelEl.textContent = `Processing ${orig.name}... 95%`;
            }
          );
          sendMessage({
            _targetRoomId: lockedRoomId,
            attachmentUrl: url,
            attachmentName: orig.name,
            attachmentType: isVid ? "video/mp4" : (toSend.type || orig.type || "application/octet-stream"),
            text: i === 0 ? caption : ""
          });
        }
      }
    } catch {
      addFailedUploadBubble(lockedRoomId, {
        kind: "media",
        files,
        caption,
        quality,
        startSec,
        endSec,
        previewName: files.length > 1 ? `Album (${files.length} files)` : (files[0]?.name || "Media")
      });
    } finally {
      progressEl?.classList.add("hidden");
    }
  }

  // ---- UNIVERSAL 16kHz MONO WAV RECORDER (100% Compatible Across iOS Safari, Android & Desktop) ----
  function encodeWavBlob(floatChunks, srcRate, targetRate = 16000) {
    let totalLen = 0;
    floatChunks.forEach((c) => { totalLen += c.length; });
    const merged = new Float32Array(totalLen);
    let offset = 0;
    floatChunks.forEach((c) => { merged.set(c, offset); offset += c.length; });

    // Downsample to 16kHz mono for small, fast-loading voice notes
    const ratio = srcRate / targetRate;
    const newLen = Math.max(1, Math.floor(merged.length / ratio));
    const downsampled = new Int16Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const s = Math.max(-1, Math.min(1, merged[Math.floor(i * ratio)] || 0));
      downsampled[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }

    const buffer = new ArrayBuffer(44 + downsampled.length * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + downsampled.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, downsampled.length * 2, true);

    let pos = 44;
    for (let i = 0; i < downsampled.length; i++, pos += 2) {
      view.setInt16(pos, downsampled[i], true);
    }
    const durationSec = newLen / targetRate;
    return { blob: new Blob([view], { type: "audio/wav" }), durationSec };
  }

  async function toggleVoiceRecording() {
    const btn = document.getElementById("chat-voice-btn");
    if (isRecordingWav) {
      isRecordingWav = false;
      btn.classList.remove("recording-pulse");
      try { wavProcessor?.disconnect(); wavSource?.disconnect(); } catch {}
      wavStream?.getTracks().forEach((t) => t.stop());
      const srcRate = wavAudioCtx?.sampleRate || 44100;
      try { await wavAudioCtx?.close(); } catch {}

      if (!wavSamples.length) {
        window.LuminaToast?.("Voice note too short.");
        return;
      }

      const progressEl = document.getElementById("chat-upload-progress");
      const labelEl = document.getElementById("chat-upload-label");
      if (labelEl) labelEl.textContent = "Uploading voice note...";
      progressEl?.classList.remove("hidden");

      const lockedRoomId = activeRoomId;
      try {
        const { blob, durationSec } = encodeWavBlob(wavSamples, srcRate, wavSampleRate);
        wavSamples = [];
        if (!lockedRoomId) return;
        const voiceFile = new File([blob], `voice_${Date.now()}.wav`, { type: "audio/wav" });
        const permanentUrl = await uploadFileToR2(voiceFile, "voice_notes");
        sendMessage({
          _targetRoomId: lockedRoomId,
          audioUrl: permanentUrl,
          audioType: "audio/wav",
          audioDuration: Math.max(1, Math.round(durationSec)),
          text: ""
        });
      } catch {
        window.LuminaToast?.("Voice note upload failed.");
      } finally {
        progressEl?.classList.add("hidden");
      }
      return;
    }

    try {
      wavStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      wavAudioCtx = new AudioCtx();
      wavSource = wavAudioCtx.createMediaStreamSource(wavStream);
      wavProcessor = wavAudioCtx.createScriptProcessor(4096, 1, 1);
      wavSamples = [];
      wavProcessor.onaudioprocess = (ev) => {
        if (!isRecordingWav) return;
        const ch = ev.inputBuffer.getChannelData(0);
        wavSamples.push(new Float32Array(ch));
      };
      wavSource.connect(wavProcessor);
      wavProcessor.connect(wavAudioCtx.destination);
      isRecordingWav = true;
      btn.classList.add("recording-pulse");
      window.LuminaToast?.("Recording voice note... Tap mic again to send.");
    } catch {
      window.LuminaToast?.("Microphone permission denied.");
    }
  }

  function openProfileByHandle(handle) {
    const user = Object.values(usersDirectory).find(
      (u) => (u.username || "").toLowerCase() === handle.toLowerCase()
    );
    if (user) showProfileModal(user);
    else window.LuminaToast?.(`User @${handle} not found`);
  }

  function openProfileByUid(uid) {
    const user = usersDirectory[uid];
    if (user) showProfileModal(user);
  }

  function showProfileModal(user) {
    const coverEl = document.getElementById("popup-user-cover");
    const dpEl = document.getElementById("popup-user-dp");
    coverEl.src = user.cover || DEFAULT_COVER;
    dpEl.src = user.dp || "./assets/lumina-logo.png";
    const savedAlias = !user.isRoom ? myContacts?.[user.uid]?.alias : "";
    document.getElementById("popup-user-name").textContent = savedAlias || user.name || "Lumina Student";
    const metaParts = [`@${user.username || "student"}`];
    if (!user.isRoom && !user.hidePhone && user.phone) metaParts.push(user.phone);
    if (!user.isRoom && !user.hideEmail && user.email) metaParts.push(user.email);
    if (user.batchYear) metaParts.push(`${user.batchYear} A/L`);
    document.getElementById("popup-user-handle").textContent = metaParts.join(" • ");
    document.getElementById("popup-user-bio").textContent = user.bio || "Lumina Edu LK Member";

    coverEl.onclick = () => window.LuminaLightbox?.open(coverEl.src);
    dpEl.onclick = () => window.LuminaLightbox?.open(dpEl.src);

    const dmBtn = document.getElementById("popup-dm-user-btn");
    const isSelfOrRoom = !!user.isRoom || user.uid === window.LuminaFirebase.profile?.uid;
    dmBtn.classList.toggle("hidden", isSelfOrRoom);
    dmBtn.onclick = () => {
      document.getElementById("user-profile-modal").classList.add("hidden");
      openOrCreateDM(user);
    };

    const contactBtn = document.getElementById("popup-add-contact-btn");
    if (contactBtn) {
      contactBtn.classList.toggle("hidden", isSelfOrRoom);
      const isSaved = !!(user.uid && myContacts?.[user.uid]);
      contactBtn.innerHTML = isSaved
        ? `<i class="fa-solid fa-pen"></i> Edit Contact`
        : `<i class="fa-solid fa-address-book"></i> Add to Contacts`;
      contactBtn.onclick = () => {
        bindSaveContactModal();
        openSaveContactModal(user);
      };
    }
    document.getElementById("user-profile-modal").classList.remove("hidden");
  }

  async function openSelfNotesChat() {
    const me = window.LuminaFirebase.profile;
    const selfId = `dm_${me.uid}_self`;
    if (!rooms[selfId]) {
      rooms[selfId] = {
        id: selfId,
        name: "My Notes (You)",
        type: "dm",
        dp: me.dp || "./assets/lumina-logo.png",
        members: [me.uid]
      };
      messagesByRoom[selfId] = [];
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`rooms/${selfId}`).set({
          name: "My Notes (You)",
          type: "dm",
          dp: me.dp || "./assets/lumina-logo.png",
          members: { [me.uid]: true },
          createdAt: Date.now()
        }).catch(() => {});
      }
    }
    ensureRoomMessageListener(selfId);
    window.LuminaApp?.switchView("messages");
    openRoom(selfId);
  }

  async function openOrCreateDM(otherUser) {
    const me = window.LuminaFirebase.profile;
    const dmId = ["dm", ...[me.uid, otherUser.uid].sort()].join("_");
    delete deletedRooms[dmId];
    localStorage.setItem(lsKey("lumina_deleted_rooms"), JSON.stringify(deletedRooms));
    const memberNames = { [me.uid]: me.name, [otherUser.uid]: otherUser.name };
    const memberDps = { [me.uid]: me.dp || "./assets/lumina-logo.png", [otherUser.uid]: otherUser.dp || "./assets/lumina-logo.png" };
    if (!rooms[dmId]) {
      rooms[dmId] = {
        id: dmId,
        name: otherUser.name,
        type: "dm",
        dp: otherUser.dp || "./assets/lumina-logo.png",
        members: [me.uid, otherUser.uid],
        memberNames,
        memberDps,
        _draft: true
      };
      messagesByRoom[dmId] = [];
    }
    ensureRoomMessageListener(dmId);
    window.LuminaApp?.switchView("messages");
    openRoom(dmId);
  }

  async function createNewGroup() {
    const name = prompt("Enter new group name:");
    if (!name) return;
    const id = "grp_" + Date.now();
    const myUid = window.LuminaFirebase.profile?.uid;
    const roomObj = {
      id,
      name: name.trim(),
      type: "group",
      dp: "./assets/lumina-logo.png",
      description: `Study group created by ${window.LuminaFirebase.profile?.name || "Admin"}`,
      members: Object.keys(usersDirectory)
    };
    rooms[id] = roomObj;
    messagesByRoom[id] = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const membersMap = {};
      Object.keys(usersDirectory).forEach((u) => { membersMap[u] = true; });
      if (myUid) membersMap[myUid] = true;
      await window.LuminaFirebase.db.ref(`rooms/${id}`).set({
        name: roomObj.name,
        type: "group",
        dp: roomObj.dp,
        description: roomObj.description,
        members: membersMap,
        createdAt: Date.now()
      }).catch(() => {});
    }
    renderChatList();
    openRoom(id);
  }

  async function publishRichStatus() {
    const fileInput = document.getElementById("status-media-file");
    const caption = (document.getElementById("status-caption-input")?.value || "").trim();
    const privacy = document.getElementById("status-privacy-select")?.value || "everyone";
    const file = fileInput?.files?.[0];

    if (!caption && !file) {
      window.LuminaToast?.("Add a photo, video, or caption for your status.");
      return;
    }

    const btn = document.getElementById("publish-status-btn");
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Posting...`;

    try {
      let mediaUrl = "";
      let mediaType = "";
      if (file) {
        mediaUrl = await uploadFileToR2(file, "statuses");
        mediaType = file.type;
      }

      const me = window.LuminaFirebase.profile;
      const statusObj = {
        uid: me.uid,
        name: me.name,
        dp: me.dp || "./assets/lumina-logo.png",
        caption,
        mediaUrl,
        mediaType,
        privacy,
        ts: Date.now(),
        views: {}
      };

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref("statuses").push(statusObj);
      } else {
        statusObj.id = "st_" + Date.now();
        statusesList.unshift(statusObj);
        renderStatusFeed();
      }

      document.getElementById("status-caption-input").value = "";
      if (fileInput) fileInput.value = "";
      document.getElementById("status-composer-modal").classList.add("hidden");
      window.LuminaToast?.("Status posted!");
    } catch {
      window.LuminaToast?.("Could not post status.");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Post Status`;
    }
  }

  async function preloadAllStatuses(list) {
    if (!Array.isArray(list) || !list.length) return;
    let cache = null;
    try {
      if ("caches" in window) cache = await caches.open("lumina-status-cache-v1");
    } catch {}
    for (const s of list) {
      const url = s.mediaUrl;
      if (!url || statusPreloadCache.has(url)) continue;
      statusPreloadCache.set(url, { status: "loading", blobUrl: null });
      (async () => {
        try {
          if (cache) {
            let res = await cache.match(url);
            if (!res) {
              res = await fetch(url, { mode: "cors" });
              if (res.ok) await cache.put(url, res.clone()).catch(() => {});
            }
            if (res && res.ok) {
              const blob = await res.blob();
              const blobUrl = URL.createObjectURL(blob);
              statusPreloadCache.set(url, { status: "ready", blobUrl });
              return;
            }
          }
          // Fallback preload for non-CORS media
          if (s.mediaType?.startsWith("video/")) {
            const v = document.createElement("video");
            v.preload = "auto";
            v.muted = true;
            v.src = url;
            v.load();
          } else {
            const img = new Image();
            img.src = url;
          }
          statusPreloadCache.set(url, { status: "warm", blobUrl: null });
        } catch {
          statusPreloadCache.set(url, { status: "error", blobUrl: null });
        }
      })();
    }
  }

  function formatRelativeAgo(ts) {
    const diff = Math.max(0, Date.now() - (ts || Date.now()));
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ago`;
  }

  function renderStatusFeed() {
    const me = window.LuminaFirebase.profile;
    const myUid = me?.uid;
    const myBox = document.getElementById("wa-my-status-row");
    const box = document.getElementById("status-list-container");
    const recentLbl = document.getElementById("wa-recent-label");
    if (!box) return;

    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const valid = statusesList.filter((s) => (s.ts || 0) > cutoff);

    // Group statuses by user
    const byUser = {};
    valid.forEach((s) => {
      (byUser[s.uid] = byUser[s.uid] || []).push(s);
    });
    Object.values(byUser).forEach((arr) => arr.sort((a, b) => (a.ts || 0) - (b.ts || 0)));

    const myStatuses = myUid ? (byUser[myUid] || []) : [];
    if (myBox) {
      const latestMy = myStatuses[myStatuses.length - 1];
      const totalViews = latestMy ? Object.keys(latestMy.views || {}).length : 0;
      const myRing = myStatuses.length ? "ring-unseen" : "";
      myBox.innerHTML = `
        <div class="wa-status-row" id="wa-my-status-tap">
          <div class="wa-status-avatar-wrap ${myRing}">
            <img src="${me?.dp || "./assets/lumina-logo.png"}" alt="" />
            ${!myStatuses.length ? '<span class="wa-my-plus-badge">+</span>' : ""}
          </div>
          <div class="wa-status-info">
            <div class="wa-status-name">${myStatuses.length ? "My status" : "Add status"}</div>
            <div class="wa-status-sub">${myStatuses.length ? `${formatRelativeAgo(latestMy.ts)} • ${totalViews} views • ${myStatuses.length} update(s)` : "Disappears after 24 hours"}</div>
          </div>
          <div class="wa-status-quick-btns">
            <button type="button" class="icon-btn sm" id="wa-quick-cam-status" title="Photo / Video Status"><i class="fa-solid fa-camera"></i></button>
            <button type="button" class="icon-btn sm" id="wa-quick-text-status" title="Text Status"><i class="fa-solid fa-pen"></i></button>
          </div>
        </div>
      `;
      document.getElementById("wa-my-status-tap")?.addEventListener("click", () => {
        if (myStatuses.length) openUserStatusQueue(myStatuses);
        else document.getElementById("status-composer-modal")?.classList.remove("hidden");
      });
      document.getElementById("wa-quick-cam-status")?.addEventListener("click", (e) => {
        e.stopPropagation();
        document.getElementById("status-composer-modal")?.classList.remove("hidden");
        setTimeout(() => document.getElementById("status-media-file")?.click(), 80);
      });
      document.getElementById("wa-quick-text-status")?.addEventListener("click", (e) => {
        e.stopPropagation();
        document.getElementById("status-composer-modal")?.classList.remove("hidden");
        setTimeout(() => document.getElementById("status-caption-input")?.focus(), 80);
      });
    }

    const otherGroups = Object.entries(byUser)
      .filter(([uid]) => uid !== myUid)
      .map(([uid, arr]) => {
        const allSeen = arr.every((s) => myUid && s.views && s.views[myUid]);
        return { uid, arr, latest: arr[arr.length - 1], allSeen };
      })
      .sort((a, b) => {
        if (a.allSeen !== b.allSeen) return a.allSeen ? 1 : -1;
        return (b.latest.ts || 0) - (a.latest.ts || 0);
      });

    if (recentLbl) recentLbl.classList.toggle("hidden", !otherGroups.length);

    if (!otherGroups.length) {
      box.innerHTML = `<div class="muted" style="text-align:center;padding:22px 10px;font-size:0.84rem;">No recent status updates from others yet.</div>`;
      return;
    }

    box.innerHTML = otherGroups.map(({ uid, arr, latest, allSeen }) => {
      const dispName = getContactDisplayName(uid, latest.name || "Lumina Student");
      return `
        <div class="wa-status-row" data-open-user-status="${uid}">
          <div class="wa-status-avatar-wrap ${allSeen ? "ring-seen" : "ring-unseen"}">
            <img src="${latest.dp || "./assets/lumina-logo.png"}" alt="" />
          </div>
          <div class="wa-status-info">
            <div class="wa-status-name">${escapeHtml(dispName)}</div>
            <div class="wa-status-sub">${formatRelativeAgo(latest.ts)}${arr.length > 1 ? ` • ${arr.length} updates` : ""}${allSeen ? " • Viewed" : ""}</div>
          </div>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-open-user-status]").forEach((row) => {
      row.addEventListener("click", () => {
        const grp = byUser[row.dataset.openUserStatus];
        if (grp && grp.length) openUserStatusQueue(grp);
      });
    });
  }

  function stopStatusProgress() {
    if (statusProgressTimer) {
      clearInterval(statusProgressTimer);
      statusProgressTimer = null;
    }
  }

  function closeStatusViewerClean() {
    stopStatusProgress();
    activeStatusId = null;
    activeStatusQueue = [];
    document.getElementById("status-viewer-modal")?.classList.add("hidden");
  }

  function bindStatusViewerControls() {
    if (window._luminaWaSvBound) return;
    window._luminaWaSvBound = true;
    document.getElementById("close-status-viewer")?.addEventListener("click", closeStatusViewerClean);
    document.getElementById("sv-tap-prev")?.addEventListener("click", () => {
      if (activeStatusIdx > 0) {
        activeStatusIdx -= 1;
        openStatusViewer(activeStatusQueue[activeStatusIdx].id);
      }
    });
    document.getElementById("sv-tap-next")?.addEventListener("click", () => {
      if (activeStatusIdx + 1 < activeStatusQueue.length) {
        activeStatusIdx += 1;
        openStatusViewer(activeStatusQueue[activeStatusIdx].id);
      } else {
        closeStatusViewerClean();
      }
    });
    document.getElementById("sv-views-toggle-btn")?.addEventListener("click", () => {
      document.getElementById("sv-views-section")?.classList.toggle("hidden");
    });
    document.getElementById("sv-delete-btn")?.addEventListener("click", async () => {
      if (!activeStatusId) return;
      const delId = activeStatusId;
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`statuses/${delId}`).remove().catch(() => {});
      }
      statusesList = statusesList.filter((x) => x.id !== delId);
      window.LuminaToast?.("Status deleted");
      closeStatusViewerClean();
      renderStatusFeed();
    });
    document.getElementById("sv-reply-voice-btn")?.addEventListener("click", toggleStatusVoiceReply);
  }

  function openUserStatusQueue(queue) {
    bindStatusViewerControls();
    activeStatusQueue = queue;
    activeStatusIdx = 0;
    openStatusViewer(queue[0].id);
  }

  function openStatusViewer(statusId) {
    bindStatusViewerControls();
    activeStatusId = statusId;
    const s = statusesList.find((x) => x.id === statusId);
    if (!s) return;
    if (!activeStatusQueue.length || !activeStatusQueue.some((x) => x.id === statusId)) {
      activeStatusQueue = [s];
      activeStatusIdx = 0;
    }

    const me = window.LuminaFirebase.profile;
    if (me && s.uid !== me.uid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`statuses/${statusId}/views/${me.uid}`).set({
        name: me.name,
        dp: me.dp || "./assets/lumina-logo.png",
        ts: Date.now()
      }).catch(() => {});
    }

    updateOpenStatusViewer();
    document.getElementById("status-viewer-modal").classList.remove("hidden");
  }

  function updateOpenStatusViewer() {
    const s = statusesList.find((x) => x.id === activeStatusId);
    if (!s) return;
    stopStatusProgress();

    const me = window.LuminaFirebase.profile;
    const isMine = !!(me && s.uid === me.uid);

    // Segmented progress bars
    const barWrap = document.getElementById("sv-progress-bars");
    if (barWrap) {
      barWrap.innerHTML = activeStatusQueue.map((_, idx) => `
        <div class="wa-sv-seg ${idx < activeStatusIdx ? "done" : ""}">
          <div class="wa-sv-seg-fill" id="sv-seg-fill-${idx}"></div>
        </div>
      `).join("");
    }

    document.getElementById("sv-dp").src = s.dp || "./assets/lumina-logo.png";
    document.getElementById("sv-name").textContent = isMine ? "My status" : getContactDisplayName(s.uid, s.name || "Lumina Student");
    document.getElementById("sv-time").textContent = formatRelativeAgo(s.ts);
    document.getElementById("sv-delete-btn")?.classList.toggle("hidden", !isMine);
    document.getElementById("sv-views-trigger-wrap")?.classList.toggle("hidden", !isMine);
    document.getElementById("sv-reply-bar")?.classList.toggle("hidden", isMine);

    const mediaBox = document.getElementById("sv-media-box");
    const capEl = document.getElementById("sv-caption");
    const isVideo = !!(s.mediaUrl && s.mediaType?.startsWith("video/"));
    if (s.mediaUrl) {
      const cached = statusPreloadCache.get(s.mediaUrl);
      const srcToUse = cached?.blobUrl || s.mediaUrl;
      if (isVideo) {
        mediaBox.innerHTML = `
          <div class="sv-loading-spinner" id="sv-video-loader"><i class="fa-solid fa-spinner fa-spin"></i></div>
          <video autoplay playsinline preload="auto" id="sv-active-video" src="${srcToUse}"></video>
        `;
        const vEl = document.getElementById("sv-active-video");
        const loader = document.getElementById("sv-video-loader");
        if (vEl && loader) {
          const hideLoader = () => loader.classList.add("hidden");
          vEl.addEventListener("canplay", hideLoader, { once: true });
          vEl.addEventListener("playing", hideLoader, { once: true });
          vEl.addEventListener("loadeddata", hideLoader, { once: true });
          vEl.addEventListener("waiting", () => loader.classList.remove("hidden"));
          if (vEl.readyState >= 2) hideLoader();
        }
      } else {
        mediaBox.innerHTML = `<img src="${srcToUse}" alt="Status" />`;
      }
      if (capEl) {
        capEl.textContent = s.caption || "";
        capEl.classList.toggle("hidden", !s.caption);
      }
    } else {
      mediaBox.innerHTML = `<div class="wa-sv-text-canvas">${escapeHtml(s.caption || "")}</div>`;
      if (capEl) capEl.classList.add("hidden");
    }

    const viewers = Object.values(s.views || {});
    document.getElementById("sv-views-count").textContent = String(viewers.length);
    document.getElementById("sv-views-list").innerHTML = viewers.length
      ? viewers.map((v) => `<span class="sv-viewer-chip"><img src="${v.dp || "./assets/lumina-logo.png"}" /> ${escapeHtml(v.name)}</span>`).join("")
      : `<span class="muted" style="font-size:0.78rem;">No views yet</span>`;

    // Progress animation
    const curFill = document.getElementById(`sv-seg-fill-${activeStatusIdx}`);
    if (isVideo) {
      const vid = document.getElementById("sv-active-video");
      if (vid) {
        vid.ontimeupdate = () => {
          if (curFill && vid.duration) curFill.style.width = `${Math.min(100, (vid.currentTime / vid.duration) * 100)}%`;
        };
        vid.onended = () => document.getElementById("sv-tap-next")?.click();
      }
    } else {
      let pct = 0;
      statusProgressTimer = setInterval(() => {
        if (document.activeElement?.id === "sv-reply-input" || statusVoiceRecorder) return;
        pct += 2;
        if (curFill) curFill.style.width = `${Math.min(100, pct)}%`;
        if (pct >= 100) {
          stopStatusProgress();
          document.getElementById("sv-tap-next")?.click();
        }
      }, 100);
    }
  }

  async function toggleStatusVoiceReply() {
    const btn = document.getElementById("sv-reply-voice-btn");
    const s = statusesList.find((x) => x.id === activeStatusId);
    if (!s) return;

    if (statusVoiceRecorder) {
      const rec = statusVoiceRecorder;
      statusVoiceRecorder = null;
      btn?.classList.remove("recording");
      try {
        rec.processor.disconnect();
        rec.source.disconnect();
        rec.stream.getTracks().forEach((t) => t.stop());
        const wavBlob = encodeWavBlob(rec.chunks, rec.ctx.sampleRate, 16000);
        const dur = Math.max(1, (Date.now() - rec.startedAt) / 1000);
        rec.ctx.close().catch(() => {});
        window.LuminaToast?.("Sending voice reply to status...");
        const file = new File([wavBlob], `status_voice_${Date.now()}.wav`, { type: "audio/wav" });
        const url = await uploadFileToR2(file, "voice_notes");
        const target = usersDirectory[s.uid] || { uid: s.uid, name: s.name, dp: s.dp };
        closeStatusViewerClean();
        await openOrCreateDM(target);
        await sendMessage({
          text: "",
          audioUrl: url,
          audioType: "audio/wav",
          audioDuration: dur,
          replyTo: { id: s.id, senderName: `${s.name} (Status)`, text: (s.caption || "Status Update").slice(0, 80) }
        });
        window.LuminaToast?.("Voice reply sent!");
      } catch {
        window.LuminaToast?.("Could not send voice reply.");
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const chunks = [];
      processor.onaudioprocess = (ev) => chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      source.connect(processor);
      processor.connect(ctx.destination);
      statusVoiceRecorder = { stream, ctx, source, processor, chunks, startedAt: Date.now() };
      btn?.classList.add("recording");
      window.LuminaToast?.("Recording voice reply... Tap mic again to send.");
    } catch {
      window.LuminaToast?.("Microphone permission denied.");
    }
  }

  async function sendStatusReply() {
    const input = document.getElementById("sv-reply-input");
    const replyText = (input?.value || "").trim();
    const s = statusesList.find((x) => x.id === activeStatusId);
    if (!replyText || !s) return;

    const target = usersDirectory[s.uid] || { uid: s.uid, name: s.name, dp: s.dp };
    input.value = "";
    closeStatusViewerClean();

    await openOrCreateDM(target);
    await sendMessage({
      text: replyText,
      replyTo: { id: s.id, senderName: `${s.name} (Status)`, text: (s.caption || "Status Update").slice(0, 80) }
    });
    window.LuminaToast?.("Replied to status!");
  }

  function scrollToBottom(smooth) {
    const scroller = document.getElementById("chat-messages-scroll");
    if (!scroller) return;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getRoomsSummary() {
    return Object.values(rooms || {}).map((r) => ({
      id: r.id,
      name: getRoomDisplayInfo(r).name,
      type: r.type || "dm"
    }));
  }

  function sendMessageByRecipient(recipientName, messageText) {
    const q = String(recipientName || "").trim().toLowerCase();
    const txt = String(messageText || "").trim();
    if (!q || !txt) return false;
    const all = Object.values(rooms || {});
    const match = all.find((r) => getRoomDisplayInfo(r).name.toLowerCase() === q)
      || all.find((r) => getRoomDisplayInfo(r).name.toLowerCase().includes(q));
    if (!match) return false;
    sendMessage({ _targetRoomId: match.id, text: txt });
    window.LuminaToast?.(`Message sent to ${getRoomDisplayInfo(match).name}!`);
    return true;
  }

  async function sendDirectMessageToUser(userOrQuery, messageText) {
    const txt = String(messageText || "").trim();
    if (!txt) return { ok: false, error: "Empty message" };

    const queryStr = typeof userOrQuery === "string"
      ? userOrQuery
      : (userOrQuery?.name || userOrQuery?.username || userOrQuery?.email || "");
    const q = String(queryStr || "").trim().toLowerCase();
    const targetUid = typeof userOrQuery === "object" ? (userOrQuery?.uid || userOrQuery?.id || "") : "";

    const allRooms = Object.values(rooms || {});
    let roomMatch = targetUid
      ? allRooms.find((r) => r.type === "dm" && r.members && r.members[targetUid])
      : null;
    if (!roomMatch && q) {
      roomMatch = allRooms.find((r) => getRoomDisplayInfo(r).name.toLowerCase() === q)
        || allRooms.find((r) => getRoomDisplayInfo(r).name.toLowerCase().includes(q));
    }

    if (roomMatch) {
      await sendMessage({ _targetRoomId: roomMatch.id, text: txt });
      const dispName = getRoomDisplayInfo(roomMatch).name;
      window.LuminaToast?.(`Message sent to ${dispName}!`);
      return { ok: true, name: dispName, roomId: roomMatch.id };
    }

    const allUsers = Object.values(usersDirectory || {});
    let userObj = targetUid ? allUsers.find((u) => (u.uid || u.id) === targetUid) : null;
    if (!userObj && q) {
      userObj = allUsers.find((u) =>
        String(u.username || "").toLowerCase() === q ||
        String(u.name || "").toLowerCase() === q ||
        String(u.username || "").toLowerCase().includes(q) ||
        String(u.name || "").toLowerCase().includes(q)
      );
    }
    if (!userObj && typeof userOrQuery === "object" && userOrQuery?.uid) {
      userObj = userOrQuery;
    }
    if (!userObj) return { ok: false, error: "User not found" };

    try {
      await openOrCreateDM(userObj);
      await sendMessage({ text: txt });
      const dispName = userObj.name || userObj.username || "User";
      window.LuminaToast?.(`Direct message sent to ${dispName}!`);
      return { ok: true, name: dispName, roomId: activeRoomId };
    } catch (err) {
      return { ok: false, error: err?.message || "Failed to send DM" };
    }
  }

  function getUnreadNotifications() {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!myUid) return [];
    const out = [];
    Object.values(rooms || {}).forEach((r) => {
      if (!r || !r.id || deletedRooms[r.id]) return;
      const msgs = messagesByRoom[r.id] || [];
      const lr = lastReadByRoom[r.id] || 0;
      const unread = msgs.filter((m) => (m.ts || 0) > lr && m.senderId && m.senderId !== myUid && !blockedUsers[m.senderId]);
      if (unread.length > 0) {
        const last = unread[unread.length - 1];
        out.push({
          roomId: r.id,
          roomName: getRoomDisplayInfo(r).name,
          count: unread.length,
          lastText: last.text || (last.mediaType ? `[${last.mediaType}]` : "New message"),
          lastTs: last.ts || 0,
        });
      }
    });
    return out.sort((a, b) => b.lastTs - a.lastTs);
  }

  async function persistDraftRoomIfNeeded(roomId) {
    const r = rooms[roomId];
    if (!r || !r._draft) return;
    delete r._draft;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const memObj = {};
      (Array.isArray(r.members) ? r.members : Object.keys(r.members || {})).forEach((u) => { if (u) memObj[u] = true; });
      await window.LuminaFirebase.db.ref(`rooms/${roomId}`).set({
        type: r.type || "dm",
        members: memObj,
        memberNames: r.memberNames || {},
        memberDps: r.memberDps || {},
        createdAt: Date.now()
      }).catch(() => {});
    }
  }

  async function syncMyAvatarToRooms(field, url) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!myUid || !url) return;
    if (usersDirectory[myUid]) usersDirectory[myUid][field] = url;
    renderChatList();
    renderNewChatUsersList();
    renderStatusFeed();
    if (activeRoomId) refreshActiveRoomHeader();
    if (field === "dp" && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const updates = {};
      Object.values(rooms).forEach((r) => {
        if (r && isDmRoom(r, r.id) && r.id !== `dm_${myUid}_self`) {
          updates[`rooms/${r.id}/memberDps/${myUid}`] = url;
        }
      });
      if (Object.keys(updates).length) {
        await window.LuminaFirebase.db.ref().update(updates).catch(() => {});
      }
    }
  }

  return {
    getRoomsSummary,
    getUnreadNotifications,
    sendDirectMessageToUser,
    sendMessageByRecipient,
    init,
    stopAllChatMedia,
    resetForAccount,
    openRoom,
    closeRoom,
    isRoomOpen: () => !!activeRoomId,
    renderChatList,
    closeMessageInfoModal,
    uploadFileToR2,
    syncMyAvatarToRooms,
    getUsersDirectory: () => usersDirectory
  };
})();
