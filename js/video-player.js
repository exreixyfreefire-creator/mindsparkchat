/* ============================================================
   LUMINA EDU LK — BUILT-IN RECORDING VIDEO PLAYER
   - Instant in-site YouTube iframe playback (no waiting on iframe_api!)
   - Fixes Error 153 / embed blocks via referrerpolicy="strict-origin-when-cross-origin"
     + conditional origin param + automatic youtube.com <-> youtube-nocookie.com fallback
   - Removes false-positive 6s VPN timeout popup (only shows popup on real embed errors)
   - Full YouTube URL parsing (watch?si=...&v=, m.youtube.com, live/, shorts/, youtu.be/)
   - Google Drive video preview iframe + MP4 / HLS (.m3u8), Speed 0.75x-2.0x, Resume & PiP
   ============================================================ */

window.LuminaVideoPlayer = (() => {
  let activeVideoEl = null;
  let hlsInstance = null;
  let ytPlayer = null;
  let ytApiLoaded = false;
  let ytApiLoading = false;
  let ytApiFailed = false;
  let ytCallbacks = [];
  let currentId = "";
  let currentYtUrl = "";
  let currentYtId = "";
  let currentYtHostTried = "";
  let activeOpenToken = 0;

  const modal = () => document.getElementById("video-player-modal");
  const stage = () => document.getElementById("video-stage");
  const controlsBar = () => document.getElementById("video-custom-controls");
  const vpnBanner = () => document.getElementById("vpn-info-banner");
  const vpnPopup = () => document.getElementById("vpn-popup-modal");
  const ytBtn = () => document.getElementById("watch-via-yt-btn");
  const ytPopupBtn = () => document.getElementById("vpn-popup-yt-btn");

  function init() {
    document.getElementById("video-close-btn")?.addEventListener("click", close);
    document.getElementById("close-vpn-banner")?.addEventListener("click", () => {
      vpnBanner()?.classList.add("hidden");
    });
    document.getElementById("close-vpn-popup")?.addEventListener("click", () => {
      vpnPopup()?.classList.add("hidden");
    });
    document.getElementById("video-speed-select")?.addEventListener("change", (e) => {
      const rate = parseFloat(e.target.value);
      if (activeVideoEl) activeVideoEl.playbackRate = rate;
      if (ytPlayer && typeof ytPlayer.setPlaybackRate === "function") {
        try { ytPlayer.setPlaybackRate(rate); } catch {}
      }
    });
    document.getElementById("video-play-toggle")?.addEventListener("click", () => {
      if (!activeVideoEl) return;
      if (activeVideoEl.paused) activeVideoEl.play();
      else activeVideoEl.pause();
    });
    document.getElementById("video-back-10")?.addEventListener("click", () => {
      if (activeVideoEl) activeVideoEl.currentTime = Math.max(0, activeVideoEl.currentTime - 10);
    });
    document.getElementById("video-fwd-10")?.addEventListener("click", () => {
      if (activeVideoEl) activeVideoEl.currentTime = Math.min(activeVideoEl.duration || 0, activeVideoEl.currentTime + 10);
    });
    document.getElementById("video-seek-bar")?.addEventListener("input", (e) => {
      if (activeVideoEl && activeVideoEl.duration) {
        activeVideoEl.currentTime = (parseFloat(e.target.value) / 100) * activeVideoEl.duration;
      }
    });
    document.getElementById("video-pip-btn")?.addEventListener("click", async () => {
      if (activeVideoEl && document.pictureInPictureEnabled) {
        try { await activeVideoEl.requestPictureInPicture(); } catch {}
      }
    });
  }

  function ensureYouTubeAPI(cb) {
    if (window.YT && window.YT.Player) {
      cb();
      return;
    }
    if (ytApiFailed) return;
    ytCallbacks.push(cb);
    if (ytApiLoading) return;
    ytApiLoading = true;

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      ytApiLoaded = true;
      ytApiLoading = false;
      if (typeof prev === "function") {
        try { prev(); } catch {}
      }
      const pending = ytCallbacks.splice(0, ytCallbacks.length);
      pending.forEach((fn) => {
        try { fn(); } catch {}
      });
    };

    if (!ytApiLoaded && !document.getElementById("yt-iframe-api-script")) {
      const s = document.createElement("script");
      s.id = "yt-iframe-api-script";
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      s.onerror = () => {
        ytApiLoading = false;
        ytApiFailed = true;
        ytCallbacks = [];
      };
      document.head.appendChild(s);
    }
  }

  function showVpnErrorPopup() {
    if (!currentYtUrl) return;
    if (ytPopupBtn()) ytPopupBtn().href = currentYtUrl;
    vpnPopup()?.classList.remove("hidden");
  }

  function extractYouTubeId(url) {
    const raw = String(url || "").trim();
    const m = raw.match(
      /(?:youtu\.be\/|(?:m\.|www\.|music\.)?youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|live\/|shorts\/|watch\?(?:[^#&]*&)?v=))([A-Za-z0-9_-]{11})/i
    );
    return m ? m[1] : null;
  }

  function extractDriveId(url) {
    const raw = String(url || "").trim();
    const m = raw.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([A-Za-z0-9_-]+)/i);
    return m ? m[1] : null;
  }

  function buildYouTubeEmbedUrl(ytId, hostBase) {
    const params = new URLSearchParams({
      autoplay: "1",
      rel: "0",
      modestbranding: "1",
      playsinline: "1",
      enablejsapi: "1",
      iv_load_policy: "3"
    });
    if (window.location && /^https?:\/\//i.test(window.location.origin || "")) {
      params.set("origin", window.location.origin);
    }
    return `${hostBase}/embed/${encodeURIComponent(ytId)}?${params.toString()}`;
  }

  function mountYouTubeIframe(ytId, hostBase, token) {
    if (token !== activeOpenToken || modal()?.classList.contains("hidden")) return;
    if (ytPlayer && ytPlayer.destroy) {
      try { ytPlayer.destroy(); } catch {}
      ytPlayer = null;
    }

    currentYtHostTried = hostBase;
    const iframeId = "yt-embed-iframe";
    const embedSrc = buildYouTubeEmbedUrl(ytId, hostBase);
    stage().innerHTML = `
      <iframe
        id="${iframeId}"
        src="${embedSrc}"
        title="Lumina Video Player"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        allowfullscreen
        style="width:min(1080px,100%);height:min(600px,100%);aspect-ratio:16/9;border:0;border-radius:14px;background:#000;">
      </iframe>`;

    // Attach YT API softly for playback speed & genuine error fallback (video already plays immediately!)
    ensureYouTubeAPI(() => {
      if (token !== activeOpenToken || modal()?.classList.contains("hidden")) return;
      const el = document.getElementById(iframeId);
      if (!el) return;
      try {
        ytPlayer = new window.YT.Player(iframeId, {
          events: {
            onReady: (ev) => {
              const selRate = parseFloat(document.getElementById("video-speed-select")?.value || "1");
              if (selRate && selRate !== 1 && ev?.target?.setPlaybackRate) {
                try { ev.target.setPlaybackRate(selRate); } catch {}
              }
            },
            onError: (ev) => {
              if (token !== activeOpenToken || modal()?.classList.contains("hidden")) return;
              const code = Number(ev?.data || 0);
              // Retry once with youtube-nocookie.com if www.youtube.com hits an embed/referrer restriction
              if (
                currentYtHostTried === "https://www.youtube.com" &&
                (code === 101 || code === 150 || code === 153)
              ) {
                mountYouTubeIframe(ytId, "https://www.youtube-nocookie.com", token);
                return;
              }
              showVpnErrorPopup();
            }
          }
        });
      } catch {}
    });
  }

  function open(url, title = "Class Recording", subtitle = "") {
    if (!url) return;
    cleanup();
    const token = ++activeOpenToken;
    currentId = `lumina_vid_${btoa(unescape(encodeURIComponent(url))).slice(0, 24)}`;
    const titleEl = document.getElementById("video-title");
    const subEl = document.getElementById("video-subtitle");
    if (titleEl) titleEl.textContent = title || "Class Recording";
    if (subEl) subEl.textContent = subtitle || "";
    modal().classList.remove("hidden");
    window.LuminaApp?.pushModalHistory?.("video");

    const ytId = extractYouTubeId(url);
    if (ytId) {
      currentYtId = ytId;
      currentYtUrl = `https://www.youtube.com/watch?v=${ytId}`;
      controlsBar().classList.add("hidden");
      if (ytBtn()) ytBtn().href = currentYtUrl;
      if (ytPopupBtn()) ytPopupBtn().href = currentYtUrl;
      vpnBanner()?.classList.remove("hidden");
      mountYouTubeIframe(ytId, "https://www.youtube.com", token);
      return;
    }

    const driveId = extractDriveId(url);
    if (driveId) {
      currentYtId = "";
      currentYtUrl = "";
      vpnBanner()?.classList.add("hidden");
      controlsBar().classList.add("hidden");
      stage().innerHTML = `
        <iframe
          src="https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview"
          title="Lumina Video Player"
          allow="autoplay; fullscreen"
          allowfullscreen
          style="width:min(1080px,100%);height:min(600px,100%);aspect-ratio:16/9;border:0;border-radius:14px;background:#000;">
        </iframe>`;
      return;
    }

    currentYtId = "";
    currentYtUrl = "";
    vpnBanner()?.classList.add("hidden");
    controlsBar().classList.remove("hidden");
    const video = document.createElement("video");
    video.controls = false;
    video.playsInline = true;
    video.preload = "metadata";
    stage().innerHTML = "";
    stage().appendChild(video);
    activeVideoEl = video;

    if (url.includes(".m3u8") && window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls();
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(video);
    } else {
      video.src = url;
    }

    const savedSec = parseFloat(localStorage.getItem(currentId) || "0");
    video.addEventListener("loadedmetadata", () => {
      if (savedSec > 5 && savedSec < (video.duration - 10)) {
        video.currentTime = savedSec;
        window.LuminaToast?.(`Resumed from ${formatTime(savedSec)}`);
      }
      video.play().catch(() => {});
    });

    video.addEventListener("timeupdate", () => {
      if (!video.duration) return;
      const pct = (video.currentTime / video.duration) * 100;
      document.getElementById("video-seek-bar").value = String(pct);
      document.getElementById("video-time-display").textContent =
        `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
      localStorage.setItem(currentId, String(Math.floor(video.currentTime)));
    });

    video.addEventListener("play", () => {
      document.getElementById("video-play-toggle").innerHTML = `<i class="fa-solid fa-pause"></i>`;
    });
    video.addEventListener("pause", () => {
      document.getElementById("video-play-toggle").innerHTML = `<i class="fa-solid fa-play"></i>`;
    });
  }

  function formatTime(sec) {
    const s = Math.floor(sec || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function cleanup() {
    activeOpenToken += 1;
    vpnPopup()?.classList.add("hidden");
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch {} ytPlayer = null; }
    if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
    if (activeVideoEl) { activeVideoEl.pause(); activeVideoEl.src = ""; activeVideoEl = null; }
    stage().innerHTML = "";
    vpnBanner()?.classList.add("hidden");
  }

  function close() {
    cleanup();
    modal().classList.add("hidden");
  }

  return { init, open, close, extractYouTubeId };
})();
