/* ============================================================
   LUMINA EDU LK v7.0 — PINPOINT TOUCH SPARK FX + SMART PERF TIER
   - Ultra-focused micro-spark burst strictly at exact tap point
   - Dynamically uses active --accent & --accent-2 theme colors
   - Auto-detects low-budget Android devices for silky 60fps
   ============================================================ */

(() => {
  if (window.LuminaFX) return;

  // Auto-detect low-budget Android / constrained hardware for smooth 60fps Liquid Glass
  const isLowEnd =
    (navigator.deviceMemory && navigator.deviceMemory <= 3) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  if (isLowEnd) {
    document.documentElement.classList.add("low-end-device");
    document.body?.classList?.add("low-end-device");
  }

  const STYLE_ID = "lumina-fx-spark-styles";
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      .lfx-spark-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 100050;
        overflow: hidden;
      }
      .lfx-ring {
        position: fixed;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        margin-top: -7px;
        border-radius: 50%;
        border: 1.5px solid var(--accent, #38bdf8);
        box-shadow: 0 0 10px var(--accent, #38bdf8);
        opacity: 0.9;
        will-change: transform, opacity;
        animation: lfxRingPop 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
      .lfx-dot {
        position: fixed;
        width: 4px;
        height: 4px;
        margin-left: -2px;
        margin-top: -2px;
        border-radius: 50%;
        will-change: transform, opacity;
        animation: lfxSparkFly 0.42s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes lfxRingPop {
        0% { transform: scale(0.4); opacity: 0.95; }
        100% { transform: scale(2.35); opacity: 0; }
      }
      @keyframes lfxSparkFly {
        0% { transform: translate3d(0, 0, 0) scale(1); opacity: 1; }
        100% { transform: translate3d(var(--tx), var(--ty), 0) scale(0.15); opacity: 0; }
      }
    `;
    document.head.appendChild(st);
  }

  let layer = null;
  function getLayer() {
    if (!layer || !layer.isConnected) {
      layer = document.createElement("div");
      layer.className = "lfx-spark-layer";
      document.body.appendChild(layer);
    }
    return layer;
  }

  let lastSparkAt = 0;
  function spawnSpark(x, y) {
    const now = performance.now();
    if (now - lastSparkAt < 55) return;
    lastSparkAt = now;

    const host = getLayer();
    const cs = getComputedStyle(document.documentElement);
    const c1 = (cs.getPropertyValue("--accent") || "#38bdf8").trim();
    const c2 = (cs.getPropertyValue("--accent-2") || "#818cf8").trim();

    const ring = document.createElement("span");
    ring.className = "lfx-ring";
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    host.appendChild(ring);

    const count = isLowEnd ? 5 : 8;
    const frag = document.createDocumentFragment();
    const dots = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.35 - 0.175);
      const dist = 14 + Math.random() * 14; // tight pinpoint burst strictly around click
      const dot = document.createElement("span");
      dot.className = "lfx-dot";
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
      dot.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
      dot.style.setProperty("--ty", `${Math.sin(angle) * dist}px`);
      dot.style.background = i % 2 === 0 ? c1 : c2;
      dot.style.boxShadow = `0 0 6px ${i % 2 === 0 ? c1 : c2}`;
      frag.appendChild(dot);
      dots.push(dot);
    }
    host.appendChild(frag);

    setTimeout(() => {
      ring.remove();
      dots.forEach((d) => d.remove());
    }, 460);
  }

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button && e.button !== 0) return;
      spawnSpark(e.clientX, e.clientY);
    },
    { passive: true }
  );

  window.LuminaFX = { spawnSpark, isLowEnd };
})();
