/* ============================================================
   LUMINA EDU LK v2.3 — MAIN APPLICATION CONTROLLER
   - Clean Paper Section Names + "Watch Discussion via YouTube" button
   - 1-Click 3-Account Switcher (Google select_account & Email) + Clean Reset
   - Instant real-time Firebase sync for Classes & Config
   - New User Onboarding, Splash Screen, Apple-style Back, Global Refresh
   ============================================================ */

window.LuminaToast = (message) => {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

window.LuminaConfirmReplaceMedia = () => {
  return new Promise((resolve) => {
    const modal = document.getElementById("save-confirm-modal");
    const yesBtn = document.getElementById("save-confirm-yes");
    const noBtn = document.getElementById("save-confirm-no");
    if (!modal || !yesBtn || !noBtn) return resolve(true);
    const cleanup = (ans) => {
      modal.classList.add("hidden");
      yesBtn.onclick = null;
      noBtn.onclick = null;
      resolve(ans);
    };
    yesBtn.onclick = () => cleanup(true);
    noBtn.onclick = () => cleanup(false);
    modal.classList.remove("hidden");
  });
};

function getSavedMediaSet() {
  try { return new Set(JSON.parse(localStorage.getItem("lumina_saved_media_urls") || "[]")); }
  catch { return new Set(); }
}
function markMediaUrlSaved(url) {
  if (!url) return;
  const set = getSavedMediaSet();
  set.add(url);
  try { localStorage.setItem("lumina_saved_media_urls", JSON.stringify(Array.from(set).slice(-300))); } catch {}
}

window.LuminaDirectSave = async (url, filename = "lumina_media", kind = "File", silent = false, opts = {}) => {
  if (!url) return false;
  const labelMap = {
    image: "Image saved successfully",
    video: "Video saved successfully",
    album: "Album saved successfully",
    music: "Music saved successfully",
    audio: "Music saved successfully",
    file: "File saved successfully"
  };
  const toastMsg = labelMap[(kind || "file").toLowerCase()] || "File saved successfully";

  if (!opts.skipDupCheck && getSavedMediaSet().has(url)) {
    const ok = await window.LuminaConfirmReplaceMedia();
    if (!ok) return false;
  }

  try {
    let blob = null;
    if (url.startsWith("data:") || url.startsWith("blob:")) {
      const r = await fetch(url);
      blob = await r.blob();
    } else {
      const r = await fetch(url, { mode: "cors" });
      if (!r.ok) throw new Error("fetch_failed");
      blob = await r.blob();
    }

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isMediaForGallery = kind === "image" || kind === "video" || kind === "album";
    if (isIOS && isMediaForGallery && !opts.forceDownload && navigator.share && navigator.canShare) {
      try {
        const fileObj = new File([blob], filename || "lumina_media.jpg", { type: blob.type || (kind === "video" ? "video/mp4" : "image/jpeg") });
        if (navigator.canShare({ files: [fileObj] })) {
          await navigator.share({ files: [fileObj] });
          markMediaUrlSaved(url);
          if (!silent) window.LuminaToast?.(toastMsg);
          return true;
        }
      } catch (shareErr) {
        if (shareErr && shareErr.name === "AbortError") return false;
      }
    }

    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = filename || "lumina_media";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
    markMediaUrlSaved(url);
    if (!silent) window.LuminaToast?.(toastMsg);
    return true;
  } catch {
    if (!silent) window.LuminaToast?.("Could not save media. Please check your connection.");
    return false;
  }
};

window.LuminaDirectSaveAlbum = async (items = []) => {
  if (!items.length) return false;
  const savedSet = getSavedMediaSet();
  const hasAnySaved = items.some((it) => it?.url && savedSet.has(it.url));
  if (hasAnySaved) {
    const ok = await window.LuminaConfirmReplaceMedia();
    if (!ok) return false;
  }

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS && navigator.share && navigator.canShare) {
    try {
      const files = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const r = await fetch(it.url, { mode: "cors" });
        if (!r.ok) continue;
        const b = await r.blob();
        files.push(new File([b], it.name || `Lumina_Album_${i + 1}.jpg`, { type: b.type || "image/jpeg" }));
      }
      if (files.length && navigator.canShare({ files })) {
        await navigator.share({ files });
        items.forEach((it) => markMediaUrlSaved(it.url));
        window.LuminaToast?.("Album saved successfully");
        return true;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return false;
    }
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    await window.LuminaDirectSave(it.url, it.name || `Lumina_Album_${i + 1}.jpg`, "album", true, { skipDupCheck: true, forceDownload: true });
    await new Promise((r) => setTimeout(r, 220));
  }
  window.LuminaToast?.("Album saved successfully");
  return true;
};

window.LuminaLightbox = (() => {
  let state = { items: [], index: 0, caption: "", canDeleteEveryone: false, onDeleteMe: null, onDeleteEveryone: null };
  let bound = false;

  function hideMenu() {
    document.getElementById("lb-more-menu")?.classList.add("hidden");
  }

  function stepItem(delta) {
    if (state.items.length <= 1) return;
    state.index = (state.index + delta + state.items.length) % state.items.length;
    render();
  }

  function bindControls() {
    if (bound) return;
    bound = true;

    document.getElementById("lb-more-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById("lb-more-menu")?.classList.toggle("hidden");
    });

    document.getElementById("media-lightbox")?.addEventListener("click", (e) => {
      if (!e.target.closest(".lb-more-wrap")) hideMenu();
    });

    const swipeArea = document.getElementById("lightbox-swipe-area");
    if (swipeArea) {
      let sx = 0, sy = 0;
      swipeArea.addEventListener("touchstart", (e) => {
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
      }, { passive: true });
      swipeArea.addEventListener("touchend", (e) => {
        const dx = e.changedTouches[0].clientX - sx;
        const dyRaw = e.changedTouches[0].clientY - sy;
        const absX = Math.abs(dx);
        const absY = Math.abs(dyRaw);
        if (absY > 65 && absY > absX) {
          close();
          return;
        }
        if (absX > 45 && absY < 70 && state.items.length > 1) {
          stepItem(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    document.addEventListener("keydown", (e) => {
      const lb = document.getElementById("media-lightbox");
      if (!lb || lb.classList.contains("hidden")) return;
      if (e.key === "ArrowRight") stepItem(1);
      else if (e.key === "ArrowLeft") stepItem(-1);
    });

    document.getElementById("lb-save-btn")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      hideMenu();
      const cur = state.items[state.index];
      if (!cur) return;
      const isVid = cur.type?.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(cur.name || cur.url || "");
      await window.LuminaDirectSave(cur.url, cur.name || (isVid ? `Lumina_Video_${Date.now()}.mp4` : `Lumina_Photo_${Date.now()}.jpg`), isVid ? "video" : "image");
    });
    document.getElementById("lb-save-all-btn")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      hideMenu();
      await window.LuminaDirectSaveAlbum(state.items);
    });
    document.getElementById("lb-del-me-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideMenu();
      const cb = state.onDeleteMe;
      close();
      cb?.();
    });
    document.getElementById("lb-del-all-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideMenu();
      const cb = state.onDeleteEveryone;
      close();
      cb?.();
    });
  }

  function render() {
    hideMenu();
    const cur = state.items[state.index];
    if (!cur) return;
    const isVid = cur.type?.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(cur.name || cur.url || "");
    const imgEl = document.getElementById("lightbox-img");
    const vidEl = document.getElementById("lightbox-video");
    if (isVid) {
      imgEl?.classList.add("hidden");
      if (vidEl) {
        vidEl.classList.remove("hidden");
        vidEl.pause();
        vidEl.src = cur.blobUrl || cur.url;
        if (!cur.blobUrl && cur.url && !cur.url.startsWith("blob:") && !cur.url.startsWith("data:")) {
          fetch(cur.url).then((r) => r.blob()).then((b) => {
            const bu = URL.createObjectURL(b);
            cur.blobUrl = bu;
            if (!document.getElementById("media-lightbox")?.classList.contains("hidden")) {
              vidEl.src = bu;
            }
          }).catch(() => {});
        }
      }
    } else {
      if (vidEl) { vidEl.pause(); vidEl.classList.add("hidden"); }
      if (imgEl) { imgEl.classList.remove("hidden"); imgEl.src = cur.url; }
    }

    const isAlbum = state.items.length > 1;
    const counter = document.getElementById("lightbox-counter");
    if (counter) {
      counter.textContent = `${state.index + 1} / ${state.items.length}`;
      counter.classList.toggle("hidden", !isAlbum);
    }
    const saveLab = document.getElementById("lb-save-label");
    if (saveLab) saveLab.textContent = isVid ? "Save Video" : "Save Photo";
    document.getElementById("lb-save-btn")?.classList.remove("hidden");
    document.getElementById("lb-save-all-btn")?.classList.toggle("hidden", !isAlbum);
    document.getElementById("lb-del-me-btn")?.classList.toggle("hidden", !state.onDeleteMe);
    document.getElementById("lb-del-all-btn")?.classList.toggle("hidden", !(state.canDeleteEveryone && state.onDeleteEveryone));
    const capEl = document.getElementById("lightbox-caption");
    if (capEl) {
      capEl.textContent = state.caption || "";
      capEl.classList.toggle("hidden", !state.caption);
    }
  }

  function open(srcOrOpts) {
    if (!srcOrOpts) return;
    bindControls();
    if (typeof srcOrOpts === "string") {
      state = { items: [{ url: srcOrOpts, name: "Lumina_Photo.jpg" }], index: 0, caption: "", canDeleteEveryone: false, onDeleteMe: null, onDeleteEveryone: null };
    } else {
      state = {
        items: Array.isArray(srcOrOpts.items) && srcOrOpts.items.length ? srcOrOpts.items : [{ url: srcOrOpts.url, name: srcOrOpts.name || "Lumina_Photo.jpg", type: srcOrOpts.type || "" }],
        index: Number(srcOrOpts.index) || 0,
        caption: srcOrOpts.caption || "",
        canDeleteEveryone: !!srcOrOpts.canDeleteEveryone,
        onDeleteMe: srcOrOpts.onDeleteMe || null,
        onDeleteEveryone: srcOrOpts.onDeleteEveryone || null
      };
    }
    render();
    document.getElementById("media-lightbox").classList.remove("hidden");
  }

  function close() {
    hideMenu();
    const vidEl = document.getElementById("lightbox-video");
    if (vidEl) vidEl.pause();
    document.getElementById("media-lightbox")?.classList.add("hidden");
  }

  return { open, close };
})();

window.LuminaApp = (() => {
  const DEFAULT_BACKEND_URL = "https://lumina-edu-lk-core.onrender.com";
  let navState = { year: null, category: null, teacherId: null, paperSubtype: null, lessonId: null };
  let activeView = "home";
  let liveResources = { ...window.LuminaSyllabus.sampleResources };
  let liveLessonTutes = {};

  function normalizePaperSection(sec) {
    const raw = String(sec.label || "").toLowerCase();
    const isVideo = sec.kind === "video" || raw.includes("discussion") || raw.includes("video") || raw.includes("youtube");

    if (isVideo) {
      if (raw.includes("mcq") || raw.includes("cq") || raw.includes("q ")) {
        return { label: "MCQ DISCUSSION", order: 7, kind: "video" };
      }
      if (raw.includes("essay") || raw.includes("ssay") || raw.includes("structured") || raw.includes("y ")) {
        return { label: "ESSAY DISCUSSION", order: 8, kind: "video" };
      }
      return { label: "PAPER DISCUSSION", order: 9, kind: "video" };
    }

    const isMarking = raw.includes("marking") || raw.includes("scheme") || raw.includes("review") || raw.includes("answer");
    const isMcq = raw.includes("mcq") || raw.includes("cq") || /\bq\s+(review|marking|paper)/i.test(raw);
    const isEssay = raw.includes("essay") || raw.includes("ssay") || /\by\s+(marking|paper|review)/i.test(raw);

    if (isMcq && isMarking) return { label: "MCQ MARKINGS", order: 2, kind: "pdf" };
    if (isMcq) return { label: "MCQ PAPERS", order: 1, kind: "pdf" };
    if (isEssay && isMarking) return { label: "ESSAY MARKINGS", order: 4, kind: "pdf" };
    if (isEssay) return { label: "ESSAY PAPERS", order: 3, kind: "pdf" };
    if (isMarking) return { label: "FULL MARKINGS", order: 6, kind: "pdf" };
    return { label: "FULL PAPERS", order: 5, kind: "pdf" };
  }

  function getVisibilityConfig() {
    return JSON.parse(localStorage.getItem("lumina_visibility") || "{}");
  }
  function saveVisibilityConfig(cfg) {
    localStorage.setItem("lumina_visibility", JSON.stringify(cfg));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/visibility").set(cfg).catch(() => {});
    }
    renderClassesStage();
  }

  function getSyllabusForSubject(subjectId, includeHidden = false) {
    const custom = JSON.parse(localStorage.getItem("lumina_custom_syllabus") || "{}");
    const defaults = window.LuminaSyllabus.defaultSyllabus[subjectId] || [];
    const defaultById = Object.fromEntries(defaults.map((d) => [d.id, d]));
    const rawList = (custom[subjectId] || defaults).slice();
    const list = rawList.map((item) => {
      if (item && defaultById[item.id] && !String(item.title || "").includes("—")) {
        return { ...item, title: defaultById[item.id].title };
      }
      return item;
    }).sort((a, b) => (a.order || 0) - (b.order || 0));
    return includeHidden ? list : list.filter((l) => !l.hidden);
  }

  function getUiDesign() {
    return localStorage.getItem("lumina_user_ui_design") || localStorage.getItem("lumina_ui_design") || "liquid-glass";
  }

  function syncHomeThemeCircle(id) {
    const themes = window.LuminaSyllabus.uiThemes || [];
    const meta = themes.find((t) => t.id === id) || themes[0];
    const fill = document.getElementById("home-theme-circle-fill");
    if (fill && meta) fill.style.background = meta.swatch;
    document.querySelectorAll("#home-theme-popover .theme-dot-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeDot === id);
    });
  }

  function applyUiDesign(designId, isUserPick = false) {
    const id = designId || "liquid-glass";
    if (isUserPick) {
      localStorage.setItem("lumina_user_ui_design", id);
    }
    localStorage.setItem("lumina_ui_design", id);
    const html = document.documentElement;
    html.dataset.uiDesign = id;
    const themeMeta = (window.LuminaSyllabus.uiThemes || []).find((t) => t.id === id);
    if (themeMeta) {
      html.dataset.theme = themeMeta.mode === "light" ? "light" : "dark";
    }
    syncHomeThemeCircle(id);
    if (isUserPick) {
      window.LuminaAI?.clearSavedColorForThemePick?.();
    } else {
      window.LuminaAI?.reapplySavedColor?.();
    }
  }

  function initHomeThemePicker() {
    if (window.navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)")?.matches) {
      document.documentElement.classList.add("ios-standalone");
    }
    const btn = document.getElementById("home-theme-circle-btn");
    const pop = document.getElementById("home-theme-popover");
    if (!btn || !pop) return;
    const themes = window.LuminaSyllabus.uiThemes || [];
    const currentId = getUiDesign();
    pop.innerHTML = themes.map((t) => `
      <button type="button" class="theme-dot-btn ${t.id === currentId ? "active" : ""}" data-theme-dot="${t.id}" title="${t.name}" aria-label="${t.name}" style="background:${t.swatch};"></button>
    `).join("");
    syncHomeThemeCircle(currentId);

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      pop.classList.toggle("hidden");
    });
    pop.querySelectorAll(".theme-dot-btn").forEach((dot) => {
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        const picked = dot.dataset.themeDot;
        applyUiDesign(picked, true);
        pop.classList.add("hidden");
      });
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#home-theme-picker")) pop.classList.add("hidden");
    });
  }

  function applyUiColor(colorId) {
    const colors = window.LuminaSyllabus.uiColors || [];
    const meta = colors.find((c) => c.id === colorId);
    if (!meta) return;
    localStorage.setItem("lumina_ui_color", meta.id);
    document.documentElement.style.setProperty("--accent", meta.accent);
    document.documentElement.style.setProperty("--accent-2", meta.accent2);
  }

  function saveUiColor(colorId) {
    applyUiColor(colorId);
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/uiColor").set(colorId).catch(() => {});
    }
  }

  function saveUiDesign(designId) {
    applyUiDesign(designId);
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/uiDesign").set(designId).catch(() => {});
    }
  }
  function saveSyllabusForSubject(subjectId, lessons) {
    const custom = JSON.parse(localStorage.getItem("lumina_custom_syllabus") || "{}");
    custom[subjectId] = lessons;
    localStorage.setItem("lumina_custom_syllabus", JSON.stringify(custom));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`config/syllabus/${subjectId}`).set(lessons).catch(() => {});
    }
    renderClassesStage();
  }

  function getIntegrations() {
    const saved = JSON.parse(localStorage.getItem("lumina_integrations") || "{}");
    return { backendUrl: DEFAULT_BACKEND_URL, ...saved, backendUrl: saved.backendUrl || DEFAULT_BACKEND_URL };
  }
  function saveIntegrations(cfg) {
    localStorage.setItem("lumina_integrations", JSON.stringify(cfg));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/integrations").set(cfg).catch(() => {});
    }
  }

  function getSocialAndDownloadLinks() {
    const defaults = {
      android: "#download-android",
      ios: "#download-ios",
      windows: "https://apps.microsoft.com/detail/9P0393ZLCZ4G",
      tiktok: "https://tiktok.com",
      whatsapp: "https://whatsapp.com",
      telegram: "https://t.me",
      instagram: "https://instagram.com",
      facebook: "https://facebook.com"
    };
    return { ...defaults, ...JSON.parse(localStorage.getItem("lumina_links") || "{}") };
  }
  function saveSocialAndDownloadLinks(links) {
    localStorage.setItem("lumina_links", JSON.stringify(links));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/links").set(links).catch(() => {});
    }
    renderHomeFooterWidgets();
  }

  function getInfoBoxConfig() {
    const defaults = {
      title: "Welcome to Lumina Edu LK",
      en: "Welcome to Lumina Edu LK! Enjoy our fast built-in PDF viewer, upgraded recording player, and Lumina Note Sharing channel.",
      si: "නවතම Lumina Edu LK වෙත සාදරයෙන් පිළිගනිමු! වේගවත් PDF Viewer පහසුකම, නවීන Recording Player එක සහ Lumina Note Sharing චැනලය දැන් ඔබට භාවිතා කළ හැක.",
      ta: "புதிய Lumina Edu LK தளத்திற்கு வரவேற்கிறோம்! வேகமான PDF பார்வையாளர், மேம்படுத்தப்பட்ட வீடியோ பிளேயர் மற்றும் Lumina Note Sharing சேனலை இப்போது பயன்படுத்தலாம்.",
      enabled: true,
      version: 2
    };
    return { ...defaults, ...JSON.parse(localStorage.getItem("lumina_info_box") || "{}") };
  }
  function saveInfoBoxConfig(info) {
    localStorage.setItem("lumina_info_box", JSON.stringify(info));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/infoBox").set(info).catch(() => {});
    }
  }

  function openTrilingualInfoBox() {
    const info = getInfoBoxConfig();
    document.getElementById("info-box-title").textContent = info.title;
    document.getElementById("info-text-en").textContent = info.en;
    document.getElementById("info-text-si").textContent = info.si;
    document.getElementById("info-text-ta").textContent = info.ta;
    document.getElementById("trilingual-info-modal").classList.remove("hidden");
  }

  function openOnboardingModal(profile) {
    document.getElementById("ob-name").value = profile.name || "";
    document.getElementById("ob-username").value = profile.username || "";
    document.getElementById("ob-phone").value = profile.phone || "";
    if (document.getElementById("ob-hide-phone")) document.getElementById("ob-hide-phone").checked = !!profile.hidePhone;
    if (document.getElementById("ob-hide-email")) document.getElementById("ob-hide-email").checked = !!profile.hideEmail;
    document.getElementById("ob-batch-year").value = profile.batchYear || "2027";
    document.getElementById("onboarding-modal").classList.remove("hidden");
  }

  function syncAdminButtonVisibility(profile) {
    const target = profile !== undefined ? profile : window.LuminaFirebase?.profile;
    const isAdmin = !!window.LuminaFirebase?.isSuperAdmin?.(target);
    const adminBtn = document.getElementById("admin-quick-btn");
    if (adminBtn) {
      adminBtn.classList.toggle("hidden", !isAdmin);
      adminBtn.setAttribute("aria-hidden", String(!isAdmin));
    }
    return isAdmin;
  }

  function applyProfileToUI(profile) {
    document.getElementById("top-user-dp").src = profile.dp || "./assets/lumina-logo.png";
    document.getElementById("settings-dp-preview").src = profile.dp || "./assets/lumina-logo.png";
    if (profile.cover) document.getElementById("settings-cover-preview").src = profile.cover;
    document.getElementById("settings-display-name").value = profile.name || "";
    document.getElementById("settings-username").value = profile.username || "";
    if (document.getElementById("settings-phone")) document.getElementById("settings-phone").value = profile.phone || "";
    if (document.getElementById("settings-hide-phone")) document.getElementById("settings-hide-phone").checked = !!profile.hidePhone;
    if (document.getElementById("settings-hide-email")) document.getElementById("settings-hide-email").checked = !!profile.hideEmail;
    if (document.getElementById("settings-batch-year") && profile.batchYear) {
      document.getElementById("settings-batch-year").value = profile.batchYear;
    }
    document.getElementById("settings-bio").value = profile.bio || "";
    syncAdminButtonVisibility(profile);
    renderAccountSwitcher();
  }

  function showSwitchSuccessPopup(profile) {
    const label = profile?.username || profile?.name || profile?.email || "User";
    document.getElementById("lumina-switch-popup")?.remove();
    const pop = document.createElement("div");
    pop.id = "lumina-switch-popup";
    pop.className = "switch-success-popup";
    pop.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span>Successfully switched "${escapeHtml(label)}"</span>`;
    document.body.appendChild(pop);
    setTimeout(() => {
      pop.classList.add("fade-out");
      setTimeout(() => pop.remove(), 200);
    }, 1000);
  }

  function onAccountSwitched(profile) {
    window.LuminaAdmin?.handleAccountChanged?.(profile);
    applyProfileToUI(profile);
    window.LuminaChat?.resetForAccount?.(profile);
    window.LuminaAI?.reloadForAccount?.(profile);
    renderClassesStage();
    showSwitchSuccessPopup(profile);
  }

  function pushNavHistory() {
    try { history.pushState({ lumina: true, view: activeView, nav: { ...navState } }, ""); } catch {}
  }

  function updateBackButton() {
    const btn = document.getElementById("ios-back-btn");
    if (!btn) return;
    const isDeepHome = activeView === "home" && !!navState.year;
    const isOtherView = activeView !== "home";
    const isChatRoom = window.LuminaChat?.isRoomOpen?.();
    btn.classList.toggle("hidden", !(isDeepHome || isOtherView || isChatRoom));
  }

  function handleAppleBack() {
    if (!document.getElementById("media-lightbox").classList.contains("hidden")) {
      window.LuminaLightbox.close(); return;
    }
    if (!document.getElementById("pdf-viewer-modal").classList.contains("hidden")) {
      window.LuminaPDFViewer.close(); return;
    }
    if (!document.getElementById("video-player-modal").classList.contains("hidden")) {
      window.LuminaVideoPlayer.close(); return;
    }
    const openBackdrop = [
      "vpn-popup-modal", "room-info-modal", "msg-context-overlay", "chat-preview-overlay",
      "msg-info-modal", "forward-modal", "user-profile-modal", "status-viewer-modal",
      "status-composer-modal", "new-chat-modal", "admin-lock-modal", "trilingual-info-modal", "phy-books-modal", "lesson-tutes-modal"
    ].find((id) => !document.getElementById(id)?.classList.contains("hidden"));
    if (openBackdrop) {
      if (openBackdrop === "msg-info-modal" && window.LuminaChat?.closeMessageInfoModal) {
        window.LuminaChat.closeMessageInfoModal();
      } else {
        document.getElementById(openBackdrop).classList.add("hidden");
      }
      return;
    }

    if (activeView === "messages" && window.LuminaChat?.isRoomOpen?.()) {
      window.LuminaChat.closeRoom();
      return;
    }
    if (activeView !== "home") {
      switchView("home");
      return;
    }
    if (navState.lessonId) navState.lessonId = null;
    else if (navState.paperSubtype) navState.paperSubtype = null;
    else if (navState.teacherId) navState.teacherId = null;
    else if (navState.category) navState.category = null;
    else if (navState.year) navState.year = null;
    renderClassesStage();
  }

  function switchView(viewName) {
    if (viewName === "admin") {
      const isAdmin = syncAdminButtonVisibility();
      if (!isAdmin) {
        window.LuminaToast?.("Access denied. Administrators only.");
        viewName = "home";
      } else if (!window.LuminaAdmin?.isUnlocked?.()) {
        window.LuminaAdmin?.requestOpenAdmin?.();
        return;
      }
    }
    document.body.classList.toggle("in-messages-view", viewName === "messages");
    if (viewName !== "messages") {
      window.LuminaChat?.stopAllChatMedia?.();
      document.body.classList.remove("in-chat-room");
    } else if (viewName === "messages" && window.LuminaChat?.isRoomOpen?.()) {
      document.body.classList.add("in-chat-room");
    }
    activeView = viewName;
    document.querySelectorAll(".app-view").forEach((v) => v.classList.remove("active"));
    document.getElementById(`view-${viewName}`)?.classList.add("active");
    document.querySelectorAll(".nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === viewName);
    });
    if (viewName === "settings") renderAccountSwitcher();
    updateBackButton();
    pushNavHistory();
  }

  function formatCategoryLabel(catId) {
    const found = window.LuminaSyllabus?.categories?.find((c) => c.id === catId);
    if (found?.label) return found.label;
    return String(catId || "").replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function renderBreadcrumb() {
    const bar = document.getElementById("class-breadcrumb");
    if (!navState.year) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const crumbs = [{ label: "Home", action: () => { navState = { year: null, category: null, teacherId: null, paperSubtype: null, lessonId: null }; renderClassesStage(); } }];
    if (navState.year) {
      crumbs.push({ label: navState.year, action: () => { navState = { year: navState.year, category: null, teacherId: null, paperSubtype: null, lessonId: null }; renderClassesStage(); } });
    }
    if (navState.category) {
      crumbs.push({ label: `${navState.year} ${formatCategoryLabel(navState.category)}`, action: () => { navState.teacherId = null; navState.paperSubtype = null; navState.lessonId = null; renderClassesStage(); } });
    }
    if (navState.teacherId) {
      const t = window.LuminaSyllabus.teachers.find((x) => x.id === navState.teacherId);
      const tLabel = navState.category === "rapid_revision" && t?.rapidRevisionTitle
        ? t.rapidRevisionTitle
        : (t?.name || "Teacher");
      crumbs.push({ label: tLabel, action: () => { navState.paperSubtype = null; navState.lessonId = null; renderClassesStage(); } });
    }
    if (navState.paperSubtype) {
      crumbs.push({ label: navState.paperSubtype === "main" ? "Main Papers" : "Full Papers", action: () => { renderClassesStage(); } });
    }
    if (navState.lessonId === "phy_super_practicals") {
      crumbs.push({ label: "Super Practicals", action: () => { renderClassesStage(); } });
    }

    bar.innerHTML = crumbs.map((c, idx) =>
      `<button class="crumb-btn ${idx === crumbs.length - 1 ? "current" : ""}" data-crumb="${idx}">${c.label}</button>`
    ).join("");
    bar.querySelectorAll("[data-crumb]").forEach((btn) => {
      btn.addEventListener("click", () => crumbs[Number(btn.dataset.crumb)].action());
    });
  }

  function renderClassesStage() {
    renderBreadcrumb();
    updateBackButton();
    const stage = document.getElementById("classes-stage");
    const footer = document.getElementById("home-footer-widgets");
    const vis = getVisibilityConfig();

    if (!navState.year) {
      const visibleYears = window.LuminaSyllabus.years.filter((y) => vis[y]?.visible !== false);
      stage.innerHTML = `
        <div class="year-grid">
          ${visibleYears.map((y) => `
            <button class="year-card" data-year="${y}">
              <div>
                <div class="year-badge">${y}</div>
                <h3>${y} Theory + Revision & Papers</h3>
                <p>2019 New Syllabus • Recordings & PDFs</p>
              </div>
              <i class="fa-solid fa-chevron-right" style="color:var(--accent);"></i>
            </button>
          `).join("")}
        </div>
      `;
      footer.classList.remove("hidden");
      stage.querySelectorAll("[data-year]").forEach((b) => {
        b.addEventListener("click", () => { navState.year = b.dataset.year; pushNavHistory(); renderClassesStage(); });
      });
      return;
    }

    footer.classList.add("hidden");

    if (!navState.category) {
      const yCfg = vis[navState.year] || {};
      const visibleCats = window.LuminaSyllabus.categories.filter(
        (c) => (!c.years || c.years.includes(navState.year)) && yCfg[c.id] !== false
      );
      stage.innerHTML = `
        <div class="category-grid">
          ${visibleCats.map((c) => `
            <button class="class-action-card" data-cat="${c.id}">
              <div class="card-icon-circle"><i class="fa-solid ${c.icon}"></i></div>
              <h3>${navState.year} ${c.label}</h3>
              <p class="muted">${c.desc}</p>
            </button>
          `).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-cat]").forEach((b) => {
        b.addEventListener("click", () => { navState.category = b.dataset.cat; pushNavHistory(); renderClassesStage(); });
      });
      return;
    }

    if (!navState.teacherId) {
      const catLabelUpper = formatCategoryLabel(navState.category).toUpperCase();
      let visibleTeachers = window.LuminaSyllabus.teachers.filter(
        (t) => !t.supports || t.supports[navState.category] !== false
      );
      if (navState.category === "rapid_revision") {
        const order = ["phy_anuradha", "chem_amila"];
        visibleTeachers = [...visibleTeachers].sort((a, b) => {
          const ia = order.indexOf(a.id);
          const ib = order.indexOf(b.id);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
      }
      stage.innerHTML = `
        <div class="teacher-grid">
          ${visibleTeachers.map((t) => {
            const cardTitle = navState.category === "rapid_revision"
              ? (t.rapidRevisionTitle || `${t.subjectName} Rapid Revision - ${t.name}`)
              : t.name;
            return `
            <button class="class-action-card" data-teacher="${t.id}">
              <div class="card-icon-circle" style="color:${t.accent};background:${t.accent}22;">
                <i class="fa-solid ${t.icon}"></i>
              </div>
              <div class="paper-tag" style="align-self:flex-start;">${t.subjectName}</div>
              <h3>${cardTitle}</h3>
              <p class="muted">${navState.year} ${catLabelUpper}${navState.category === "papers" && t.papersSinhalaOnly ? " • Sinhala Medium" : ""}</p>
            </button>
          `;
          }).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-teacher]").forEach((b) => {
        b.addEventListener("click", () => { navState.teacherId = b.dataset.teacher; pushNavHistory(); renderClassesStage(); });
      });
      return;
    }

    const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === navState.teacherId);

    const getItemTimestamp = (item, fallbackIdx) => {
      if (item && typeof item.createdAt === "number") return item.createdAt;
      const m = String(item?.id || "").match(/(\d{10,13})/);
      if (m) return Number(m[1].length === 10 ? Number(m[1]) * 1000 : m[1]);
      return fallbackIdx;
    };

    const sortChronological = (arr) => arr
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => getItemTimestamp(a.item, a.idx) - getItemTimestamp(b.item, b.idx))
      .map((x) => x.item);

    const extractYouTubeId = (url) => {
      if (!url) return null;
      if (window.LuminaVideoPlayer?.extractYouTubeId) {
        return window.LuminaVideoPlayer.extractYouTubeId(url);
      }
      const m = String(url).match(/(?:youtu\.be\/|(?:m\.|www\.|music\.)?youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|live\/|shorts\/|watch\?(?:[^#&]*&)?v=))([A-Za-z0-9_-]{11})/i);
      return m ? m[1] : null;
    };

    // LEVEL 4A: Papers View (Full Papers vs Main Papers split for Physics / Chemistry / Combined Maths)
    if (navState.category === "papers") {
      const key = `${navState.year}_papers_${teacher.id}`;
      const rawPapers = liveResources[key] || [];
      const allPapers = sortChronological(Array.isArray(rawPapers) ? rawPapers : Object.values(rawPapers));
      const isMainPaper = (p) => String(p?.paperType || "").toLowerCase().includes("main");

      if (teacher.splitFullMainPapers && !navState.paperSubtype) {
        const fullCount = allPapers.filter((p) => !isMainPaper(p)).length;
        const mainCount = allPapers.filter((p) => isMainPaper(p)).length;
        stage.innerHTML = `
          <div class="category-grid">
            <button class="class-action-card" data-paper-subtype="full">
              <div class="card-icon-circle" style="color:#38bdf8;background:rgba(56,189,248,0.16);">
                <i class="fa-solid fa-file-circle-check"></i>
              </div>
              <h3>Full Papers</h3>
              <p class="muted">${fullCount} uploaded • MCQ, Essay, Markings &amp; Discussions</p>
            </button>
            <button class="class-action-card" data-paper-subtype="main">
              <div class="card-icon-circle" style="color:#f59e0b;background:rgba(245,158,11,0.16);">
                <i class="fa-solid fa-file-signature"></i>
              </div>
              <h3>Main Papers</h3>
              <p class="muted">${mainCount} uploaded • MCQ, Essay, Markings &amp; Discussions</p>
            </button>
          </div>
        `;
        stage.querySelectorAll("[data-paper-subtype]").forEach((b) => {
          b.addEventListener("click", () => {
            navState.paperSubtype = b.dataset.paperSubtype;
            pushNavHistory();
            renderClassesStage();
          });
        });
        return;
      }

      const papers = teacher.splitFullMainPapers
        ? allPapers.filter((p) => (navState.paperSubtype === "main" ? isMainPaper(p) : !isMainPaper(p)))
        : allPapers;

      if (!papers.length) {
        stage.innerHTML = `
          <div class="glass-card" style="text-align:center;padding:36px 20px;">
            <i class="fa-solid fa-folder-open" style="font-size:2rem;color:var(--accent);margin-bottom:10px;"></i>
            <h3>No Papers Uploaded Yet</h3>
            <p class="muted">Papers for ${navState.year} ${teacher.name} will appear here automatically once published from Admin.</p>
          </div>
        `;
        return;
      }

      stage.innerHTML = papers.map((p) => {
        const cleanSections = (p.sections || [])
          .map((sec) => {
            const norm = normalizePaperSection(sec);
            return { ...sec, cleanLabel: norm.label, sortOrder: norm.order, cleanKind: norm.kind };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder);

        return `
          <div class="paper-card">
            <div class="paper-card-header">
              <div>
                <h3>${p.title}</h3>
                <span class="muted">${p.date || ""}</span>
              </div>
              <span class="paper-tag">${p.paperType || "Paper"}</span>
            </div>
            ${cleanSections.map((sec) => {
              const allowedMediums = teacher.papersSinhalaOnly
                ? Object.entries(sec.mediums || {}).filter(([k]) => k === "sm")
                : Object.entries(sec.mediums || {});
              if (!allowedMediums.length) return "";
              return `
                <div>
                  <div style="font-size:0.8rem;font-weight:800;letter-spacing:0.04em;margin-bottom:8px;color:var(--accent);">${sec.cleanLabel}</div>
                  <div class="medium-btn-group">
                    ${allowedMediums.map(([medKey, url]) => {
                      const medLabel = window.LuminaSyllabus.mediumLabels[medKey] || medKey.toUpperCase();
                      if (sec.cleanKind === "video") {
                        const btnText = sec.cleanLabel === "PAPER DISCUSSION"
                          ? "Watch Discussion via YouTube"
                          : `Watch ${sec.cleanLabel}`;
                        return `<button class="resource-btn video" data-open-video="${url}" data-res-title="${p.title} — ${sec.cleanLabel}"><i class="fa-brands fa-youtube"></i> ${btnText}</button>`;
                      }
                      return `<button class="resource-btn" data-open-pdf="${url}" data-res-title="${p.title} — ${sec.cleanLabel} (${medLabel})"><i class="fa-solid fa-file-pdf"></i> ${medLabel}</button>`;
                    }).join("")}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        `;
      }).join("");

      bindResourceTriggers(stage);
      return;
    }

    if (!navState.lessonId) {
      const lessons = getSyllabusForSubject(teacher.subjectId);
      const countUploaded = (lId) => {
        const k = `${navState.year}_${navState.category}_${teacher.id}_${lId}`;
        const raw = liveResources[k] || [];
        const arr = Array.isArray(raw) ? raw : Object.values(raw);
        return arr.filter(Boolean).length;
      };
      const renderCountBadge = (cnt) => cnt > 0
        ? `<span class="lesson-count-pill"><i class="fa-solid fa-circle-play"></i> ${cnt} ${cnt === 1 ? "Lesson" : "Lessons"}</span>`
        : `<span class="lesson-count-pill empty">0 Lessons</span>`;

      const catLabelUpper = formatCategoryLabel(navState.category).toUpperCase();
      const spCount = teacher.hasSuperPracticals ? countUploaded("phy_super_practicals") : 0;
      const superPracticalsHtml = teacher.hasSuperPracticals ? `
        <div class="lesson-row super-practicals-row" data-lesson-id="phy_super_practicals">
          <div style="display:flex;align-items:center;gap:12px;">
            <div class="lesson-num" style="background:var(--accent-grad);color:#fff;"><i class="fa-solid fa-flask-vial"></i></div>
            <div>
              <div class="super-practicals-badge"><i class="fa-solid fa-star"></i> Special Practicals</div>
              <div style="font-weight:800;">Super Practicals — සුපිරි ප්‍රායෝගික පරීක්ෂණ</div>
              <div class="lesson-sub-meta">
                ${renderCountBadge(spCount)}
                <span class="muted" style="font-size:0.76rem;">${navState.year} ${catLabelUpper} • ${teacher.name}</span>
              </div>
            </div>
          </div>
          <i class="fa-solid fa-chevron-right" style="color:var(--accent);"></i>
        </div>
      ` : "";
      stage.innerHTML = `
        <div class="lesson-list">
          ${superPracticalsHtml}
          ${lessons.map((l, idx) => {
            const cnt = countUploaded(l.id);
            return `
            <div class="lesson-row" data-lesson-id="${l.id}">
              <div style="display:flex;align-items:center;gap:12px;">
                <div class="lesson-num">${String(idx + 1).padStart(2, "0")}</div>
                <div>
                  <div style="font-weight:700;">${l.title}</div>
                  <div class="lesson-sub-meta">
                    ${renderCountBadge(cnt)}
                    <span class="muted" style="font-size:0.76rem;">${navState.year} ${catLabelUpper} • ${teacher.name}</span>
                  </div>
                </div>
              </div>
              <i class="fa-solid fa-chevron-right" style="color:var(--text-secondary);"></i>
            </div>
          `;
          }).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-lesson-id]").forEach((row) => {
        row.addEventListener("click", () => { navState.lessonId = row.dataset.lessonId; pushNavHistory(); renderClassesStage(); });
      });
      return;
    }

    const lessonKey = `${navState.year}_${navState.category}_${teacher.id}_${navState.lessonId}`;
    const rawItems = liveResources[lessonKey] || [];
    const items = sortChronological(Array.isArray(rawItems) ? rawItems : Object.values(rawItems));
    const rawLessonTutes = liveLessonTutes[lessonKey] || [];
    const sharedTutes = Array.isArray(rawLessonTutes) ? rawLessonTutes : Object.values(rawLessonTutes);

    const buildTuteListForItem = (item) => {
      const list = [];
      const seen = new Set();
      sharedTutes.forEach((t) => {
        if (t && t.url && !seen.has(t.url)) {
          list.push(t);
          seen.add(t.url);
        }
      });
      if (item.pdfUrl && !seen.has(item.pdfUrl)) {
        list.push({ id: item.id + "_pdf", name: `${item.title} — Tute`, url: item.pdfUrl, date: item.date || "" });
        seen.add(item.pdfUrl);
      }
      return list;
    };

    const showPhyBooksBanner = teacher.hasShadowReviewBooks && navState.lessonId !== "phy_super_practicals";
    const phyBooksBannerHtml = showPhyBooksBanner ? `
      <button type="button" class="phy-books-banner-btn" id="open-phy-books-btn">
        <div class="phy-books-icon"><i class="fa-solid fa-book-bookmark"></i></div>
        <div class="phy-books-text">
          <div class="phy-books-title">Download Shadows &amp; MCQ REVIEW BOOKS</div>
          <div class="phy-books-si">(සෙවනැලි ප්‍රශ්න හා බහුවරණ විවරණ පොත් Download කරගැනීමට හා බැලීමට)</div>
        </div>
        <i class="fa-solid fa-chevron-right" style="color:var(--accent);"></i>
      </button>
    ` : "";

    stage.innerHTML = phyBooksBannerHtml + (items.length
      ? items.map((item, idx) => {
          const ytId = extractYouTubeId(item.videoUrl);
          const thumbUrl = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : "";
          const tutesForCard = buildTuteListForItem(item);
          const tuteBtnLabel = tutesForCard.length > 1
            ? `View / Download Tutes (${tutesForCard.length})`
            : "View / Download Tute";
          const safeTitle = escapeHtml(item.title || "");
          const safeVideoUrl = escapeHtml(item.videoUrl || "");
          const safeDate = escapeHtml(item.date || "");

          return `
            <div class="paper-card rec-card-layout">
              ${thumbUrl ? `
                <div class="yt-thumb-preview" data-open-video="${safeVideoUrl}" data-res-title="${safeTitle}" title="Watch ${safeTitle}">
                  <img src="${thumbUrl}" alt="${safeTitle}" loading="lazy" />
                  <div class="yt-thumb-play"><i class="fa-solid fa-play"></i></div>
                </div>
              ` : ""}
              <div class="rec-card-body">
                <div class="paper-card-header" style="margin-bottom:8px;">
                  <div>
                    <h3>${safeTitle}</h3>
                    <span class="muted">${safeDate}</span>
                  </div>
                </div>
                <div class="medium-btn-group">
                  ${item.videoUrl ? `<button class="resource-btn video" data-open-video="${safeVideoUrl}" data-res-title="${safeTitle}"><i class="fa-solid fa-play"></i> Watch Recording</button>` : ""}
                  ${tutesForCard.length ? `<button class="resource-btn" data-open-tutes-idx="${idx}"><i class="fa-solid fa-file-pdf"></i> ${tuteBtnLabel}</button>` : ""}
                </div>
              </div>
            </div>
          `;
        }).join("")
      : `
        <div class="glass-card" style="text-align:center;padding:36px 20px;">
          <i class="fa-solid fa-video" style="font-size:2rem;color:var(--accent);margin-bottom:10px;"></i>
          <h3>No Recordings Yet</h3>
          <p class="muted">Recordings and tutes for this lesson will appear here once published from Admin.</p>
        </div>
      `);

    if (showPhyBooksBanner) {
      document.getElementById("open-phy-books-btn")?.addEventListener("click", () => {
        const lessonObj = getSyllabusForSubject(teacher.subjectId).find((l) => l.id === navState.lessonId);
        openPhyBooksModal(lessonKey, lessonObj?.title || "Physics Lesson");
      });
    }

    stage.querySelectorAll("[data-open-tutes-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = items[Number(btn.dataset.openTutesIdx)];
        if (!item) return;
        openLessonTutesModal(item.title, buildTuteListForItem(item));
      });
    });

    bindResourceTriggers(stage);
  }

  async function downloadTuteDirect(url, name) {
    const safeName = (name || "Lumina_Tute").replace(/[^a-zA-Z0-9 _.-]/g, "").trim() + ".pdf";
    window.LuminaToast?.(`Downloading ${safeName}...`);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Fetch blocked");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 8000);
    } catch {
      window.open(url, "_blank", "noopener");
    }
  }

  function openLessonTutesModal(lessonTitle, tutes) {
    const modal = document.getElementById("lesson-tutes-modal");
    const listEl = document.getElementById("lt-tutes-list");
    const titleEl = document.getElementById("lt-modal-title");
    if (!modal || !listEl) return;

    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-book"></i> ${lessonTitle || "Lesson Tutes"}`;
    listEl.innerHTML = tutes.map((t, i) => `
      <div class="tute-list-row">
        <div class="tute-list-info">
          <div class="tute-list-name"><i class="fa-solid fa-file-pdf" style="color:#ff453a;margin-right:6px;"></i>${t.name || `Unit Tute ${i + 1}`}</div>
          ${t.date ? `<div class="muted" style="font-size:0.74rem;margin-top:2px;">${t.date}</div>` : ""}
        </div>
        <div class="tute-list-actions">
          <button type="button" class="btn-primary sm" data-lt-view="${i}"><i class="fa-solid fa-eye"></i> View</button>
          <button type="button" class="btn-glass sm" data-lt-dl="${i}"><i class="fa-solid fa-download"></i> Download</button>
        </div>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-lt-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = tutes[Number(btn.dataset.ltView)];
        if (!t) return;
        modal.classList.add("hidden");
        window.LuminaPDFViewer.open(t.url, t.name || "Lumina Tute");
      });
    });

    listEl.querySelectorAll("[data-lt-dl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = tutes[Number(btn.dataset.ltDl)];
        if (t) downloadTuteDirect(t.url, t.name);
      });
    });

    modal.classList.remove("hidden");
  }

  let activePhyBooksKey = "";
  let activePhyBooksTab = "shadow";

  function renderPhyBooksTab(bookType) {
    activePhyBooksTab = bookType;
    document.querySelectorAll("[data-phy-book-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.phyBookTab === bookType);
    });
    const listEl = document.getElementById("phy-books-list");
    if (!listEl) return;

    const raw = liveLessonTutes[`${activePhyBooksKey}__${bookType}`] || [];
    const books = Array.isArray(raw) ? raw : Object.values(raw);
    const label = bookType === "shadow" ? "Shadow Book" : "Mcq Review Book";

    if (!books.length) {
      listEl.innerHTML = `
        <div class="muted" style="text-align:center;padding:22px 12px;font-size:0.86rem;">
          No ${label} PDF uploaded for this lesson yet.
        </div>
      `;
      return;
    }

    listEl.innerHTML = books.map((b, i) => `
      <div class="tute-list-row">
        <div class="tute-list-info">
          <div class="tute-list-name"><i class="fa-solid fa-file-pdf" style="color:#ff453a;margin-right:6px;"></i>${b.name || `${label} ${i + 1}`}</div>
          ${b.date ? `<div class="muted" style="font-size:0.74rem;margin-top:2px;">${b.date}</div>` : ""}
        </div>
        <div class="tute-list-actions">
          <button type="button" class="btn-primary sm" data-pb-view="${i}"><i class="fa-solid fa-eye"></i> View</button>
          <button type="button" class="btn-glass sm" data-pb-dl="${i}"><i class="fa-solid fa-download"></i> Download</button>
        </div>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-pb-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const b = books[Number(btn.dataset.pbView)];
        if (b?.url) window.LuminaPDFViewer.open(b.url, b.name || label);
      });
    });
    listEl.querySelectorAll("[data-pb-dl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const b = books[Number(btn.dataset.pbDl)];
        if (b?.url) downloadTuteDirect(b.url, b.name || label);
      });
    });
  }

  function openPhyBooksModal(lessonKey, lessonTitle) {
    activePhyBooksKey = lessonKey;
    const modal = document.getElementById("phy-books-modal");
    const titleEl = document.getElementById("phy-books-modal-title");
    if (!modal) return;
    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-book-bookmark"></i> ${lessonTitle}`;
    renderPhyBooksTab("shadow");
    modal.classList.remove("hidden");
  }

  function bindGlobalSearch() {
    const input = document.getElementById("global-search-input");
    const clearBtn = document.getElementById("global-search-clear");
    const resultsBox = document.getElementById("global-search-results");
    if (!input || !resultsBox) return;

    const runSearch = () => {
      const q = input.value.trim().toLowerCase();
      clearBtn?.classList.toggle("hidden", !q);
      if (q.length < 2) {
        resultsBox.classList.add("hidden");
        resultsBox.innerHTML = "";
        return;
      }

      const matches = [];
      const teacherMap = Object.fromEntries(window.LuminaSyllabus.teachers.map((t) => [t.id, t]));
      const activeYear = navState.year || "2027";

      // 1. Search uploaded Papers & Recordings in liveResources
      Object.entries(liveResources || {}).forEach(([resKey, rawVal]) => {
        const arr = Array.isArray(rawVal) ? rawVal : Object.values(rawVal || {});
        if (!arr.length) return;
        const parts = resKey.split("_");
        const year = parts[0];
        let cat = parts[1];
        let restIdx = 2;
        if (cat === "rapid" && parts[2] === "revision") {
          cat = "rapid_revision";
          restIdx = 3;
        }
        if (!year || !cat) return;

        let teacherId = "";
        let lessonId = "";
        const rest = parts.slice(restIdx).join("_");
        const matchedTeacher = window.LuminaSyllabus.teachers.find((t) => rest === t.id || rest.startsWith(`${t.id}_`));
        if (matchedTeacher) {
          teacherId = matchedTeacher.id;
          lessonId = rest.length > teacherId.length ? rest.slice(teacherId.length + 1) : "";
        }

        const catDisplay = formatCategoryLabel(cat);
        arr.forEach((item) => {
          if (!item) return;
          const title = String(item.title || "");
          const hay = `${title} ${matchedTeacher?.name || ""} ${matchedTeacher?.subjectName || ""} ${year} ${catDisplay} ${cat}`.toLowerCase();
          if (hay.includes(q)) {
            const isMain = String(item.paperType || "").toLowerCase().includes("main");
            matches.push({
              kind: cat === "papers" ? "paper" : "rec",
              badge: cat === "papers" ? (isMain ? "Main Paper" : "Full Paper") : `${year} ${catDisplay.toUpperCase()}`,
              title,
              sub: `${year} • ${matchedTeacher?.subjectName || ""} — ${matchedTeacher?.name || ""}`,
              action: () => {
                navState = {
                  year,
                  category: cat,
                  teacherId: teacherId || null,
                  paperSubtype: cat === "papers" && matchedTeacher?.splitFullMainPapers ? (isMain ? "main" : "full") : null,
                  lessonId: cat === "papers" ? null : (lessonId || null)
                };
                resultsBox.classList.add("hidden");
                switchView("home");
                renderClassesStage();
              }
            });
          }
        });
      });

      // 2. Search Bilingual Syllabus Lessons & Super Practicals
      window.LuminaSyllabus.teachers.forEach((t) => {
        if (t.hasSuperPracticals && ("super practicals සුපිරි ප්‍රායෝගික පරීක්ෂණ physics " + t.name).toLowerCase().includes(q)) {
          matches.push({
            kind: "lesson",
            badge: "Practicals",
            title: "Super Practicals — සුපිරි ප්‍රායෝගික පරීක්ෂණ",
            sub: `${activeYear} Theory • ${t.name} (Physics)`,
            action: () => {
              navState = { year: activeYear, category: "theory", teacherId: t.id, paperSubtype: null, lessonId: "phy_super_practicals" };
              resultsBox.classList.add("hidden");
              switchView("home");
              renderClassesStage();
            }
          });
        }
        const lessons = getSyllabusForSubject(t.subjectId);
        lessons.forEach((l) => {
          const hay = `${l.title} ${t.subjectName} ${t.name}`.toLowerCase();
          if (hay.includes(q)) {
            matches.push({
              kind: "lesson",
              badge: t.subjectName,
              title: l.title,
              sub: `${activeYear} Theory • ${t.name}`,
              action: () => {
                navState = { year: activeYear, category: "theory", teacherId: t.id, paperSubtype: null, lessonId: l.id };
                resultsBox.classList.add("hidden");
                switchView("home");
                renderClassesStage();
              }
            });
          }
        });
      });

      const top = matches.slice(0, 18);
      if (!top.length) {
        resultsBox.innerHTML = `<div class="muted" style="padding:14px;text-align:center;font-size:0.84rem;">No lessons, recordings, or papers matched "${input.value.trim()}".</div>`;
      } else {
        resultsBox.innerHTML = top.map((m, idx) => `
          <button type="button" class="search-result-item" data-sr-idx="${idx}">
            <div style="min-width:0;flex:1;">
              <div class="search-result-title">${m.title}</div>
              <div class="search-result-sub">${m.sub}</div>
            </div>
            <span class="search-type-pill ${m.kind}">${m.badge}</span>
          </button>
        `).join("");
        resultsBox.querySelectorAll("[data-sr-idx]").forEach((btn) => {
          btn.addEventListener("click", () => top[Number(btn.dataset.srIdx)]?.action());
        });
      }
      resultsBox.classList.remove("hidden");
    };

    input.addEventListener("input", runSearch);
    clearBtn?.addEventListener("click", () => {
      input.value = "";
      clearBtn.classList.add("hidden");
      resultsBox.classList.add("hidden");
      resultsBox.innerHTML = "";
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#global-search-wrap")) {
        resultsBox.classList.add("hidden");
      }
    });
  }

  function bindResourceTriggers(root) {
    root.querySelectorAll("[data-open-pdf]").forEach((btn) => {
      btn.addEventListener("click", () => window.LuminaPDFViewer.open(btn.dataset.openPdf, btn.dataset.resTitle));
    });
    root.querySelectorAll("[data-open-video]").forEach((btn) => {
      btn.addEventListener("click", () => window.LuminaVideoPlayer.open(btn.dataset.openVideo, btn.dataset.resTitle));
    });
  }

  function renderHomeFooterWidgets() {
    const links = getSocialAndDownloadLinks();
    const dlBox = document.getElementById("download-buttons-container");
    if (dlBox) {
      dlBox.innerHTML = `
        <a class="download-btn" href="${links.android}" target="_blank" rel="noopener"><i class="fa-brands fa-android"></i> Android APK</a>
        <a class="download-btn" href="${links.ios}" target="_blank" rel="noopener"><i class="fa-brands fa-apple"></i> iOS IPA</a>
        <a class="download-btn" href="${links.windows}" target="_blank" rel="noopener"><i class="fa-brands fa-windows"></i> Windows Store</a>
      `;
    }
    const socBox = document.getElementById("social-buttons-container");
    if (socBox) {
      socBox.innerHTML = `
        <a class="social-pill" href="${links.tiktok}" target="_blank" rel="noopener"><i class="fa-brands fa-tiktok"></i> TikTok</a>
        <a class="social-pill" href="${links.whatsapp}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>
        <a class="social-pill" href="${links.telegram}" target="_blank" rel="noopener"><i class="fa-brands fa-telegram"></i> Telegram</a>
        <a class="social-pill" href="${links.instagram}" target="_blank" rel="noopener"><i class="fa-brands fa-instagram"></i> Instagram</a>
        <a class="social-pill" href="${links.facebook}" target="_blank" rel="noopener"><i class="fa-brands fa-facebook"></i> Facebook</a>
      `;
    }
  }

  function renderAccountSwitcher() {
    const box = document.getElementById("account-switcher-list");
    if (!box) return;
    const saved = window.LuminaFirebase.getSavedAccounts
      ? window.LuminaFirebase.getSavedAccounts()
      : JSON.parse(localStorage.getItem("lumina_saved_accounts") || "[]");
    const activeEmail = (window.LuminaFirebase.profile?.email || "").toLowerCase();
    const activeUid = window.LuminaFirebase.profile?.uid || "";

    if (!saved.length) {
      box.innerHTML = `<div class="muted" style="font-size:0.84rem;">Sign in with up to 3 accounts to switch between them quickly.</div>`;
      return;
    }

    box.innerHTML = saved.map((acc, idx) => {
      const isCurrent = (acc.uid && acc.uid === activeUid) || (acc.email && acc.email.toLowerCase() === activeEmail);
      const handleStr = acc.username ? `@${acc.username} • ` : "";
      return `
        <div class="account-switch-row" style="${isCurrent ? "border-color:rgba(10,132,255,0.45);background:rgba(10,132,255,0.08);" : ""}">
          <img src="${acc.dp || "./assets/lumina-logo.png"}" alt="" />
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${acc.name || "Lumina User"}</div>
            <div class="muted" style="font-size:0.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${handleStr}${acc.email || ""}</div>
          </div>
          ${isCurrent
            ? '<span class="paper-tag">Active</span>'
            : `<div style="display:flex;gap:6px;flex-shrink:0;">
                <button class="btn-primary sm" data-switch-idx="${idx}" style="padding:6px 12px;">Switch</button>
                <button class="icon-btn sm" data-remove-acc="${acc.email || acc.uid}" title="Remove"><i class="fa-solid fa-xmark"></i></button>
              </div>`}
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-switch-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const acc = saved[Number(btn.dataset.switchIdx)];
        if (acc) window.LuminaFirebase.switchToAccount(acc);
      });
    });
    box.querySelectorAll("[data-remove-acc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.LuminaFirebase.removeSavedAccount?.(btn.dataset.removeAcc);
      });
    });
  }

  async function globalRefresh() {
    const btn = document.getElementById("global-refresh-btn");
    const icon = btn?.querySelector("i");
    icon?.classList.add("fa-spin");

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      try {
        const [resSnap, cfgSnap] = await Promise.all([
          window.LuminaFirebase.db.ref("resources").once("value"),
          window.LuminaFirebase.db.ref("config").once("value")
        ]);
        if (resSnap.val()) liveResources = { ...window.LuminaSyllabus.sampleResources, ...resSnap.val() };
        applyRemoteConfig(cfgSnap.val());
        renderClassesStage();
        renderHomeFooterWidgets();
        window.LuminaChat?.renderChatList?.();
        window.LuminaToast?.("Refreshed latest recordings, papers & chats!");
      } catch {
        window.LuminaToast?.("Refresh failed. Check your connection.");
      }
    } else {
      renderClassesStage();
      window.LuminaToast?.("Refreshed!");
    }

    setTimeout(() => icon?.classList.remove("fa-spin"), 600);
  }

  function applyRemoteConfig(cfg) {
    if (!cfg) return;
    if (cfg.visibility) localStorage.setItem("lumina_visibility", JSON.stringify(cfg.visibility));
    if (cfg.syllabus) localStorage.setItem("lumina_custom_syllabus", JSON.stringify(cfg.syllabus));
    if (cfg.links) localStorage.setItem("lumina_links", JSON.stringify(cfg.links));
    if (cfg.infoBox) localStorage.setItem("lumina_info_box", JSON.stringify(cfg.infoBox));
    if (cfg.integrations) localStorage.setItem("lumina_integrations", JSON.stringify(cfg.integrations));
    if (cfg.uiDesign && !localStorage.getItem("lumina_user_ui_design")) applyUiDesign(cfg.uiDesign);
    if (cfg.uiColor) applyUiColor(cfg.uiColor);
  }

  function initAnimations() {
    const glow = document.getElementById("cursor-glow");
    if (glow && window.matchMedia("(pointer: fine)").matches) {
      window.addEventListener("mousemove", (e) => {
        glow.style.transform = `translate(${e.clientX - 180}px, ${e.clientY - 180}px)`;
      }, { passive: true });
    }

    document.addEventListener("click", (e) => {
      const target = e.target.closest("button, .year-card, .class-action-card, .lesson-row, .chat-item, .resource-btn");
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const ripple = document.createElement("span");
      ripple.className = "click-ripple";
      const size = Math.max(rect.width, rect.height);
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      if (getComputedStyle(target).position === "static") target.style.position = "relative";
      target.style.overflow = "hidden";
      target.appendChild(ripple);
      setTimeout(() => ripple.remove(), 550);
    });

    let swipeStartX = 0;
    let swipeStartY = 0;
    document.addEventListener("touchstart", (e) => {
      swipeStartX = e.touches[0].clientX;
      swipeStartY = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener("touchend", (e) => {
      if (swipeStartX > 30) return;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const dy = Math.abs(e.changedTouches[0].clientY - swipeStartY);
      if (dx > 65 && dy < 50) handleAppleBack();
    }, { passive: true });

    window.addEventListener("popstate", () => handleAppleBack());
  }

  function bindGlobalUI() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.nav));
    });
    document.getElementById("ios-back-btn")?.addEventListener("click", handleAppleBack);
    document.getElementById("global-refresh-btn")?.addEventListener("click", globalRefresh);

    document.getElementById("brand-home-trigger")?.addEventListener("click", () => {
      navState = { year: null, category: null, teacherId: null, paperSubtype: null, lessonId: null };
      switchView("home");
      renderClassesStage();
    });

    document.getElementById("open-info-btn")?.addEventListener("click", openTrilingualInfoBox);
    document.getElementById("close-lesson-tutes-modal")?.addEventListener("click", () => {
      document.getElementById("lesson-tutes-modal")?.classList.add("hidden");
    });
    document.getElementById("close-phy-books-modal")?.addEventListener("click", () => {
      document.getElementById("phy-books-modal")?.classList.add("hidden");
    });
    document.querySelectorAll("[data-phy-book-tab]").forEach((btn) => {
      btn.addEventListener("click", () => renderPhyBooksTab(btn.dataset.phyBookTab));
    });
    bindGlobalSearch();
    document.getElementById("close-info-modal")?.addEventListener("click", () => {
      document.getElementById("trilingual-info-modal").classList.add("hidden");
    });
    document.getElementById("ack-info-modal")?.addEventListener("click", () => {
      document.getElementById("trilingual-info-modal").classList.add("hidden");
    });

    document.getElementById("close-media-lightbox")?.addEventListener("click", () => window.LuminaLightbox.close());
    document.getElementById("media-lightbox")?.addEventListener("click", (e) => {
      if (e.target.id === "media-lightbox") window.LuminaLightbox.close();
    });

    document.querySelectorAll("[data-lang]").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll("[data-lang]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const lang = tab.dataset.lang;
        document.querySelectorAll("[data-lang-block]").forEach((blk) => {
          blk.classList.toggle("hidden", lang !== "all" && blk.dataset.langBlock !== lang);
        });
      });
    });

    document.getElementById("admin-quick-btn")?.addEventListener("click", () => {
      if (!syncAdminButtonVisibility()) {
        window.LuminaToast?.("Access denied. Administrators only.");
        return;
      }
      window.LuminaAdmin?.requestOpenAdmin?.();
    });

    // Notification Bell Center (v6.0)
    function renderNotificationsModal() {
      const listEl = document.getElementById("notif-modal-list");
      const badge = document.getElementById("notif-badge");
      if (!listEl) return;
      const items = [];

      // 1. Unread / Offline Missed Chat Messages
      const unreadChats = window.LuminaChat?.getUnreadNotifications?.() || [];
      unreadChats.forEach((u) => {
        items.push({
          type: "chat",
          roomId: u.roomId,
          icon: "fa-comment-dots",
          title: `${u.roomName} (${u.count} new)`,
          body: u.lastText || "New message",
          time: u.lastTs ? new Date(u.lastTs).toLocaleString() : "",
        });
      });

      // 2. Active Official InfoBox Notice
      const info = getInfoBoxConfig();
      if (info && info.enabled && (info.title || info.si || info.en)) {
        items.push({
          type: "info",
          icon: "fa-bullhorn",
          title: info.title || "Official Notice",
          body: (info.si || info.en || "").slice(0, 140),
          time: "Announcement",
        });
      }

      if (badge) badge.classList.toggle("hidden", unreadChats.length === 0);

      if (!items.length) {
        listEl.innerHTML = `<div class="muted" style="text-align:center;padding:24px 10px;">🎉 අලුත් Notifications මොකුත් නැහැ!</div>`;
        return;
      }

      listEl.innerHTML = items.map((it, idx) => `
        <div class="notif-item-row" data-notif-idx="${idx}">
          <div style="width:34px;height:34px;border-radius:10px;background:var(--accent-grad);color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <i class="fa-solid ${it.icon}"></i>
          </div>
          <div style="min-width:0;flex:1;">
            <div style="font-size:0.9rem;font-weight:700;">${String(it.title).replace(/</g, "&lt;")}</div>
            <div class="muted" style="font-size:0.8rem;margin-top:2px;word-break:break-word;">${String(it.body).replace(/</g, "&lt;")}</div>
            <div style="font-size:0.7rem;opacity:0.6;margin-top:3px;">${it.time}</div>
          </div>
        </div>
      `).join("");

      listEl.querySelectorAll(".notif-item-row").forEach((row) => {
        row.addEventListener("click", () => {
          const it = items[Number(row.dataset.notifIdx)];
          document.getElementById("notifications-modal")?.classList.add("hidden");
          if (it?.type === "chat" && it.roomId) {
            switchView("messages");
            setTimeout(() => window.LuminaChat?.openRoom?.(it.roomId), 80);
          } else if (it?.type === "info") {
            openTrilingualInfoBox();
          }
        });
      });
    }

    document.getElementById("notif-bell-btn")?.addEventListener("click", () => {
      renderNotificationsModal();
      document.getElementById("notifications-modal")?.classList.remove("hidden");
    });
    document.getElementById("close-notif-modal")?.addEventListener("click", () => {
      document.getElementById("notifications-modal")?.classList.add("hidden");
    });
    document.getElementById("notifications-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "notifications-modal") e.currentTarget.classList.add("hidden");
    });
    document.getElementById("notif-enable-push-btn")?.addEventListener("click", async () => {
      const tok = await window.LuminaFirebase?.requestPushToken?.();
      window.LuminaToast?.(tok ? "Push notifications enabled!" : "Browser notification permission required.");
    });
    document.getElementById("notif-mark-read-btn")?.addEventListener("click", () => {
      document.getElementById("notif-badge")?.classList.add("hidden");
      document.getElementById("notifications-modal")?.classList.add("hidden");
      window.LuminaToast?.("Notifications marked as read.");
    });
    document.getElementById("top-profile-btn")?.addEventListener("click", () => switchView("settings"));

    document.getElementById("enable-push-btn")?.addEventListener("click", async () => {
      const tok = await window.LuminaFirebase.requestPushToken();
      window.LuminaToast?.(tok ? "Push notifications enabled!" : "Permission not granted.");
    });

    document.getElementById("toggle-theme-btn")?.addEventListener("click", (e) => {
      const html = document.documentElement;
      const next = html.dataset.theme === "dark" ? "light" : "dark";
      html.dataset.theme = next;
      e.currentTarget.innerHTML = next === "dark"
        ? `<i class="fa-solid fa-moon"></i> Dark`
        : `<i class="fa-solid fa-sun"></i> Light`;
    });

    document.getElementById("privacy-last-seen")?.addEventListener("change", (e) => {
      localStorage.setItem("lumina_privacy_last_seen", e.target.value);
      const p = window.LuminaFirebase.profile;
      if (p && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        window.LuminaFirebase.db.ref(`users/${p.uid}/privacy/lastSeen`).set(e.target.value).catch(() => {});
      }
      window.LuminaToast?.("Last Seen privacy updated.");
    });
    document.getElementById("privacy-read-receipts")?.addEventListener("change", (e) => {
      localStorage.setItem("lumina_privacy_read_receipts", String(e.target.checked));
      const p = window.LuminaFirebase.profile;
      if (p && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        window.LuminaFirebase.db.ref(`users/${p.uid}/privacy/readReceipts`).set(e.target.checked).catch(() => {});
      }
    });

    document.getElementById("add-switch-account-btn")?.addEventListener("click", () => { window.LuminaOpenAddAccountModal?.(); });

    document.getElementById("save-profile-btn")?.addEventListener("click", async () => {
      const p = window.LuminaFirebase.profile;
      p.name = document.getElementById("settings-display-name").value.trim() || p.name;
      p.username = document.getElementById("settings-username").value.trim().replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_") || p.username;
      p.phone = document.getElementById("settings-phone").value.trim();
      p.hidePhone = !!document.getElementById("settings-hide-phone")?.checked;
      p.hideEmail = !!document.getElementById("settings-hide-email")?.checked;
      p.batchYear = document.getElementById("settings-batch-year").value;
      p.bio = document.getElementById("settings-bio").value.trim();
      window.LuminaFirebase.setProfile(p);
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({
          name: p.name, username: p.username, phone: p.phone, hidePhone: p.hidePhone, hideEmail: p.hideEmail, batchYear: p.batchYear, bio: p.bio, dp: p.dp, cover: p.cover || ""
        });
      }
      window.LuminaToast?.("Profile updated!");
    });

    async function compressBlobToCompactDataUrl(blob, maxW, maxH, quality = 0.74) {
      return new Promise((resolve) => {
        try {
          const objUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            try {
              const scale = Math.min(1, maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
              const w = Math.max(1, Math.round((img.naturalWidth || maxW) * scale));
              const h = Math.max(1, Math.round((img.naturalHeight || maxH) * scale));
              const c = document.createElement("canvas");
              c.width = w; c.height = h;
              const ctx = c.getContext("2d");
              ctx.drawImage(img, 0, 0, w, h);
              const dataUrl = c.toDataURL("image/jpeg", quality);
              URL.revokeObjectURL(objUrl);
              resolve(dataUrl);
            } catch (_) {
              URL.revokeObjectURL(objUrl);
              resolve(null);
            }
          };
          img.onerror = () => { URL.revokeObjectURL(objUrl); resolve(null); };
          img.src = objUrl;
        } catch (_) {
          resolve(null);
        }
      });
    }

    document.getElementById("settings-dp-file")?.addEventListener("change", async (e) => {
      const rawFile = e.target.files?.[0];
      e.target.value = "";
      if (!rawFile) return;
      let file = rawFile;
      let fallbackDataUrl = null;
      if (window.LuminaCropper?.open) {
        const cropped = await window.LuminaCropper.open({ file: rawFile, shape: "circle", title: "Move and scale" });
        if (!cropped) return;
        file = cropped instanceof Blob ? cropped : (cropped.file || rawFile);
        fallbackDataUrl = cropped?.dataUrl || null;
      }
      const p = window.LuminaFirebase.profile;
      if (!p?.uid) return window.LuminaToast?.("Please sign in first.");
      const compactFallback = await compressBlobToCompactDataUrl(file, 360, 360, 0.74) || fallbackDataUrl;
      window.LuminaToast?.("Uploading profile photo...");
      let finalUrl = null;
      try {
        const uploaded = await window.LuminaChat.uploadFileToR2(file, "avatars");
        if (uploaded && /^https?:\/\//i.test(uploaded)) {
          finalUrl = uploaded;
        } else {
          finalUrl = compactFallback || uploaded;
        }
      } catch (_) {
        finalUrl = compactFallback;
      }
      if (!finalUrl) return window.LuminaToast?.("Profile photo upload failed. Please try another photo.");
      p.dp = finalUrl;
      window.LuminaFirebase.setProfile(p);
      const dpPrev = document.getElementById("settings-dp-preview");
      const topDp = document.getElementById("top-user-dp");
      if (dpPrev) dpPrev.src = finalUrl;
      if (topDp) topDp.src = finalUrl;
      window.LuminaFirebase.saveAccountToSwitcher?.(p);
      let synced = false;
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        try {
          await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({ dp: finalUrl, updatedAt: Date.now() });
          synced = true;
        } catch (err1) {
          // Retry with ultra-compact JPEG guaranteed to fit Firebase RTDB rules/size
          const tinyDp = await compressBlobToCompactDataUrl(file, 160, 160, 0.56);
          if (tinyDp) {
            try {
              await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({ dp: tinyDp, updatedAt: Date.now() });
              finalUrl = tinyDp;
              p.dp = tinyDp;
              window.LuminaFirebase.setProfile(p);
              if (dpPrev) dpPrev.src = tinyDp;
              if (topDp) topDp.src = tinyDp;
              window.LuminaFirebase.saveAccountToSwitcher?.(p);
              synced = true;
            } catch (err2) {
              console.error("DP sync failed:", err2);
            }
          }
        }
      } else {
        synced = true;
      }
      window.LuminaChat?.syncMyAvatarToRooms?.("dp", finalUrl);
      renderAccountSwitcher();
      window.LuminaToast?.(synced ? "Profile photo updated for everyone!" : "Saved locally, but could not sync to server.");
    });

    document.getElementById("settings-cover-file")?.addEventListener("change", async (e) => {
      const rawFile = e.target.files?.[0];
      e.target.value = "";
      if (!rawFile) return;
      let file = rawFile;
      let fallbackDataUrl = null;
      if (window.LuminaCropper?.open) {
        const cropped = await window.LuminaCropper.open({ file: rawFile, shape: "cover", title: "Move and scale cover" });
        if (!cropped) return;
        file = cropped instanceof Blob ? cropped : (cropped.file || rawFile);
        fallbackDataUrl = cropped?.dataUrl || null;
      }
      const p = window.LuminaFirebase.profile;
      if (!p?.uid) return window.LuminaToast?.("Please sign in first.");
      const compactFallback = await compressBlobToCompactDataUrl(file, 768, 320, 0.72) || fallbackDataUrl;
      window.LuminaToast?.("Uploading cover photo...");
      let finalUrl = null;
      try {
        const uploaded = await window.LuminaChat.uploadFileToR2(file, "covers");
        if (uploaded && /^https?:\/\//i.test(uploaded)) {
          finalUrl = uploaded;
        } else {
          finalUrl = compactFallback || uploaded;
        }
      } catch (_) {
        finalUrl = compactFallback;
      }
      if (!finalUrl) return window.LuminaToast?.("Cover photo upload failed. Please try another photo.");
      p.cover = finalUrl;
      window.LuminaFirebase.setProfile(p);
      const covPrev = document.getElementById("settings-cover-preview");
      if (covPrev) covPrev.src = finalUrl;
      window.LuminaFirebase.saveAccountToSwitcher?.(p);
      let synced = false;
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        try {
          await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({ cover: finalUrl, updatedAt: Date.now() });
          synced = true;
        } catch (err1) {
          const tinyCover = await compressBlobToCompactDataUrl(file, 420, 180, 0.52);
          if (tinyCover) {
            try {
              await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({ cover: tinyCover, updatedAt: Date.now() });
              finalUrl = tinyCover;
              p.cover = tinyCover;
              window.LuminaFirebase.setProfile(p);
              if (covPrev) covPrev.src = tinyCover;
              window.LuminaFirebase.saveAccountToSwitcher?.(p);
              synced = true;
            } catch (err2) {
              console.error("Cover sync failed:", err2);
            }
          }
        }
      } else {
        synced = true;
      }
      window.LuminaChat?.syncMyAvatarToRooms?.("cover", finalUrl);
      window.LuminaToast?.(synced ? "Cover photo updated for everyone!" : "Saved locally, but could not sync to server.");
    });

    document.getElementById("settings-dp-preview")?.addEventListener("click", (e) => window.LuminaLightbox.open(e.target.src));
    document.getElementById("settings-cover-preview")?.addEventListener("click", (e) => window.LuminaLightbox.open(e.target.src));

    bindAuthModal();
    bindOnboardingModal();
  }

  function bindOnboardingModal() {
    document.getElementById("onboarding-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("ob-name").value.trim();
      const username = document.getElementById("ob-username").value.trim().replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
      const phone = document.getElementById("ob-phone").value.trim();
      const hidePhone = !!document.getElementById("ob-hide-phone")?.checked;
      const hideEmail = !!document.getElementById("ob-hide-email")?.checked;
      const batchYear = document.getElementById("ob-batch-year").value;
      const errBox = document.getElementById("ob-error");
      errBox.classList.add("hidden");

      if (!name || !username || !phone) {
        errBox.textContent = "Please fill in your name, @username, and phone number.";
        errBox.classList.remove("hidden");
        return;
      }

      const p = window.LuminaFirebase.profile;
      const updates = { name, username, phone, hidePhone, hideEmail, batchYear, bio: `A/L ${batchYear} Student` };
      window.LuminaFirebase.setProfile({ ...p, ...updates });
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`users/${p.uid}`).update(updates).catch(() => {});
      }
      applyProfileToUI({ ...p, ...updates });
      document.getElementById("onboarding-modal").classList.add("hidden");
      window.LuminaToast?.(`Welcome to Lumina Edu LK, @${username}!`);
    });
  }

  function bindAuthModal() {
    let mode = "login";
    let pendingVerifyUser = null;
    let pendingVerifyProfile = null;
    let isSignupFlow = false;
    let resendCooldownTimer = null;
    let resetEmailTarget = "";
    let signupBioCredIdB64 = "";
    let signupChosenPin = "";
    let signupRawPassword = "";
    let bioSetupFromLogin = false;
    let lastDotComPopupEmail = "";

    const formStep = document.getElementById("auth-form-step");
    const verifyStep = document.getElementById("auth-verify-step");
    const quickSetupStep = document.getElementById("auth-quick-setup-step");
    const resetStep = document.getElementById("auth-reset-step");
    const quickLoginSection = document.getElementById("quick-login-section");
    const quickPinPanel = document.getElementById("quick-pin-panel");
    const errBox = document.getElementById("auth-error");
    const infoBox = document.getElementById("auth-info");
    const submitBtn = document.getElementById("auth-submit-btn");
    const submitLabel = document.getElementById("auth-submit-label");
    const submitIcon = document.getElementById("auth-submit-icon");

    const QUICK_VAULT_KEY = "lumina_quick_auth_vault_v11";
    const QUICK_ACCOUNTS_KEY = "lumina_quick_accounts_v11";
    const STAY_LOGGED_IN_KEY = "lumina_stay_logged_in_uid";
    const DEVICE_CREDS_KEY = "lumina_device_saved_creds_v11";
    let activeQuickVaultTarget = null;

    const getApiBase = () => {
      try {
        const cfg = typeof getIntegrationsConfig === "function" ? getIntegrationsConfig() : null;
        return String(cfg?.backendUrl || DEFAULT_BACKEND_URL || "https://lumina-edu-lk-core.onrender.com").replace(/\/+$/, "");
      } catch (_) {
        return "https://lumina-edu-lk-core.onrender.com";
      }
    };

    const showRedPopup = (msg) => {
      const pop = document.getElementById("red-alert-popup");
      const txt = document.getElementById("red-alert-popup-text");
      if (txt) txt.textContent = msg;
      pop?.classList.remove("hidden");
    };
    document.getElementById("close-red-alert-popup")?.addEventListener("click", () => {
      document.getElementById("red-alert-popup")?.classList.add("hidden");
    });

    const sha256Hex = async (str) => {
      const data = new TextEncoder().encode(String(str));
      if (window.crypto?.subtle?.digest) {
        const buf = await window.crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      let h = 2166136261;
      for (let i = 0; i < data.length; i++) { h ^= data[i]; h = Math.imul(h, 16777619); }
      return (h >>> 0).toString(16).padStart(8, "0");
    };

    const bufToB64 = (buf) => {
      const bytes = new Uint8Array(buf);
      let bin = "";
      bytes.forEach((b) => { bin += String.fromCharCode(b); });
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };

    const b64ToBuf = (b64) => {
      const pad = "=".repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    };

    const getDeviceId = () => {
      let id = localStorage.getItem("lumina_device_id");
      if (!id) {
        id = "dev_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem("lumina_device_id", id);
      }
      return id;
    };

    const loadQuickAccounts = () => {
      let list = [];
      try {
        const raw = localStorage.getItem(QUICK_ACCOUNTS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) list = parsed.filter((a) => a && a.uid && a.quickSecret);
      } catch (_) {}
      // Auto-migrate legacy single-account vault if present
      try {
        const legRaw = localStorage.getItem(QUICK_VAULT_KEY);
        const leg = legRaw ? JSON.parse(legRaw) : null;
        if (leg && leg.uid && leg.quickSecret && !list.some((a) => a.uid === leg.uid)) {
          list.unshift(leg);
          localStorage.setItem(QUICK_ACCOUNTS_KEY, JSON.stringify(list));
        }
      } catch (_) {}
      list.sort((a, b) => (b.lastUsedAt || b.savedAt || 0) - (a.lastUsedAt || a.savedAt || 0));
      return list;
    };

    const upsertQuickAccount = (vaultObj) => {
      if (!vaultObj || !vaultObj.uid) return;
      const list = loadQuickAccounts();
      const idx = list.findIndex((a) => a.uid === vaultObj.uid);
      const prev = idx >= 0 ? list[idx] : {};
      const merged = {
        ...prev,
        ...vaultObj,
        credIdB64: vaultObj.credIdB64 || prev.credIdB64 || "",
        pinHash: vaultObj.pinHash || prev.pinHash || "",
        lastUsedAt: Date.now(),
      };
      if (idx >= 0) list[idx] = merged;
      else list.unshift(merged);
      try {
        localStorage.setItem(QUICK_ACCOUNTS_KEY, JSON.stringify(list));
        localStorage.setItem(QUICK_VAULT_KEY, JSON.stringify(merged));
      } catch (_) {}
    };

    const loadQuickVault = () => {
      const list = loadQuickAccounts();
      return list.length ? list[0] : null;
    };

    const saveQuickVault = (vaultObj) => {
      upsertQuickAccount(vaultObj);
    };

    // Device-local credential map (stays strictly on this user's own device)
    const loadDeviceCredsMap = () => {
      try { return JSON.parse(localStorage.getItem(DEVICE_CREDS_KEY) || "{}"); } catch (_) { return {}; }
    };
    const saveDeviceCreds = (email, password, pin) => {
      const em = String(email || "").trim().toLowerCase();
      if (!em) return;
      const map = loadDeviceCredsMap();
      const prev = map[em] || {};
      map[em] = {
        email: em,
        password: password ? String(password) : (prev.password || ""),
        pin: pin ? String(pin) : (prev.pin || ""),
        updatedAt: Date.now(),
      };
      try { localStorage.setItem(DEVICE_CREDS_KEY, JSON.stringify(map)); } catch (_) {}
    };

    const showOnlyStep = (stepEl) => {
      [formStep, verifyStep, quickSetupStep, resetStep].forEach((el) => {
        if (el) el.classList.toggle("hidden", el !== stepEl);
      });
    };

    const showErr = (msg) => {
      if (errBox) { errBox.textContent = msg; errBox.classList.remove("hidden"); }
      infoBox?.classList.add("hidden");
    };
    const showInfo = (msg) => {
      if (infoBox) { infoBox.textContent = msg; infoBox.classList.remove("hidden"); }
      errBox?.classList.add("hidden");
    };
    const clearAlerts = () => {
      errBox?.classList.add("hidden");
      infoBox?.classList.add("hidden");
    };

    const showLoggingInPopup = (name) => {
      const pop = document.getElementById("logging-in-popup");
      const sub = document.getElementById("logging-in-sub");
      if (sub) sub.textContent = name ? `Welcome back, ${name}!` : "Loading your classes and messages...";
      pop?.classList.remove("hidden");
    };
    const hideLoggingInPopup = () => {
      document.getElementById("logging-in-popup")?.classList.add("hidden");
    };

    const callAuthApi = async (endpoint, payload) => {
      const resp = await fetch(`${getApiBase()}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.detail || data.message || `Server error (${resp.status})`);
      }
      return data;
    };

    const setVerifyInlineStatus = (text, tone = "gold") => {
      const el = document.getElementById("verify-inline-status");
      if (!el) return;
      el.textContent = text || "";
      if (tone === "error") el.style.color = "#f87171";
      else if (tone === "ok") el.style.color = "#4ade80";
      else el.style.color = "#f5b942";
    };

    const registerQuickOnBackend = async (fbUser, modeName, extraVaultFields) => {
      const idToken = await fbUser.getIdToken(true);
      const deviceId = getDeviceId();
      const res = await callAuthApi("/api/auth/register-quick-login", {
        id_token: idToken,
        device_id: deviceId,
        mode: modeName,
        pin_hash: extraVaultFields.pinHash || null,
      });
      const prev = loadQuickVault() || {};
      const sameUser = prev.uid === fbUser.uid;
      saveQuickVault({
        uid: fbUser.uid,
        email: fbUser.email || "",
        name: extraVaultFields.name || pendingVerifyProfile?.name || fbUser.displayName || "Student",
        deviceId: res.device_id || deviceId,
        quickSecret: res.quick_secret,
        mode: modeName,
        credIdB64: extraVaultFields.credIdB64 || (sameUser ? prev.credIdB64 : ""),
        pinHash: extraVaultFields.pinHash || (sameUser ? prev.pinHash : ""),
        savedAt: Date.now(),
      });
    };

    const hasNativeBiometricBridge = () =>
      !!(window.LuminaNativeBiometric && typeof window.LuminaNativeBiometric.authenticate === "function");

    const createPlatformBiometric = async (uidSeed, emailLabel, displayLabel) => {
      // 1. Native iOS IPA (Face ID / Touch ID) & Android APK (BiometricPrompt) bridge
      if (hasNativeBiometricBridge()) {
        const res = await window.LuminaNativeBiometric.authenticate("Register Face ID / Fingerprint for Lumina Edu LK");
        if (!res || !res.success) {
          throw new Error(res?.error || "Face ID / Fingerprint verification cancelled.");
        }
        return `native_bio_${res.platform || "app"}_${getDeviceId()}`;
      }

      // 2. Standard WebAuthn (Safari / Chrome browsers)
      if (!window.PublicKeyCredential || !navigator.credentials?.create) {
        throw new Error("Face ID / Fingerprint requires the latest Lumina IPA/APK app or a supported browser. You can also set a 4–6 digit PIN below.");
      }
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userIdBytes = new TextEncoder().encode(String(uidSeed || ("user_" + Date.now())).slice(0, 48));
      try {
        const cred = await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: "Lumina Edu LK", id: window.location.hostname },
            user: {
              id: userIdBytes,
              name: emailLabel || "student@lumina.lk",
              displayName: displayLabel || "Lumina Student",
            },
            pubKeyCredParams: [
              { type: "public-key", alg: -7 },
              { type: "public-key", alg: -257 },
            ],
            authenticatorSelection: {
              authenticatorAttachment: "platform",
              userVerification: "required",
              residentKey: "preferred",
            },
            timeout: 60000,
          },
        });
        if (!cred) throw new Error("Biometric scan cancelled.");
        return bufToB64(cred.rawId);
      } catch (err) {
        if (err?.name === "NotAllowedError" && /iphone|ipad|android/i.test(navigator.userAgent)) {
          throw new Error("WebView blocks WebAuthn. Please install the updated Lumina IPA/APK for native Face ID / Fingerprint, or set a 4–6 digit PIN below.");
        }
        throw err;
      }
    };

    const finishAuthenticatedLogin = async (fbUser, profilePayload, isNewSignup) => {
      showLoggingInPopup(profilePayload.name || fbUser.displayName || "Student");
      try {
        localStorage.setItem("lumina_last_unlock_ts", String(Date.now()));
        const stayCheckbox = document.getElementById("auth-stay-logged-in");
        if (stayCheckbox?.checked) {
          localStorage.setItem(STAY_LOGGED_IN_KEY, fbUser.uid);
        } else if (localStorage.getItem(STAY_LOGGED_IN_KEY) !== fbUser.uid) {
          localStorage.removeItem(STAY_LOGGED_IN_KEY);
        }
        const finalProfile = {
          uid: fbUser.uid,
          email: fbUser.email || profilePayload.email || "",
          name: profilePayload.name || fbUser.displayName || "Lumina Student",
          username: (profilePayload.username || (fbUser.email || "student").split("@")[0]).replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_"),
          phone: profilePayload.phone || "",
          hidePhone: !!profilePayload.hidePhone,
          hideEmail: !!profilePayload.hideEmail,
          batchYear: profilePayload.batchYear || "2027",
          bio: profilePayload.bio || `A/L ${profilePayload.batchYear || "2027"} Student`,
          dp: profilePayload.dp || "./assets/lumina-logo.png",
          cover: profilePayload.cover || "",
          emailVerified: true,
          online: true,
          lastSeen: Date.now()
        };

        if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
          await window.LuminaFirebase.db.ref(`users/${fbUser.uid}`).update(finalProfile);
          if (typeof window.LuminaFirebase.ensureDefaultChannelMembership === "function") {
            await window.LuminaFirebase.ensureDefaultChannelMembership(fbUser.uid, finalProfile.name).catch(() => {});
          }
          await window.LuminaLogLoginActivity?.(finalProfile, isNewSignup);
        }

        window.LuminaFirebase.setProfile(finalProfile);
        window.LuminaFirebase.saveAccountToSwitcher?.(finalProfile, "password");
        if (typeof window.LuminaFirebase.notifyVerifiedReady === "function") {
          window.LuminaFirebase.notifyVerifiedReady(fbUser, finalProfile);
        } else {
          applyProfileToUI(finalProfile);
          try { window.LuminaChat?.init?.(finalProfile); } catch (_) {}
        }

        await new Promise((r) => setTimeout(r, 650));
        hideLoggingInPopup();
        document.getElementById("auth-overlay")?.classList.add("hidden");
        showOnlyStep(formStep);
        window.LuminaToast?.(`Welcome, ${finalProfile.name}!`);
      } catch (err) {
        hideLoggingInPopup();
        showErr(err?.message || "Could not finish login. Please try again.");
      }
    };

    const enterVerifyStep = (fbUser, profilePayload, isNew, initialStatusText = "") => {
      pendingVerifyUser = fbUser;
      pendingVerifyProfile = profilePayload;
      isSignupFlow = !!isNew;
      document.getElementById("auth-overlay")?.classList.remove("hidden");
      const disp = document.getElementById("verify-email-display");
      if (disp) disp.textContent = fbUser?.email || profilePayload?.email || "";
      document.getElementById("verify-error")?.classList.add("hidden");
      setVerifyInlineStatus(initialStatusText, initialStatusText ? "ok" : "gold");
      const otpInput = document.getElementById("verify-otp-input");
      if (otpInput) { otpInput.value = ""; setTimeout(() => otpInput.focus(), 120); }
      showOnlyStep(verifyStep);
    };
    window.LuminaEnterVerifyStep = enterVerifyStep;

    const enterQuickSetupStep = (fbUser, profilePayload, isNew) => {
      pendingVerifyUser = fbUser;
      pendingVerifyProfile = profilePayload;
      isSignupFlow = !!isNew;
      document.getElementById("auth-overlay")?.classList.remove("hidden");
      document.getElementById("quick-setup-error")?.classList.add("hidden");
      showOnlyStep(quickSetupStep);
    };

    // === FIX SIGN OUT BUTTON & ADD ACCOUNT BUTTON ===
    document.getElementById("signout-btn")?.addEventListener("click", async () => {
      await window.LuminaFirebase.signOut?.();
      lastDotComPopupEmail = "";
      showOnlyStep(formStep);
      clearAlerts();
    });

    window.LuminaOpenAddAccountModal = () => {
      lastDotComPopupEmail = "";
      try { localStorage.removeItem(STAY_LOGGED_IN_KEY); } catch (_) {}
      showOnlyStep(formStep);
      clearAlerts();
      document.getElementById("auth-overlay")?.classList.remove("hidden");
      const loginEmail = document.getElementById("login-email");
      const loginPwd = document.getElementById("login-password");
      if (loginEmail) loginEmail.value = "";
      if (loginPwd) loginPwd.value = "";
    };
    document.getElementById("add-switch-account-btn")?.addEventListener("click", () => {
      window.LuminaOpenAddAccountModal();
    });

    // === .com EMAIL DETECTION -> SAVED CREDENTIALS POPUP ===
    const copyTextSafe = async (txt) => {
      try {
        await navigator.clipboard.writeText(txt);
        window.LuminaToast?.("Copied!");
      } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        window.LuminaToast?.("Copied!");
      }
    };

    let activePopupCreds = null;
    const maybeShowSavedCredsPopup = (rawEmail) => {
      const em = String(rawEmail || "").trim().toLowerCase();
      if (!em.endsWith(".com") || em === lastDotComPopupEmail) return;
      const map = loadDeviceCredsMap();
      const entry = map[em];
      if (!entry || (!entry.password && !entry.pin)) return;
      lastDotComPopupEmail = em;
      activePopupCreds = entry;
      const emailLbl = document.getElementById("saved-creds-email-label");
      const pwdVal = document.getElementById("saved-creds-pwd-val");
      const pinVal = document.getElementById("saved-creds-pin-val");
      if (emailLbl) emailLbl.textContent = em;
      if (pwdVal) pwdVal.textContent = entry.password || "Not saved";
      if (pinVal) pinVal.textContent = entry.pin || "Not set";
      document.getElementById("saved-creds-popup")?.classList.remove("hidden");
    };

    document.getElementById("login-email")?.addEventListener("input", (e) => {
      maybeShowSavedCredsPopup(e.target.value);
    });
    document.getElementById("btn-copy-saved-pwd")?.addEventListener("click", () => {
      if (activePopupCreds?.password) copyTextSafe(activePopupCreds.password);
    });
    document.getElementById("btn-copy-saved-pin")?.addEventListener("click", () => {
      if (activePopupCreds?.pin) copyTextSafe(activePopupCreds.pin);
    });
    document.getElementById("btn-copy-saved-both")?.addEventListener("click", () => {
      if (!activePopupCreds) return;
      const parts = [];
      if (activePopupCreds.password) parts.push(`Password: ${activePopupCreds.password}`);
      if (activePopupCreds.pin) parts.push(`PIN: ${activePopupCreds.pin}`);
      if (parts.length) copyTextSafe(parts.join(" | "));
    });
    document.getElementById("btn-okay-lumina")?.addEventListener("click", () => {
      document.getElementById("saved-creds-popup")?.classList.add("hidden");
    });

    // === BIOMETRICS & PIN MANAGER (Settings + Unauthenticated Login Redirect) ===
    const openBiometricsManager = ({ fromLogin }) => {
      bioSetupFromLogin = !!fromLogin;
      const overlay = document.getElementById("biometrics-setup-overlay");
      const unauthBox = document.getElementById("bio-unauth-creds-box");
      const statusEl = document.getElementById("bio-mgr-status");
      const bottomNav = document.querySelector(".bottom-nav, nav.mobile-nav, #bottom-nav");
      if (statusEl) { statusEl.textContent = ""; statusEl.style.color = "#f5b942"; }
      ["bio-mgr-pin1", "bio-mgr-pin2", "bio-setup-password"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });

      if (bioSetupFromLogin) {
        // Hide bottom nav ONLY for unauthenticated setup from Login page
        if (bottomNav) bottomNav.style.display = "none";
        document.getElementById("auth-overlay")?.classList.add("hidden");
        unauthBox?.classList.remove("hidden");
      } else {
        unauthBox?.classList.add("hidden");
      }
      overlay?.classList.remove("hidden");
    };

    const closeBiometricsManager = () => {
      const overlay = document.getElementById("biometrics-setup-overlay");
      const bottomNav = document.querySelector(".bottom-nav, nav.mobile-nav, #bottom-nav");
      overlay?.classList.add("hidden");
      if (bottomNav) bottomNav.style.display = "";
      if (bioSetupFromLogin) {
        // Return straight back to Login page (unauthenticated flow ONLY)
        document.getElementById("auth-overlay")?.classList.remove("hidden");
        showOnlyStep(formStep);
      }
      // When logged in (from Settings), stays on Settings — NEVER goes to Login!
    };

    document.getElementById("open-biometrics-settings-btn")?.addEventListener("click", () => {
      openBiometricsManager({ fromLogin: false });
    });
    document.getElementById("bio-setup-back-btn")?.addEventListener("click", closeBiometricsManager);

    document.getElementById("btn-go-add-biometrics")?.addEventListener("click", () => {
      document.getElementById("no-bio-redirect-popup")?.classList.add("hidden");
      openBiometricsManager({ fromLogin: true });
    });
    document.getElementById("btn-close-no-bio-popup")?.addEventListener("click", () => {
      document.getElementById("no-bio-redirect-popup")?.classList.add("hidden");
    });

    const resolveBiometricsTargetUser = async () => {
      if (!bioSetupFromLogin && window.LuminaFirebase.auth?.currentUser) {
        return { user: window.LuminaFirebase.auth.currentUser, rawPwd: "" };
      }
      const em = (document.getElementById("bio-setup-email")?.value || "").trim().toLowerCase();
      const pw = document.getElementById("bio-setup-password")?.value || "";
      if (!em || !pw) throw new Error("Please enter your account email and password first.");
      const cred = await window.LuminaFirebase.auth.signInWithEmailAndPassword(em, pw);
      saveDeviceCreds(em, pw, "");
      return { user: cred.user, rawPwd: pw };
    };

    document.getElementById("bio-mgr-scan-btn")?.addEventListener("click", async () => {
      const st = document.getElementById("bio-mgr-status");
      const btn = document.getElementById("bio-mgr-scan-btn");
      if (st) { st.style.color = "#f5b942"; st.textContent = "Waiting for Face ID / Fingerprint..."; }
      if (btn) btn.disabled = true;
      try {
        const { user } = await resolveBiometricsTargetUser();
        const credIdB64 = await createPlatformBiometric(user.uid, user.email, user.displayName || "Lumina Student");
        await registerQuickOnBackend(user, "biometric", { credIdB64, name: user.displayName || "Lumina Student" });
        if (st) { st.style.color = "#4ade80"; st.textContent = "✓ Face ID / Fingerprint saved successfully!"; }
        window.LuminaToast?.("Face ID / Fingerprint saved!");
        if (bioSetupFromLogin) {
          bioSetupFromLogin = false;
          const bottomNav = document.querySelector(".bottom-nav, nav.mobile-nav, #bottom-nav");
          if (bottomNav) bottomNav.style.display = "";
          document.getElementById("biometrics-setup-overlay")?.classList.add("hidden");
          await finishAuthenticatedLogin(user, { email: user.email, name: user.displayName || "Lumina Student" }, false);
        }
      } catch (err) {
        if (st) { st.style.color = "#f87171"; st.textContent = err?.message || "Could not register biometrics."; }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("bio-mgr-save-pin-btn")?.addEventListener("click", async () => {
      const st = document.getElementById("bio-mgr-status");
      const btn = document.getElementById("bio-mgr-save-pin-btn");
      const p1 = (document.getElementById("bio-mgr-pin1")?.value || "").replace(/\D/g, "");
      const p2 = (document.getElementById("bio-mgr-pin2")?.value || "").replace(/\D/g, "");
      if (p1.length < 4 || p1.length > 6) {
        if (st) { st.style.color = "#f87171"; st.textContent = "Please enter a 4 to 6 digit PIN."; }
        return;
      }
      if (p1 !== p2) {
        if (st) { st.style.color = "#f87171"; st.textContent = "PIN numbers do not match."; }
        return;
      }
      if (st) { st.style.color = "#f5b942"; st.textContent = "Saving PIN..."; }
      if (btn) btn.disabled = true;
      try {
        const { user, rawPwd } = await resolveBiometricsTargetUser();
        const pinHash = await sha256Hex(`${user.uid}:${p1}`);
        await registerQuickOnBackend(user, "pin", { pinHash, name: user.displayName || "Lumina Student" });
        saveDeviceCreds(user.email, rawPwd, p1);
        if (st) { st.style.color = "#4ade80"; st.textContent = "✓ PIN saved successfully!"; }
        window.LuminaToast?.("PIN saved for 1-tap login!");
        if (bioSetupFromLogin) {
          bioSetupFromLogin = false;
          const bottomNav = document.querySelector(".bottom-nav, nav.mobile-nav, #bottom-nav");
          if (bottomNav) bottomNav.style.display = "";
          document.getElementById("biometrics-setup-overlay")?.classList.add("hidden");
          await finishAuthenticatedLogin(user, { email: user.email, name: user.displayName || "Lumina Student" }, false);
        }
      } catch (err) {
        if (st) { st.style.color = "#f87171"; st.textContent = err?.message || "Could not save PIN."; }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Mandatory Biometric button INSIDE Sign Up form
    document.getElementById("signup-bio-register-btn")?.addEventListener("click", async () => {
      clearAlerts();
      const email = (document.getElementById("auth-email")?.value || "").trim().toLowerCase() || "student@lumina.lk";
      const name = (document.getElementById("auth-name")?.value || "").trim() || "Lumina Student";
      const statusEl = document.getElementById("signup-bio-status");
      try {
        signupBioCredIdB64 = await createPlatformBiometric("signup_" + email, email, name);
        if (statusEl) {
          statusEl.textContent = "✓ Face ID / Fingerprint scanned & ready!";
          statusEl.style.display = "block";
        }
        window.LuminaToast?.("Face ID / Fingerprint scanned!");
      } catch (err) {
        showErr(err?.message || "Biometric scan failed. You can enter a 4–6 digit PIN instead.");
      }
    });

    // Tab switching
    document.querySelectorAll("[data-auth-mode]").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll("[data-auth-mode]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        mode = tab.dataset.authMode;
        document.getElementById("login-fields")?.classList.toggle("hidden", mode !== "login");
        document.getElementById("signup-fields")?.classList.toggle("hidden", mode !== "signup");
        quickLoginSection?.classList.toggle("hidden", mode !== "login");
        quickPinPanel?.classList.add("hidden");
        clearAlerts();
        if (mode === "signup") {
          if (submitLabel) submitLabel.textContent = "Send 6-Digit Verification Code";
          if (submitIcon) submitIcon.className = "fa-solid fa-paper-plane";
        } else {
          if (submitLabel) submitLabel.textContent = "Log In";
          if (submitIcon) submitIcon.className = "fa-solid fa-right-to-bracket";
        }
      });
    });

    // Main submit (Login / Sign Up)
    document.getElementById("auth-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAlerts();
      if (!window.LuminaFirebase.isLive || !window.LuminaFirebase.auth) {
        return showErr("Firebase Authentication is not configured yet.");
      }
      const auth = window.LuminaFirebase.auth;

      if (mode === "signup") {
        const name = (document.getElementById("auth-name")?.value || "").trim();
        const username = (document.getElementById("auth-username")?.value || "").trim().replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
        const phone = (document.getElementById("auth-phone")?.value || "").trim();
        const batchYear = (document.getElementById("auth-batch-year")?.value || "").trim();
        const email = (document.getElementById("auth-email")?.value || "").trim().toLowerCase();
        const password = document.getElementById("auth-password")?.value || "";
        const hidePhone = !!document.getElementById("auth-hide-phone")?.checked;
        const hideEmail = !!document.getElementById("auth-hide-email")?.checked;
        const pinVal = (document.getElementById("signup-pin-input")?.value || "").replace(/\D/g, "");

        if (!name || !username || !phone || !batchYear || !email || !password) {
          return showErr("Please fill in all required fields.");
        }
        if (!/^07\d{8}$/.test(phone)) {
          showInvalidPhonePopup();
          return;
        }
        if (password.length < 6) {
          return showErr("Password must be at least 6 characters.");
        }
        if (!signupBioCredIdB64 && (pinVal.length < 4 || pinVal.length > 6)) {
          return showErr("Please register Face ID / Fingerprint OR enter a 4–6 digit PIN before continuing.");
        }

        signupChosenPin = pinVal;
        signupRawPassword = password;

        if (submitBtn) submitBtn.disabled = true;
        if (submitLabel) submitLabel.textContent = "Sending 6-digit code...";
        try {
          const cred = await auth.createUserWithEmailAndPassword(email, password);
          const user = cred.user;
          try { await user.updateProfile({ displayName: name }); } catch (_) {}
          const pendingProf = { name, username, phone, hidePhone, hideEmail, batchYear, email, bio: `A/L ${batchYear} Student` };
          localStorage.setItem("lumina_pending_v10_profile", JSON.stringify(pendingProf));
          saveDeviceCreds(email, password, pinVal);

          await callAuthApi("/api/auth/send-otp", { email, name, purpose: "signup", uid: user.uid });
          enterVerifyStep(user, pendingProf, true, "Verification Code Sent, Please Check Your Emails");
        } catch (err) {
          if (err?.code === "auth/email-already-in-use") {
            showErr("This email already has an account. Switch to the Log In tab.");
          } else {
            showErr(err?.message || "Could not create account.");
          }
        } finally {
          if (submitBtn) submitBtn.disabled = false;
          if (submitLabel) submitLabel.textContent = mode === "signup" ? "Send 6-Digit Verification Code" : "Log In";
        }
      } else {
        const email = (document.getElementById("login-email")?.value || "").trim().toLowerCase();
        const password = document.getElementById("login-password")?.value || "";
        if (!email || !password) {
          return showErr("Please enter your email address and password.");
        }
        if (submitBtn) submitBtn.disabled = true;
        if (submitLabel) submitLabel.textContent = "Checking account...";
        try {
          const cred = await auth.signInWithEmailAndPassword(email, password);
          const user = cred.user;
          saveDeviceCreds(email, password, "");
          let savedProf = {};
          try {
            const snap = await window.LuminaFirebase.db.ref(`users/${user.uid}`).once("value");
            savedProf = snap.val() || {};
          } catch (_) {}
          if (!savedProf.name) {
            try { savedProf = { ...JSON.parse(localStorage.getItem("lumina_pending_v10_profile") || "{}"), ...savedProf }; } catch (_) {}
          }
          if (!user.emailVerified) {
            await callAuthApi("/api/auth/send-otp", { email: user.email, name: savedProf.name || user.displayName || "Student", purpose: "signup", uid: user.uid });
            enterVerifyStep(user, { ...savedProf, email: user.email, name: savedProf.name || user.displayName || "Lumina Student" }, false, "Verification Code Sent, Please Check Your Emails");
          } else {
            await finishAuthenticatedLogin(user, { ...savedProf, email: user.email, name: savedProf.name || user.displayName || "Lumina Student" }, false);
          }
        } catch (err) {
          showErr(err?.code === "auth/invalid-credential" || err?.code === "auth/wrong-password"
            ? "Incorrect email or password. Try again or tap Forgot password?."
            : (err?.message || "Could not sign in."));
        } finally {
          if (submitBtn) submitBtn.disabled = false;
          if (submitLabel) submitLabel.textContent = "Log In";
        }
      }
    });

    // STEP 2: Verify 6-Digit Email OTP
    document.getElementById("verify-check-btn")?.addEventListener("click", async () => {
      const vErr = document.getElementById("verify-error");
      const btn = document.getElementById("verify-check-btn");
      vErr?.classList.add("hidden");
      const code = (document.getElementById("verify-otp-input")?.value || "").replace(/\D/g, "");
      if (code.length !== 6) {
        setVerifyInlineStatus("Code invalid", "error");
        return;
      }
      if (!pendingVerifyUser) return;
      if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Verifying...'; }
      try {
        await callAuthApi("/api/auth/verify-otp", {
          email: pendingVerifyUser.email || pendingVerifyProfile?.email || "",
          code,
          uid: pendingVerifyUser.uid,
        });
        setVerifyInlineStatus("Code verified!", "ok");
        try { await pendingVerifyUser.reload(); } catch (_) {}
        try { await pendingVerifyUser.getIdToken(true); } catch (_) {}

        // Auto-register the Biometric / PIN chosen during Sign Up!
        if (signupBioCredIdB64) {
          try {
            await registerQuickOnBackend(pendingVerifyUser, "biometric", { credIdB64: signupBioCredIdB64 });
          } catch (_) {}
        }
        if (signupChosenPin && signupChosenPin.length >= 4) {
          try {
            const pinHash = await sha256Hex(`${pendingVerifyUser.uid}:${signupChosenPin}`);
            await registerQuickOnBackend(pendingVerifyUser, signupBioCredIdB64 ? "biometric" : "pin", {
              credIdB64: signupBioCredIdB64,
              pinHash,
            });
            saveDeviceCreds(pendingVerifyUser.email, signupRawPassword, signupChosenPin);
          } catch (_) {}
        }

        const existingVault = loadQuickVault();
        if (isSignupFlow && (!existingVault || existingVault.uid !== pendingVerifyUser.uid)) {
          enterQuickSetupStep(pendingVerifyUser, pendingVerifyProfile, isSignupFlow);
        } else {
          await finishAuthenticatedLogin(pendingVerifyUser, pendingVerifyProfile, isSignupFlow);
        }
      } catch (err) {
        setVerifyInlineStatus("Code invalid", "error");
      } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check-double"></i> Verify 6-Digit Code'; }
      }
    });

    document.getElementById("verify-resend-btn")?.addEventListener("click", async () => {
      if (!pendingVerifyUser || resendCooldownTimer) return;
      const btn = document.getElementById("verify-resend-btn");
      const vErr = document.getElementById("verify-error");
      vErr?.classList.add("hidden");
      setVerifyInlineStatus("Resending verification code...", "gold");
      if (btn) btn.disabled = true;
      try {
        await callAuthApi("/api/auth/send-otp", {
          email: pendingVerifyUser.email || pendingVerifyProfile?.email || "",
          name: pendingVerifyProfile?.name || pendingVerifyUser.displayName || "Student",
          purpose: "signup",
          uid: pendingVerifyUser.uid,
        });
        setVerifyInlineStatus("Verification Code Sent, Please Check Your Emails", "ok");
        let secs = 45;
        if (btn) { btn.disabled = true; btn.textContent = `Resend (${secs}s)`; }
        resendCooldownTimer = setInterval(() => {
          secs -= 1;
          if (secs <= 0) {
            clearInterval(resendCooldownTimer);
            resendCooldownTimer = null;
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Resend Code'; }
          } else if (btn) {
            btn.textContent = `Resend (${secs}s)`;
          }
        }, 1000);
      } catch (err) {
        setVerifyInlineStatus(err?.message || "Could not resend code.", "error");
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Resend Code'; }
      }
    });

    document.getElementById("verify-back-btn")?.addEventListener("click", () => {
      showOnlyStep(formStep);
    });

    // STEP 3 fallback handlers (if user reached quickSetupStep)
    document.getElementById("btn-register-biometric")?.addEventListener("click", async () => {
      const qErr = document.getElementById("quick-setup-error");
      const btn = document.getElementById("btn-register-biometric");
      qErr?.classList.add("hidden");
      if (!pendingVerifyUser) return;
      if (btn) btn.disabled = true;
      try {
        const credIdB64 = await createPlatformBiometric(pendingVerifyUser.uid, pendingVerifyUser.email, pendingVerifyProfile?.name);
        await registerQuickOnBackend(pendingVerifyUser, "biometric", { credIdB64 });
        await finishAuthenticatedLogin(pendingVerifyUser, pendingVerifyProfile, isSignupFlow);
      } catch (err) {
        if (qErr) { qErr.textContent = err?.message || "Could not register biometrics."; qErr.classList.remove("hidden"); }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("btn-register-pin")?.addEventListener("click", async () => {
      const qErr = document.getElementById("quick-setup-error");
      const btn = document.getElementById("btn-register-pin");
      qErr?.classList.add("hidden");
      if (!pendingVerifyUser) return;
      const pin1 = (document.getElementById("setup-pin-input")?.value || "").replace(/\D/g, "");
      const pin2 = (document.getElementById("setup-pin-confirm")?.value || "").replace(/\D/g, "");
      if (pin1.length < 4 || pin1.length > 6) {
        if (qErr) { qErr.textContent = "Please enter a 4 to 6 digit PIN number."; qErr.classList.remove("hidden"); }
        return;
      }
      if (pin1 !== pin2) {
        if (qErr) { qErr.textContent = "PIN numbers do not match."; qErr.classList.remove("hidden"); }
        return;
      }
      if (btn) btn.disabled = true;
      try {
        const pinHash = await sha256Hex(`${pendingVerifyUser.uid}:${pin1}`);
        await registerQuickOnBackend(pendingVerifyUser, "pin", { pinHash });
        saveDeviceCreds(pendingVerifyUser.email, signupRawPassword, pin1);
        await finishAuthenticatedLogin(pendingVerifyUser, pendingVerifyProfile, isSignupFlow);
      } catch (err) {
        if (qErr) { qErr.textContent = err?.message || "Could not save PIN."; qErr.classList.remove("hidden"); }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // QUICK LOGIN (Returning Users — Zero Email Typing Needed!)
    const executeQuickFirebaseLogin = async (vault, pinHashOverride = null) => {
      showLoggingInPopup(vault.name || "Student");
      try {
        const res = await callAuthApi("/api/auth/quick-login-token", {
          uid: vault.uid,
          device_id: vault.deviceId,
          quick_secret: vault.quickSecret,
          pin_hash: pinHashOverride || undefined,
        });
        const cred = await window.LuminaFirebase.auth.signInWithCustomToken(res.custom_token);
        const user = cred.user;
        let savedProf = {};
        try {
          const snap = await window.LuminaFirebase.db.ref(`users/${user.uid}`).once("value");
          savedProf = snap.val() || {};
        } catch (_) {}
        await finishAuthenticatedLogin(user, { ...savedProf, email: user.email || vault.email, name: savedProf.name || vault.name || "Lumina Student" }, false);
      } catch (err) {
        hideLoggingInPopup();
        showErr(err?.message || "Quick login failed. Please log in with Email & Password.");
      }
    };

    const openQuickPinForVault = (vault) => {
      activeQuickVaultTarget = vault;
      const lbl = document.getElementById("quick-pin-account-label");
      if (lbl) {
        lbl.textContent = vault?.name ? `Enter PIN for ${vault.name}` : "Enter your saved PIN (no email needed)";
      }
      quickPinPanel?.classList.remove("hidden");
      const pIn = document.getElementById("quick-pin-login-input");
      if (pIn) { pIn.value = ""; setTimeout(() => pIn.focus(), 80); }
    };

    const unlockSelectedVault = async (vault) => {
      activeQuickVaultTarget = vault;
      clearAlerts();
      if (!vault || !vault.uid || !vault.quickSecret) {
        document.getElementById("no-bio-redirect-popup")?.classList.remove("hidden");
        return;
      }
      // If account only has PIN registered
      if ((vault.mode === "pin" && !vault.credIdB64) || !vault.credIdB64) {
        openQuickPinForVault(vault);
        return;
      }
      // 1. Native iOS IPA (Face ID / Touch ID) or Android APK (BiometricPrompt)
      if (hasNativeBiometricBridge()) {
        try {
          const res = await window.LuminaNativeBiometric.authenticate(`Unlock ${vault.name || "Lumina Edu LK"}`);
          if (!res || !res.success) throw new Error(res?.error || "Face ID / Fingerprint scan cancelled.");
          upsertQuickAccount(vault);
          await executeQuickFirebaseLogin(vault);
          return;
        } catch (err) {
          if (vault.pinHash) {
            openQuickPinForVault(vault);
          } else {
            showErr(err?.message || "Biometric verification cancelled.");
          }
          return;
        }
      }
      // 2. If saved via native app but opened in a web browser, fall back to PIN if available
      if (String(vault.credIdB64).startsWith("native_bio_")) {
        if (vault.pinHash) {
          openQuickPinForVault(vault);
          return;
        }
        showErr("Please unlock inside the Lumina app or add a PIN in Settings.");
        return;
      }
      // 3. Standard WebAuthn browser verification
      if (!window.PublicKeyCredential || !navigator.credentials?.get) {
        if (vault.pinHash) {
          openQuickPinForVault(vault);
          return;
        }
        document.getElementById("no-bio-redirect-popup")?.classList.remove("hidden");
        return;
      }
      try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            rpId: window.location.hostname,
            allowCredentials: [{ type: "public-key", id: b64ToBuf(vault.credIdB64) }],
            userVerification: "required",
            timeout: 60000,
          },
        });
        if (!assertion) throw new Error("Scan cancelled.");
        upsertQuickAccount(vault);
        await executeQuickFirebaseLogin(vault);
      } catch (err) {
        if (vault.pinHash) {
          openQuickPinForVault(vault);
        } else {
          showErr(err?.name === "NotAllowedError" ? "Face ID / Fingerprint scan cancelled." : (err?.message || "Biometric verification failed."));
        }
      }
    };

    const showQuickAccountPicker = (accounts) => {
      const modal = document.getElementById("quick-account-picker-modal");
      const listEl = document.getElementById("quick-account-picker-list");
      if (!modal || !listEl) return unlockSelectedVault(accounts[0]);
      listEl.innerHTML = "";
      accounts.forEach((acc) => {
        const initial = String(acc.name || acc.email || "L").trim().charAt(0).toUpperCase();
        const badges = [];
        if (acc.credIdB64) badges.push("Face ID / Fingerprint");
        if (acc.pinHash) badges.push("PIN");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-glass";
        btn.style.cssText = "width:100%;display:flex;align-items:center;gap:12px;padding:11px 13px;border-radius:14px;text-align:left;border:1px solid rgba(255,255,255,0.12);";
        btn.innerHTML = `
          <div style="width:40px;height:40px;border-radius:50%;background:linear-gradient(135deg,var(--accent),#f59e0b);color:#111;font-weight:800;font-size:1rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${initial}</div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.92rem;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${String(acc.name || "Lumina Student").replace(/</g, "&lt;")}</div>
            <div style="font-size:0.76rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${String(acc.email || "").replace(/</g, "&lt;")}</div>
            <div style="font-size:0.7rem;color:var(--accent);font-weight:700;margin-top:2px;">${badges.join(" • ") || "Quick Login"}</div>
          </div>
          <i class="fa-solid fa-chevron-right" style="color:var(--text-secondary);font-size:0.85rem;"></i>
        `;
        btn.onclick = () => {
          modal.classList.add("hidden");
          unlockSelectedVault(acc);
        };
        listEl.appendChild(btn);
      });
      modal.classList.remove("hidden");
    };

    document.getElementById("close-quick-account-picker")?.addEventListener("click", () => {
      document.getElementById("quick-account-picker-modal")?.classList.add("hidden");
    });

    document.getElementById("btn-quick-login-trigger")?.addEventListener("click", async () => {
      clearAlerts();
      const accounts = loadQuickAccounts();
      if (!accounts.length) {
        document.getElementById("no-bio-redirect-popup")?.classList.remove("hidden");
        return;
      }
      if (accounts.length === 1) {
        await unlockSelectedVault(accounts[0]);
      } else {
        showQuickAccountPicker(accounts);
      }
    });

    document.getElementById("btn-quick-pin-cancel")?.addEventListener("click", () => {
      quickPinPanel?.classList.add("hidden");
    });

    document.getElementById("btn-quick-pin-submit")?.addEventListener("click", async () => {
      clearAlerts();
      const vault = activeQuickVaultTarget || loadQuickVault();
      if (!vault) {
        document.getElementById("no-bio-redirect-popup")?.classList.remove("hidden");
        return;
      }
      const pin = (document.getElementById("quick-pin-login-input")?.value || "").replace(/\D/g, "");
      if (pin.length < 4) return showErr("Please enter your PIN.");
      const pinHash = await sha256Hex(`${vault.uid}:${pin}`);
      if (vault.pinHash && pinHash !== vault.pinHash) {
        return showRedPopup("Incorrect PIN. Please try again.");
      }
      quickPinPanel?.classList.add("hidden");
      upsertQuickAccount(vault);
      await executeQuickFirebaseLogin(vault, pinHash);
    });

    // STEP 4: Forgot Password with 6-Digit Email Code + Red Popup if Email Empty
    document.getElementById("auth-forgot-pwd-btn")?.addEventListener("click", async () => {
      clearAlerts();
      const email = (document.getElementById("login-email")?.value || "").trim().toLowerCase();
      if (!email) {
        showRedPopup("Please Type Your Email Address");
        document.getElementById("login-email")?.focus();
        return;
      }
      const btn = document.getElementById("auth-forgot-pwd-btn");
      if (btn) btn.disabled = true;
      showInfo("Sending 6-digit password reset code...");
      try {
        await callAuthApi("/api/auth/send-otp", { email, purpose: "reset" });
        resetEmailTarget = email;
        const disp = document.getElementById("reset-email-display");
        if (disp) disp.textContent = email;
        document.getElementById("reset-error")?.classList.add("hidden");
        ["reset-otp-input", "reset-new-password", "reset-confirm-password"].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.value = "";
        });
        clearAlerts();
        showOnlyStep(resetStep);
      } catch (err) {
        showErr(err?.message || "Could not send password reset code.");
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("btn-reset-confirm")?.addEventListener("click", async () => {
      const rErr = document.getElementById("reset-error");
      const btn = document.getElementById("btn-reset-confirm");
      rErr?.classList.add("hidden");
      const code = (document.getElementById("reset-otp-input")?.value || "").replace(/\D/g, "");
      const p1 = document.getElementById("reset-new-password")?.value || "";
      const p2 = document.getElementById("reset-confirm-password")?.value || "";
      if (code.length !== 6) {
        if (rErr) { rErr.textContent = "Code invalid"; rErr.classList.remove("hidden"); }
        return;
      }
      if (p1.length < 6) {
        if (rErr) { rErr.textContent = "New password must be at least 6 characters."; rErr.classList.remove("hidden"); }
        return;
      }
      if (p1 !== p2) {
        if (rErr) { rErr.textContent = "Passwords do not match."; rErr.classList.remove("hidden"); }
        return;
      }
      if (btn) btn.disabled = true;
      try {
        await callAuthApi("/api/auth/reset-password", { email: resetEmailTarget, code, new_password: p1 });
        saveDeviceCreds(resetEmailTarget, p1, "");
        showOnlyStep(formStep);
        const loginEmailEl = document.getElementById("login-email");
        if (loginEmailEl) loginEmailEl.value = resetEmailTarget;
        showInfo("Password updated! Log in with your new password.");
        window.LuminaToast?.("Password reset successfully!");
      } catch (err) {
        if (rErr) { rErr.textContent = "Code invalid"; rErr.classList.remove("hidden"); }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("btn-reset-resend")?.addEventListener("click", async () => {
      if (!resetEmailTarget) return;
      const rErr = document.getElementById("reset-error");
      rErr?.classList.add("hidden");
      try {
        await callAuthApi("/api/auth/send-otp", { email: resetEmailTarget, purpose: "reset" });
        window.LuminaToast?.("Verification Code Sent, Please Check Your Emails");
      } catch (err) {
        if (rErr) { rErr.textContent = err?.message || "Could not resend code."; rErr.classList.remove("hidden"); }
      }
    });

    document.getElementById("btn-reset-back")?.addEventListener("click", () => {
      showOnlyStep(formStep);
    });
  }

  function hideSplash() {
    const splash = document.getElementById("lumina-splash");
    if (splash) {
      splash.classList.add("fade-out");
      setTimeout(() => splash.remove(), 450);
    }
  }

  function boot() {
    try { applyUiDesign(getUiDesign());
    initHomeThemePicker(); } catch (e) { console.error(e); }
    try { syncAdminButtonVisibility(null); } catch (e) { console.error(e); }
    try { window.LuminaPDFViewer?.init(); } catch (e) { console.error(e); }
    try { window.LuminaVideoPlayer?.init(); } catch (e) { console.error(e); }
    try { bindGlobalUI(); } catch (e) { console.error(e); }
    try { initAnimations(); } catch (e) { console.error(e); }
    // Render Classes & Footer immediately in 0ms so Home screen is NEVER blank!
    try { renderClassesStage(); } catch (e) { console.error(e); }
    try { renderHomeFooterWidgets(); } catch (e) { console.error(e); }
    setTimeout(hideSplash, 2200);

    window.LuminaFirebase.init();
    window.LuminaFirebase.onReady((user, profile) => {
      applyProfileToUI(profile);

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        window.LuminaFirebase.db.ref("resources").on("value", (snap) => {
          const val = snap.val();
          liveResources = { ...window.LuminaSyllabus.sampleResources, ...(val || {}) };
          renderClassesStage();
        });
        window.LuminaFirebase.db.ref("lessonTutes").on("value", (snap) => {
          liveLessonTutes = snap.val() || {};
          renderClassesStage();
        });
        window.LuminaFirebase.db.ref("config").on("value", (snap) => {
          applyRemoteConfig(snap.val());
          renderClassesStage();
          renderHomeFooterWidgets();
        });
      }

      renderClassesStage();
      renderHomeFooterWidgets();
      window.LuminaChat.init(profile);
      window.LuminaAdmin.init();
      hideSplash();

      const info = getInfoBoxConfig();
      const seenVersion = localStorage.getItem("lumina_seen_info_v");
      if (info.enabled && String(info.version) !== seenVersion) {
        openTrilingualInfoBox();
        localStorage.setItem("lumina_seen_info_v", String(info.version));
      }
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./firebase-messaging-sw.js").catch(() => {});
    }
  }

  document.addEventListener("DOMContentLoaded", boot);

  function navigateToLesson({ subject, teacherId, lessonId, lessonName, year, category } = {}) {
    const teachers = window.LuminaSyllabus?.teachers || [];
    let resolvedTeacher = teachers.find((t) => t.id === teacherId);
    if (!resolvedTeacher && subject) {
      const subLower = String(subject).toLowerCase();
      resolvedTeacher = teachers.find((t) =>
        t.subjectId === subLower || t.subjectName.toLowerCase().includes(subLower)
      );
    }
    const resolvedTeacherId = resolvedTeacher?.id || teachers[0]?.id || "phy_anuradha";
    const resolvedSubject = resolvedTeacher?.subjectId || subject || "physics";
    let resolvedLessonId = lessonId || null;
    if (!resolvedLessonId && lessonName) {
      const syl = getSyllabusForSubject(resolvedSubject) || [];
      const q = String(lessonName).toLowerCase();
      const hit = syl.find((l) => l.title.toLowerCase().includes(q) || l.id.toLowerCase() === q);
      if (hit) resolvedLessonId = hit.id;
    }
    const cleanCat = String(category || "theory").toLowerCase().replace(/\s+/g, "_");
    const resolvedCategory = ["theory", "revision", "rapid_revision", "papers"].includes(cleanCat) ? cleanCat : "theory";
    navState = {
      year: year || "2026",
      category: resolvedCategory,
      teacherId: resolvedTeacherId,
      paperSubtype: null,
      lessonId: resolvedLessonId
    };
    switchView("home");
    renderClassesStage();
    updateBackButton();
  }

  return {
    navigateToLesson,
    getVisibilityConfig,
    saveVisibilityConfig,
    getSyllabusForSubject,
    saveSyllabusForSubject,
    getIntegrations,
    saveIntegrations,
    getSocialAndDownloadLinks,
    saveSocialAndDownloadLinks,
    getInfoBoxConfig,
    saveInfoBoxConfig,
    getUiDesign,
    saveUiDesign,
    applyUiDesign,
    applyUiColor,
    saveUiColor,
    switchView,
    updateBackButton,
    openOnboardingModal,
    onAccountSwitched,
    renderAccountSwitcher,
    showSwitchSuccessPopup,
    pushModalHistory: pushNavHistory
  };
})();

// ---- v7.2 Native App Browser OAuth Handoff (?native_login=sid) ----
(function initNativeLoginHandoff() {
  try {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get("native_login");
    if (!sid || window.LuminaNative?.isElectron) return;
    const renderHandoffOverlay = () => {
      if (document.getElementById("lumina-native-handoff")) return;
      const ov = document.createElement("div");
      ov.id = "lumina-native-handoff";
      ov.style.cssText = "position:fixed;inset:0;z-index:999999;background:radial-gradient(circle at top,#0b1d3a,#040814 75%);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;";
      ov.innerHTML = `
        <div style="width:100%;max-width:400px;background:rgba(15,23,42,0.86);border:1px solid rgba(56,189,248,0.35);border-radius:26px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.6);backdrop-filter:blur(20px);">
          <img src="./assets/lumina-logo.png" alt="Lumina Edu LK" style="width:68px;height:68px;border-radius:18px;margin-bottom:14px;box-shadow:0 10px 28px rgba(56,189,248,0.35);" />
          <h2 style="margin:0 0 8px;font-size:1.35rem;">Lumina Edu LK App Sign-In</h2>
          <p id="nh-status" style="margin:0 0 20px;font-size:0.9rem;color:#cbd5e1;line-height:1.5;">
            ඔයාගේ Google account එක select කරලා Lumina Edu LK Desktop App එකට ආරක්ෂිතව log වෙන්න.
          </p>
          <button id="nh-google-btn" type="button" style="width:100%;padding:13px 18px;border-radius:999px;border:none;background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;font-weight:700;font-size:0.95rem;cursor:pointer;box-shadow:0 10px 26px rgba(14,165,233,0.4);">
            Continue with Google
          </button>
        </div>
      `;
      document.body.appendChild(ov);
      const btn = document.getElementById("nh-google-btn");
      const status = document.getElementById("nh-status");
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = "Signing in...";
        try {
          if (!window.LuminaFirebase?.auth) window.LuminaFirebase?.init?.();
          const provider = new firebase.auth.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: "select_account" });
          const res = await window.LuminaFirebase.auth.signInWithPopup(provider);
          const idToken = res?.credential?.idToken || null;
          const accessToken = res?.credential?.accessToken || null;
          if (!idToken && !accessToken) throw new Error("Could not read Google credential.");
          btn.textContent = "Connecting to App...";
          let r = null;
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              r = await fetch("https://lumina-edu-lk-core.onrender.com/api/auth/native-relay", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sid, id_token: idToken, access_token: accessToken }),
              });
              if (r.ok) break;
            } catch (_) {}
            btn.textContent = `Waking server (${attempt + 2}/4)...`;
            await new Promise((res) => setTimeout(res, 2500));
          }
          if (!r || !r.ok) throw new Error("Could not reach Lumina server. Please try again.");
          status.innerHTML = `<span style="color:#4ade80;font-weight:700;">✅ Successfully signed in!</span><br/>දැන් මේ tab එක close කරලා Lumina Edu LK App එකට යන්න.`;
          btn.textContent = "Done — Close Tab";
          btn.disabled = false;
          btn.onclick = () => window.close();
          setTimeout(() => { try { window.close(); } catch (_) {} }, 1800);
        } catch (err) {
          status.innerHTML = `<span style="color:#fca5a5;">${String(err?.message || err)}</span>`;
          btn.disabled = false;
          btn.textContent = "Try Again with Google";
        }
      };
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderHandoffOverlay);
    else renderHandoffOverlay();
  } catch (_) {}
})();

  // --- Pull-down-to-reveal Liquid Glass Search Bar ---
  window.LuminaBindPullDownSearch = function bindPullDownSearch(scrollEl, wrapEl, inputEl) {
    if (!scrollEl || !wrapEl || wrapEl.dataset.pdBound) return;
    wrapEl.dataset.pdBound = "1";
    let startY = 0;
    let tracking = false;
    let wheelAccum = 0;
    let wheelResetTimer = null;

    const show = (focus = false) => {
      wrapEl.classList.add("revealed");
      if (focus && inputEl) setTimeout(() => inputEl.focus(), 140);
    };
    const hideIfEmpty = () => {
      if (!inputEl || !inputEl.value.trim()) {
        wrapEl.classList.remove("revealed");
      }
    };

    scrollEl.addEventListener("touchstart", (e) => {
      if (scrollEl.scrollTop <= 2 && e.touches?.length === 1) {
        startY = e.touches[0].clientY;
        tracking = true;
      } else {
        tracking = false;
      }
    }, { passive: true });

    scrollEl.addEventListener("touchmove", (e) => {
      if (!tracking || !e.touches?.length) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 42 && scrollEl.scrollTop <= 2) {
        show(false);
        tracking = false;
      }
    }, { passive: true });

    scrollEl.addEventListener("touchend", () => { tracking = false; }, { passive: true });

    scrollEl.addEventListener("wheel", (e) => {
      if (scrollEl.scrollTop <= 2 && e.deltaY < -8) {
        wheelAccum += Math.abs(e.deltaY);
        if (wheelAccum >= 32) {
          show(false);
          wheelAccum = 0;
        }
        clearTimeout(wheelResetTimer);
        wheelResetTimer = setTimeout(() => { wheelAccum = 0; }, 350);
      } else if (e.deltaY > 24 && scrollEl.scrollTop > 40) {
        hideIfEmpty();
      }
    }, { passive: true });

    scrollEl.addEventListener("scroll", () => {
      if (scrollEl.scrollTop > 90 && (!inputEl || !inputEl.value.trim())) {
        wrapEl.classList.remove("revealed");
      }
    }, { passive: true });

    inputEl?.addEventListener("blur", () => {
      setTimeout(hideIfEmpty, 180);
    });
  };

  function initClassesPullDownSearch() {
    const view = document.getElementById("view-classes");
    const wrap = document.getElementById("global-search-wrap");
    const input = document.getElementById("global-search-input");
    if (view && wrap && input) {
      window.LuminaBindPullDownSearch(view, wrap, input);
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initClassesPullDownSearch);
  } else {
    initClassesPullDownSearch();
  }

