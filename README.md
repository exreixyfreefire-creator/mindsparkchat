# Lumina Edu LK v2 — Complete Multi-Language Rebuild

A full-stack, zero-downtime educational platform and WhatsApp-parity messaging app engineered with **JavaScript (PWA + Service Worker)**, **Python (FastAPI + Telethon + Firebase Admin)**, **C++17 (High-Speed PDF Sanitizer)**, **C (Zero-Downtime Process Watchdog)**, **Cloudflare Workers (R2 Edge CDN)**, and **Google Apps Script (Google Sheets API)**.

## Architecture Highlights
- **Frontend PWA (`index.html`, `css/style.css`, `js/*`)**:
  - Liquid Glass floating bottom navigation (`Classes`, `Messages`, `Status`, `Settings`).
  - Strictly English main UI with a dismissible **Trilingual Info Box** (Sinhala, Tamil, English).
  - Batch years `2026`, `2027`, `2028`, `2029` → `Theory`, `Revision`, `Papers` (Full, Main, Half), all toggleable (Hide/Show) from the Admin Panel.
  - 2019 New A/L Syllabus with **Chemistry Unit 07 as a single Organic Chemistry lesson** and **Physics 04. Optics** explicitly included, plus a live Admin Syllabus Editor (insert/reorder/rename/hide lessons).
  - Built-in **PDF.js Viewer** (Zoom, Night Mode, Direct Download) and **Recording Video Player** (0.75x–2.0x speed, ±10s skip, Resume position, PiP, YouTube/HLS/MP4).
  - **WhatsApp-Parity Messaging**: Auto-join `Lumina Edu LK` and `Lumina Note Sharing` channels for both existing and new users, `You have Unread Messages (N)` banner + Scroll-to-Bottom button, `@mention` member picker → clickable profile link → mute-bypass push notifications with sender DP, replies, reactions, voice notes, attachments, and Status updates.
- **Backend (`backend/`)**:
  - **Python Core (`backend/python_core/`)**: Telethon MTProto smart parser handling per-teacher Paper & Theory/Revision structures, automatic Sinhala Medium filtering for Bio papers & tutes, zero source leakage, Firebase RTDB publishing, and instant FCM push notifications.
  - **C++17 Engine (`backend/cpp_pdf_engine/`)**: Offset-preserving PDF metadata sanitizer and page counter.
  - **C Watchdog (`backend/c_watchdog/`)**: Ultra-lightweight supervisor keeping the API alive with automatic crash recovery.
- **Edge & Sheets (`edge/`, `google_apps_script/`)**:
  - Cloudflare Worker for byte-range R2 PDF streaming.
  - Google Apps Script Web App configurable directly inside the Admin Panel.

## Quick Start (New GitHub Repo)
1. Push this entire folder to your new GitHub repository and enable **GitHub Pages** (or deploy to Cloudflare Pages) for the frontend.
2. Open `js/firebase-config.js` and `firebase-messaging-sw.js` and paste your **existing Lumina Firebase config** so all existing users log in seamlessly without creating new accounts.
3. Deploy the backend using `docker compose up -d --build` on any VPS / Render / Railway / Fly.io instance with your `.env` secrets (`TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION_STRING`, `R2_*`, `FIREBASE_DATABASE_URL`) and `secrets/serviceAccountKey.json`.
4. Open the **Admin Panel** inside the app to configure your **Backend URL**, **Google Sheets Web App URL**, **Social/Download Links**, **Trilingual Info Box**, and **Class Visibility**.
