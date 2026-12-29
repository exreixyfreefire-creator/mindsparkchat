/* ============================================================
   LUMINA EDU LK v7.0 — WHATSAPP-STYLE "MOVE AND SCALE" CROPPER
   - Supports: circle (DP), cover (16:7), wallpaper (9:16)
   - Touch 1-finger drag + 2-finger pinch zoom + mouse drag + slider
   - Zero external dependencies, 60fps Canvas export
   ============================================================ */

(() => {
  if (window.LuminaCropper) return;

  const STYLE_ID = "lumina-cropper-styles";
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      .lcrop-backdrop {
        position: fixed;
        inset: 0;
        z-index: 100020;
        background: rgba(4, 6, 12, 0.96);
        backdrop-filter: blur(22px);
        -webkit-backdrop-filter: blur(22px);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: max(18px, env(safe-area-inset-top, 18px)) 16px max(22px, env(safe-area-inset-bottom, 22px));
        color: #f8fafc;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.2s ease;
      }
      .lcrop-backdrop.open {
        opacity: 1;
        pointer-events: auto;
      }
      .lcrop-header {
        text-align: center;
        padding: 6px 0 8px;
      }
      .lcrop-title {
        font-size: 17px;
        font-weight: 700;
        letter-spacing: 0.2px;
      }
      .lcrop-sub {
        font-size: 12px;
        color: #94a3b8;
        margin-top: 3px;
      }
      .lcrop-stage {
        position: relative;
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        margin: 8px 0;
      }
      .lcrop-frame {
        position: relative;
        overflow: hidden;
        background: #0b101d;
        box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.62), 0 0 0 2px rgba(255, 255, 255, 0.65);
        cursor: grab;
        touch-action: none;
      }
      .lcrop-frame:active { cursor: grabbing; }
      .lcrop-frame.shape-circle {
        width: min(82vw, 320px);
        height: min(82vw, 320px);
        border-radius: 50%;
      }
      .lcrop-frame.shape-cover {
        width: min(92vw, 440px);
        height: min(40vw, 192px);
        border-radius: 18px;
      }
      .lcrop-frame.shape-wallpaper {
        width: min(68vw, 270px);
        height: min(116vw, 460px);
        max-height: 58vh;
        border-radius: 26px;
      }
      .lcrop-img {
        position: absolute;
        left: 50%;
        top: 50%;
        transform-origin: center center;
        will-change: transform;
        pointer-events: none;
        max-width: none;
      }
      .lcrop-controls {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 8px 12px 14px;
      }
      .lcrop-slider {
        width: min(240px, 62vw);
        accent-color: var(--accent, #38bdf8);
      }
      .lcrop-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 8px 0;
        max-width: 480px;
        width: 100%;
        margin: 0 auto;
      }
      .lcrop-btn {
        border: none;
        background: transparent;
        color: #f8fafc;
        font-size: 17px;
        font-weight: 600;
        padding: 10px 16px;
        border-radius: 12px;
        cursor: pointer;
      }
      .lcrop-btn.primary {
        color: var(--accent, #38bdf8);
        font-weight: 700;
      }
      .lcrop-btn.reset {
        font-size: 13px;
        color: #94a3b8;
        background: rgba(255, 255, 255, 0.08);
        padding: 6px 12px;
        border-radius: 999px;
      }
    `;
    document.head.appendChild(st);
  }

  let modalEl = null;

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.className = "lcrop-backdrop";
    modalEl.innerHTML = `
      <div class="lcrop-header">
        <div class="lcrop-title" id="lcrop-title">Move and scale</div>
        <div class="lcrop-sub">Drag to position · Pinch or slide to zoom</div>
      </div>
      <div class="lcrop-stage" id="lcrop-stage">
        <div class="lcrop-frame shape-circle" id="lcrop-frame">
          <img class="lcrop-img" id="lcrop-img" alt="Crop preview" />
        </div>
      </div>
      <div>
        <div class="lcrop-controls">
          <span style="font-size:12px;color:#94a3b8;">−</span>
          <input type="range" class="lcrop-slider" id="lcrop-zoom" min="1" max="3.5" step="0.01" value="1" />
          <span style="font-size:12px;color:#94a3b8;">+</span>
          <button type="button" class="lcrop-btn reset" id="lcrop-reset">Reset</button>
        </div>
        <div class="lcrop-footer">
          <button type="button" class="lcrop-btn" id="lcrop-cancel">Cancel</button>
          <button type="button" class="lcrop-btn primary" id="lcrop-choose">Choose</button>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);
    return modalEl;
  }

  function open({ file, shape = "circle", title = "Move and scale", quality = 0.88 } = {}) {
    return new Promise((resolve) => {
      if (!file) return resolve(null);
      const root = ensureModal();
      const frame = root.querySelector("#lcrop-frame");
      const imgEl = root.querySelector("#lcrop-img");
      const zoomSlider = root.querySelector("#lcrop-zoom");
      const titleEl = root.querySelector("#lcrop-title");
      const cancelBtn = root.querySelector("#lcrop-cancel");
      const chooseBtn = root.querySelector("#lcrop-choose");
      const resetBtn = root.querySelector("#lcrop-reset");

      titleEl.textContent = title;
      frame.className = `lcrop-frame shape-${shape}`;

      const objUrl = URL.createObjectURL(file);
      let natW = 1, natH = 1, baseScale = 1, zoom = 1, offsetX = 0, offsetY = 0;

      const clampOffsets = () => {
        const fw = frame.clientWidth || 300;
        const fh = frame.clientHeight || 300;
        const dispW = natW * baseScale * zoom;
        const dispH = natH * baseScale * zoom;
        const maxX = Math.max(0, (dispW - fw) / 2);
        const maxY = Math.max(0, (dispH - fh) / 2);
        offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
        offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
      };

      const renderTransform = () => {
        clampOffsets();
        imgEl.style.transform = `translate(-50%, -50%) translate3d(${offsetX}px, ${offsetY}px, 0) scale(${baseScale * zoom})`;
      };

      imgEl.onload = () => {
        natW = imgEl.naturalWidth || 1;
        natH = imgEl.naturalHeight || 1;
        const fw = frame.clientWidth || 300;
        const fh = frame.clientHeight || 300;
        baseScale = Math.max(fw / natW, fh / natH);
        zoom = 1;
        offsetX = 0;
        offsetY = 0;
        zoomSlider.value = "1";
        renderTransform();
      };
      imgEl.src = objUrl;

      // Pointer & Pinch handling
      const pointers = new Map();
      let lastPinchDist = 0;
      let lastX = 0, lastY = 0;

      const onPointerDown = (e) => {
        e.preventDefault();
        frame.setPointerCapture?.(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) {
          lastX = e.clientX;
          lastY = e.clientY;
        } else if (pointers.size === 2) {
          const pts = Array.from(pointers.values());
          lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
      };

      const onPointerMove = (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) {
          offsetX += e.clientX - lastX;
          offsetY += e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          renderTransform();
        } else if (pointers.size === 2) {
          const pts = Array.from(pointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (lastPinchDist > 0) {
            zoom = Math.max(1, Math.min(3.5, zoom * (dist / lastPinchDist)));
            zoomSlider.value = String(zoom);
            renderTransform();
          }
          lastPinchDist = dist;
        }
      };

      const onPointerUp = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size === 1) {
          const remaining = Array.from(pointers.values())[0];
          lastX = remaining.x;
          lastY = remaining.y;
        }
        lastPinchDist = 0;
      };

      const onWheel = (e) => {
        e.preventDefault();
        zoom = Math.max(1, Math.min(3.5, zoom - e.deltaY * 0.0018));
        zoomSlider.value = String(zoom);
        renderTransform();
      };

      const onSlider = () => {
        zoom = parseFloat(zoomSlider.value) || 1;
        renderTransform();
      };

      const onReset = () => {
        zoom = 1; offsetX = 0; offsetY = 0;
        zoomSlider.value = "1";
        renderTransform();
      };

      const cleanup = () => {
        root.classList.remove("open");
        frame.removeEventListener("pointerdown", onPointerDown);
        frame.removeEventListener("pointermove", onPointerMove);
        frame.removeEventListener("pointerup", onPointerUp);
        frame.removeEventListener("pointercancel", onPointerUp);
        frame.removeEventListener("wheel", onWheel);
        zoomSlider.removeEventListener("input", onSlider);
        resetBtn.removeEventListener("click", onReset);
        cancelBtn.onclick = null;
        chooseBtn.onclick = null;
        setTimeout(() => URL.revokeObjectURL(objUrl), 500);
      };

      frame.addEventListener("pointerdown", onPointerDown);
      frame.addEventListener("pointermove", onPointerMove);
      frame.addEventListener("pointerup", onPointerUp);
      frame.addEventListener("pointercancel", onPointerUp);
      frame.addEventListener("wheel", onWheel, { passive: false });
      zoomSlider.addEventListener("input", onSlider);
      resetBtn.addEventListener("click", onReset);

      cancelBtn.onclick = () => {
        cleanup();
        resolve(null);
      };

      chooseBtn.onclick = () => {
        const fw = frame.clientWidth || 300;
        const fh = frame.clientHeight || 300;
        const outSizes = {
          circle: [512, 512],
          cover: [1200, 525],
          wallpaper: [720, 1280],
        };
        const [outW, outH] = outSizes[shape] || [512, 512];
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");

        const totalScale = baseScale * zoom;
        const srcW = fw / totalScale;
        const srcH = fh / totalScale;
        const srcX = (natW - srcW) / 2 - offsetX / totalScale;
        const srcY = (natH - srcH) / 2 - offsetY / totalScale;

        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(imgEl, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

        const dataUrl = canvas.toDataURL("image/jpeg", shape === "wallpaper" ? 0.8 : quality);
        canvas.toBlob(
          (blob) => {
            cleanup();
            if (!blob) return resolve({ file, dataUrl });
            const croppedFile = new File([blob], `lumina_${shape}_${Date.now()}.jpg`, { type: "image/jpeg" });
            resolve({ file: croppedFile, dataUrl });
          },
          "image/jpeg",
          shape === "wallpaper" ? 0.8 : quality
        );
      };

      requestAnimationFrame(() => root.classList.add("open"));
    });
  }

  window.LuminaCropper = { open };
})();
