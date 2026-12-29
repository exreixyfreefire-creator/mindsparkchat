/* ============================================================
   LUMINA EDU LK v2.3 — ADMIN PANEL CONTROLLER
   - Admin Lock Gate (default januzz / 0308 + Email Reset to rajithathejan21@gmail.com)
   - Tab 1: Papers Smart Telegram Auto-Upload
   - Tab 2: Paper Discussions YouTube Manager (Select Year -> Teacher -> Paper -> Paste YT URL)
   - Tab 3: Classic MindSpark Recordings & Whole Unit Tute Upload
   - Tab 4: Syllabus & Visibility Matrix
   - Tab 5: Logged-In Users Directory
   - Tab 6: Push Broadcast
   - Tab 7: Sheets, Links, Trilingual Info Box & Admin Lock Settings
   ============================================================ */

window.LuminaAdmin = (() => {
  let isAdminUnlocked = false;
  let adminCreds = { username: "januzz", password: "0308", recoveryEmail: "rajithathejan21@gmail.com" };

  function init() {
    loadAdminCredentials();
    bindLockModal();
    bindTabs();
    populateDropdowns();
    populateManageDropdowns();
    loadIntegrationsIntoForm();
    renderVisibilityMatrix();
    renderLessonEditor();
    bindActions();
  }

  function loadAdminCredentials() {
    const local = JSON.parse(localStorage.getItem("lumina_admin_auth") || "null");
    if (local && local.username && local.password) adminCreds = { ...adminCreds, ...local };

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/adminAuth").on("value", (snap) => {
        const val = snap.val();
        if (val && val.username && val.password) {
          adminCreds = { ...adminCreds, ...val };
          localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds));
        }
      });
    }
  }

  function requestOpenAdmin() {
    if (isAdminUnlocked) {
      window.LuminaApp.switchView("admin");
    try {
      const cfg = window.LuminaApp.getIntegrations();
      const bUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      fetch(`${bUrl}/health`, { mode: "cors" }).catch(() => {});
    } catch {}
      renderLoggedInUsers();
      refreshDiscussionPapersDropdown();
    populateManageDropdowns();
      return;
    }
    document.getElementById("admin-lock-error")?.classList.add("hidden");
    document.getElementById("admin-lock-user").value = "";
    document.getElementById("admin-lock-pass").value = "";
    document.getElementById("admin-lock-modal").classList.remove("hidden");
    document.getElementById("admin-lock-user")?.focus();
  }

  function lockAndExit() {
    isAdminUnlocked = false;
    window.LuminaApp.switchView("home");
    window.LuminaToast?.("Admin Panel locked.");
  }

  function bindLockModal() {
    document.getElementById("close-admin-lock")?.addEventListener("click", () => {
      document.getElementById("admin-lock-modal").classList.add("hidden");
    });

    document.getElementById("admin-lock-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const u = document.getElementById("admin-lock-user").value.trim();
      const p = document.getElementById("admin-lock-pass").value;
      const errBox = document.getElementById("admin-lock-error");

      if (u === adminCreds.username && p === adminCreds.password) {
        isAdminUnlocked = true;
        errBox.classList.add("hidden");
        document.getElementById("admin-lock-modal").classList.add("hidden");
        document.getElementById("cfg-admin-user").value = adminCreds.username;
        window.LuminaApp.switchView("admin");
        renderLoggedInUsers();
        refreshDiscussionPapersDropdown();
        populateManageDropdowns();
        window.LuminaToast?.("Admin Panel unlocked!");
      } else {
        errBox.textContent = "Invalid Admin username or password.";
        errBox.classList.remove("hidden");
      }
    });

    document.getElementById("admin-forgot-btn")?.addEventListener("click", async () => {
      const cfg = window.LuminaApp.getIntegrations();
      const backend = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      try {
        const res = await fetch(`${backend}/api/v1/admin/reset-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "rajithathejan21@gmail.com", username: adminCreds.username })
        });
        const data = await res.json();
        window.LuminaToast?.(data.message || "Reset email sent to rajithathejan21@gmail.com!");
      } catch {
        window.LuminaToast?.("Reset request logged for rajithathejan21@gmail.com.");
      }
    });
  }

  function bindTabs() {
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".admin-panel-tab").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const tabId = btn.dataset.adminTab;
        document.getElementById(`admin-tab-${tabId}`)?.classList.add("active");
        if (tabId === "users") renderLoggedInUsers();
        if (tabId === "discussions") refreshDiscussionPapersDropdown();
        if (tabId === "manage") populateManageDropdowns();
        if (tabId === "themes") renderThemePicker();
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
    if (recTeacher) {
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
      recTeacher.addEventListener("change", updateRecLessons);
      updateRecLessons();
    }

    const recYearSel = document.getElementById("rec-year");
    const sync2026Panel = () => {
      const p26 = document.getElementById("auto-2026-lesson-panel");
      if (p26) p26.classList.toggle("hidden", (recYearSel?.value || "") !== "2026");
    };
    recYearSel?.addEventListener("change", sync2026Panel);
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
      const isPapers = catSel.value === "papers";
      lessonWrap?.classList.toggle("hidden", isPapers);
      const t = window.LuminaSyllabus.teachers.find((x) => x.id === teacherSel.value);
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

    if (!items.length) {
      listEl.innerHTML = `<div class="muted" style="font-size:0.85rem;padding:12px 0;">No uploaded ${cat} found for this selection.</div>`;
    } else {
      listEl.innerHTML = items.map((item, idx) => `
        <div class="tute-list-row" data-mgr-row="${idx}" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.92rem;">${idx + 1}. ${item.title || "Untitled"}</div>
              <div class="muted" style="font-size:0.76rem;">${item.date || ""}${item.paperType ? ` • ${item.paperType}` : ""}${item.videoUrl ? " • Video" : ""}${item.pdfUrl ? " • PDF" : ""}</div>
            </div>
            <div style="display:flex;gap:8px;flex-shrink:0;">
              <button type="button" class="btn-glass sm" data-mgr-edit="${idx}"><i class="fa-solid fa-pen"></i> Edit</button>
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
    tutesEl.innerHTML = tutes.map((t, idx) => `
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
    const newUser = document.getElementById("cfg-admin-user").value.trim();
    const newPass = document.getElementById("cfg-admin-pass").value.trim();
    if (!newUser || !newPass) {
      window.LuminaToast?.("Enter both new username and new password.");
      return;
    }
    adminCreds = { username: newUser, password: newPass, recoveryEmail: "rajithathejan21@gmail.com" };
    localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref("config/adminAuth").set(adminCreds).catch(() => {});
    }
    document.getElementById("cfg-admin-pass").value = "";
    window.LuminaToast?.("Admin Panel username & password updated!");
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
      send_push_notification: sendPush
    };

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      clearInterval(timer);
      if (!res.ok) throw new Error(data.detail || "Ingestion failed");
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
            title: `${year} ${category.toUpperCase()} — ${teacher?.name || "Lumina"}`,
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
          cross_theory: crossTheory
        })
      });
      const data = await res.json();
      clearInterval(timer);
      if (!res.ok) throw new Error(data.detail || "Failed to fetch tutes");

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


  async function runAuto2026LessonPack() {
    const year = document.getElementById("rec-year")?.value || "";
    const category = document.getElementById("rec-category")?.value || "revision";
    const teacherId = document.getElementById("rec-teacher")?.value || "";
    const lessonId = document.getElementById("rec-lesson")?.value || "";
    const crossTheory = document.getElementById("rec-cross-theory")?.checked || false;
    const link = (document.getElementById("auto-2026-link-input")?.value || "").trim();
    const logEl = document.getElementById("auto-2026-pack-log");
    const btn = document.getElementById("run-auto-2026-pack-btn");

    if (year !== "2026") {
      window.LuminaToast?.("Auto Lesson Pack import is strictly for 2026 Theory / Revision only.");
      return;
    }
    if (!link) {
      window.LuminaToast?.("Paste the 2026 Telegram lesson pack message link first.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Importing 2026 Lesson Pack...`;
    logEl.classList.remove("hidden");
    const t0 = performance.now();
    logEl.textContent = "⚡ Extracting 2026 YouTube recordings (top→bottom) & uploading Tute PDFs... 0.0s";
    const timer = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      logEl.textContent = `⚡ Extracting 2026 YouTube recordings (top→bottom) & uploading Tute PDFs... ${sec}s`;
    }, 100);

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/lesson-pack-2026`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_link: link,
          year: "2026",
          category,
          teacher_id: teacherId,
          lesson_id: lessonId,
          cross_theory: crossTheory
        })
      });
      const data = await res.json();
      clearInterval(timer);
      if (!res.ok) throw new Error(data.detail || "2026 Lesson Pack import failed");

      const recs = data.recordings || [];
      const tutes = data.tutes || [];

      // Mirror client-side to Firebase RTDB for instant guaranteed live sync
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        const keys = [`2026_${category}_${teacherId}_${lessonId}`];
        if (crossTheory && category === "revision") {
          keys.push(`2026_theory_${teacherId}_${lessonId}`);
        }
        for (const key of keys) {
          if (recs.length) {
            const rRef = window.LuminaFirebase.db.ref(`resources/${key}`);
            const rSnap = await rRef.once("value");
            const existing = Array.isArray(rSnap.val()) ? rSnap.val() : Object.values(rSnap.val() || {});
            const seenV = new Set(existing.map((x) => x && x.videoUrl));
            recs.forEach((r) => {
              if (r && r.videoUrl && !seenV.has(r.videoUrl)) {
                existing.push(r);
                seenV.add(r.videoUrl);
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
        `⚡ Done in ${sec}s! Imported ${recs.length} recording(s) & ${tutes.length} tute PDF(s):\n` +
        recs.map((r, i) => `  ${i + 1}. ${r.title}`).join("\n") +
        (tutes.length ? `\n\nAttached Whole Tutes (${tutes.length}):\n` + tutes.map((t, i) => `  • ${t.name}`).join("\n") : "");
      document.getElementById("auto-2026-link-input").value = "";
      window.LuminaToast?.(`Imported ${recs.length} recordings & ${tutes.length} tutes cleanly!`);
    } catch (err) {
      clearInterval(timer);
      logEl.textContent = `Error: ${err.message}`;
      window.LuminaToast?.(`2026 Auto-Import failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-bolt"></i> Auto-Import 2026 Recordings & Whole Tutes`;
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
          cross_theory: crossTheory
        })
      });
      const data = await res.json();
      clearInterval(timer);
      if (!res.ok) throw new Error(data.detail || `Failed to upload ${bookLabel}`);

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
  function renderThemePicker() {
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
        window.LuminaApp.applyUiDesign(selectedUiDesignId);
        renderThemePicker();
      });
    });
  }

  async function renderLoggedInUsers() {
    const listEl = document.getElementById("admin-users-list");
    const countEl = document.getElementById("admin-users-count");
    if (!listEl) return;

    let users = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      try {
        const snap = await window.LuminaFirebase.db.ref("users").once("value");
        const val = snap.val() || {};
        users = Object.entries(val).map(([uid, u]) => ({ ...u, uid }));
      } catch {}
    } else {
      users = Object.values(window.LuminaChat?.getUsersDirectory?.() || {});
    }

    users.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    if (countEl) countEl.textContent = String(users.length);

    if (!users.length) {
      listEl.innerHTML = `<div class="muted" style="padding:12px;">No registered users found yet.</div>`;
      return;
    }

    listEl.innerHTML = users.map((u) => {
      const seenStr = u.lastSeen ? new Date(u.lastSeen).toLocaleString() : "Unknown";
      return `
        <div class="admin-lesson-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <img src="${u.dp || "./assets/lumina-logo.png"}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;" />
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${u.name || "Student"} <span class="muted">(@${u.username || "user"})</span></div>
              <div class="muted" style="font-size:0.75rem;">${u.email || "Guest"}${u.phone ? ` • ${u.phone}` : ""} • Last seen: ${seenStr}</div>
            </div>
          </div>
          <span class="paper-tag">${u.online ? "Online" : "Active"}</span>
        </div>
      `;
    }).join("");
  }

  function renderVisibilityMatrix() {
    const box = document.getElementById("admin-visibility-matrix");
    if (!box) return;
    const vis = window.LuminaApp.getVisibilityConfig();

    box.innerHTML = window.LuminaSyllabus.years.map((y) => {
      const yCfg = vis[y] || { visible: true, theory: true, revision: true, papers: true, fullPaper: true, halfPaper: true };
      return `
        <div class="vis-card">
          <strong>Batch ${y}</strong>
          <label class="vis-row"><span>Show ${y} Home Button</span><input type="checkbox" data-vis="${y}.visible" ${yCfg.visible !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Theory</span><input type="checkbox" data-vis="${y}.theory" ${yCfg.theory !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Revision</span><input type="checkbox" data-vis="${y}.revision" ${yCfg.revision !== false ? "checked" : ""} /></label>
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
        updated[year] = updated[year] || { visible: true, theory: true, revision: true, papers: true, fullPaper: true, halfPaper: true };
        updated[year][key] = cb.checked;
        window.LuminaApp.saveVisibilityConfig(updated);
        window.LuminaToast?.(`Updated ${year} ${key} visibility`);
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

  return { init, requestOpenAdmin, lockAndExit, renderLoggedInUsers, isUnlocked: () => isAdminUnlocked };
})();