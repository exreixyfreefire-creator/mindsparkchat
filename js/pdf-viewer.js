/* ============================================================
   LUMINA EDU LK v2.11 — HIGH-SPEED BUILT-IN PDF VIEWER & DOWNLOADER
   Powered by PDF.js with Zoom, Page Nav, Night Mode, Direct Download
   & Mobile "Can't see the pdf? Then Try Download Button" Popup
   ============================================================ */

window.LuminaPDFViewer = (() => {
  let pdfDoc = null;
  let currentPage = 1;
  let currentScale = 1.25;
  let currentUrl = "";
  let currentTitle = "Document.pdf";
  let rendering = false;

  const modal = () => document.getElementById("pdf-viewer-modal");
  const canvas = () => document.getElementById("pdf-render-canvas");
  const viewportEl = () => document.getElementById("pdf-canvas-viewport");
  const loadingEl = () => document.getElementById("pdf-loading");

  function isMobileDevice() {
    return window.innerWidth <= 768 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
  }

  function ensureMobilePopup() {
    let popup = document.getElementById("pdf-mobile-help-popup");
    if (popup) return popup;

    popup = document.createElement("div");
    popup.id = "pdf-mobile-help-popup";
    popup.className = "hidden";
    popup.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:10050",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "padding:20px",
      "background:rgba(4,9,20,0.68)",
      "backdrop-filter:blur(10px)",
      "-webkit-backdrop-filter:blur(10px)"
    ].join(";");

    popup.innerHTML = `
      <div class="glass-card" style="max-width:340px;width:100%;padding:22px 20px;text-align:center;position:relative;border:1px solid rgba(148,163,184,0.28);box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <button type="button" id="pdf-mobile-popup-close" class="icon-btn" aria-label="Close" style="position:absolute;top:12px;right:12px;width:32px;height:32px;">
          <i class="fa-solid fa-xmark"></i>
        </button>
        <div style="font-size:2rem;color:#60a5fa;margin-bottom:10px;">
          <i class="fa-solid fa-file-pdf"></i>
        </div>
        <div style="font-weight:700;font-size:1rem;line-height:1.45;color:#f8fafc;margin-bottom:16px;padding:0 10px;">
          Can't see the pdf? Then Try Download Button
        </div>
        <button type="button" id="pdf-mobile-popup-download" class="btn-primary" style="width:100%;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 18px;font-size:0.95rem;border-radius:999px;">
          <i class="fa-solid fa-download"></i> Download
        </button>
      </div>
    `;

    document.body.appendChild(popup);

    popup.querySelector("#pdf-mobile-popup-close")?.addEventListener("click", hideMobilePopup);
    popup.addEventListener("click", (e) => {
      if (e.target === popup) hideMobilePopup();
    });
    popup.querySelector("#pdf-mobile-popup-download")?.addEventListener("click", () => {
      hideMobilePopup();
      downloadFile(currentUrl, currentTitle);
    });

    return popup;
  }

  function showMobilePopup() {
    const popup = ensureMobilePopup();
    popup.classList.remove("hidden");
  }

  function hideMobilePopup() {
    const popup = document.getElementById("pdf-mobile-help-popup");
    if (popup) popup.classList.add("hidden");
  }

  function init() {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    document.getElementById("pdf-close-btn")?.addEventListener("click", close);
    document.getElementById("pdf-prev-page")?.addEventListener("click", () => {
      if (currentPage > 1) renderPage(currentPage - 1);
    });
    document.getElementById("pdf-next-page")?.addEventListener("click", () => {
      if (pdfDoc && currentPage < pdfDoc.numPages) renderPage(currentPage + 1);
    });
    document.getElementById("pdf-zoom-in")?.addEventListener("click", () => {
      currentScale = Math.min(3.0, +(currentScale + 0.2).toFixed(2));
      renderPage(currentPage);
    });
    document.getElementById("pdf-zoom-out")?.addEventListener("click", () => {
      currentScale = Math.max(0.6, +(currentScale - 0.2).toFixed(2));
      renderPage(currentPage);
    });
    document.getElementById("pdf-night-toggle")?.addEventListener("click", () => {
      viewportEl()?.classList.toggle("night-mode");
    });
    document.getElementById("pdf-download-btn")?.addEventListener("click", () => {
      downloadFile(currentUrl, currentTitle);
    });
  }

  async function open(url, title = "Lumina_Document.pdf") {
    currentUrl = url;
    currentTitle = title.endsWith(".pdf") ? title : `${title}.pdf`;
    currentPage = 1;
    currentScale = window.innerWidth < 768 ? 1.0 : 1.3;

    document.getElementById("pdf-doc-title").textContent = currentTitle;
    modal().classList.remove("hidden");
    loadingEl().innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Loading PDF...`;
    loadingEl().classList.remove("hidden");

    if (isMobileDevice()) {
      showMobilePopup();
    }

    try {
      if (!window.pdfjsLib) throw new Error("PDF.js not loaded");
      const loadingTask = window.pdfjsLib.getDocument({
        url,
        withCredentials: false
      });
      pdfDoc = await loadingTask.promise;
      document.getElementById("pdf-page-count").textContent = String(pdfDoc.numPages);
      await renderPage(1);
    } catch (err) {
      console.warn("[LuminaPDFViewer] Falling back to download prompt:", err);
      loadingEl().innerHTML = `
        <div style="text-align:center;padding:24px 16px;max-width:320px;margin:0 auto;">
          <div style="font-size:2rem;color:#60a5fa;margin-bottom:10px;"><i class="fa-solid fa-file-pdf"></i></div>
          <div style="font-weight:700;font-size:0.98rem;line-height:1.45;margin-bottom:14px;">Can't see the pdf? Then Try Download Button</div>
          <button type="button" id="pdf-fallback-download-btn" class="btn-primary" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 22px;border-radius:999px;">
            <i class="fa-solid fa-download"></i> Download
          </button>
        </div>
      `;
      document.getElementById("pdf-fallback-download-btn")?.addEventListener("click", () => {
        downloadFile(currentUrl, currentTitle);
      });
    }
  }

  async function renderPage(num) {
    if (!pdfDoc || rendering) return;
    rendering = true;
    currentPage = num;

    try {
      const page = await pdfDoc.getPage(num);
      const vp = page.getViewport({ scale: currentScale });
      const c = canvas();
      const ctx = c.getContext("2d");
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${Math.floor(vp.width)}px`;
      c.style.height = `${Math.floor(vp.height)}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      document.getElementById("pdf-page-num").textContent = String(num);
      document.getElementById("pdf-zoom-label").textContent = `${Math.round(currentScale * 100)}%`;
      loadingEl().classList.add("hidden");
    } finally {
      rendering = false;
    }
  }

  async function downloadFile(url, filename) {
    window.LuminaToast?.(`Downloading ${filename}...`);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Network error");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      window.open(url, "_blank", "noopener");
    }
  }

  function close() {
    hideMobilePopup();
    modal().classList.add("hidden");
    pdfDoc = null;
  }

  return { init, open, close, downloadFile };
})();
