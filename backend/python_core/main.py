"""
Lumina Edu LK v2.6 — FastAPI Turbo High-Availability Backend Server
Includes:
  - Lifespan Warmup (Pre-connects Telethon + R2 + Firebase on boot -> 0ms cold handshake)
  - Parallel Telegram Paper Ingestion + C++17 PDF Sanitizer + R2 Upload
  - Non-blocking Background FCM Push Notifications
  - Direct Media Upload to R2 (Chat Photos/Videos/PDFs/WAV Voice Notes)
  - Admin Password Reset Email Trigger (to rajithathejan21@gmail.com)
"""

import asyncio
import gc
from contextlib import asynccontextmanager
import os
import re
import secrets
import smtplib
import tempfile
import time
from email.message import EmailMessage
from pathlib import Path
from typing import List, Optional

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from fcm_notifier import (
    init_firebase_admin,
    send_chat_and_mention_notifications,
    send_topic_notification,
)
from telegram_ingestor import (
    ingest_quote_blocks_smart,
    ingest_2026_lesson_pack,
    ingest_telegram_message,
    ingest_whole_tutes_from_telegram,
    shutdown_clients,
    upload_to_r2,
    warmup_clients,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_firebase_admin()
    await warmup_clients()
    yield
    await shutdown_clients()


app = FastAPI(title="Lumina Edu LK v2.6 Turbo Core API", version="2.6.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from lumina_ai_router import router as lumina_ai_router
app.include_router(lumina_ai_router)

ADMIN_RECOVERY_EMAIL = os.getenv("ADMIN_RECOVERY_EMAIL", "rajithathejan21@gmail.com")
ADMIN_ALLOWED_EMAILS = {
    e.strip().lower()
    for e in os.getenv("LUMINA_ADMIN_EMAILS", "rajithathejan21@gmail.com,exreixyfreefire@gmail.com").split(",")
    if e.strip()
}


class IngestRequest(BaseModel):
    message_link: str
    year: str
    category: str
    teacher_id: str
    lesson_id: Optional[str] = None
    paper_type: Optional[str] = None
    extra_youtube_url: Optional[str] = None
    filter_sinhala_tutes: bool = True
    send_push_notification: bool = True
    async_mode: bool = False


class ChatNotifyRequest(BaseModel):
    roomId: str
    roomName: str
    senderId: str
    senderName: str
    senderDp: str
    text: str
    mentions: List[str] = []
    bypassMuteForMentions: bool = True


class BroadcastRequest(BaseModel):
    title: str
    body: str
    topic: str = "all_users"
    image: Optional[str] = None


@app.get("/health")
async def healthcheck():
    return {"status": "ok", "service": "lumina-python-core", "version": "2.6.0", "ts": int(time.time())}


def _save_to_firebase_rtdb(req: IngestRequest, result: dict):
    if not init_firebase_admin():
        return
    from firebase_admin import db
    if req.category == "papers":
        path = f"resources/{req.year}_papers_{req.teacher_id}"
    else:
        path = f"resources/{req.year}_{req.category}_{req.teacher_id}_{req.lesson_id or 'general'}"
    existing = db.reference(path).get() or []
    if not isinstance(existing, list):
        existing = list(existing.values())
    clean_record = {k: v for k, v in result.items() if k not in ("uploaded_files", "elapsed_sec")}
    clean_record["id"] = f"res_{int(time.time())}"
    clean_record["date"] = time.strftime("%Y-%m-%d")
    clean_record["createdAt"] = int(time.time() * 1000)
    existing.append(clean_record)
    db.reference(path).set(existing)


@app.post("/api/v1/ingest/telegram")
async def ingest_endpoint(req: IngestRequest, background_tasks: BackgroundTasks):
    if req.async_mode:
        _prune_old_jobs()
        job_id = f"tg_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
        INGEST_JOBS[job_id] = {
            "job_id": job_id,
            "status": "running",
            "progress": "Connecting to Telegram & scanning Sinhala papers/discussions...",
            "created": time.time(),
        }

        async def _run_tg():
            try:
                result = await ingest_telegram_message(
                    message_link=req.message_link,
                    year=req.year,
                    category=req.category,
                    teacher_id=req.teacher_id,
                    lesson_id=req.lesson_id,
                    paper_type=req.paper_type,
                    filter_sinhala_tutes=req.filter_sinhala_tutes,
                    extra_youtube_url=req.extra_youtube_url,
                )
                INGEST_JOBS[job_id]["progress"] = "Saving paper & R2 PDFs to Firebase..."
                await asyncio.to_thread(_save_to_firebase_rtdb, req, result)
                push_queued = False
                if req.send_push_notification:
                    push_queued = True
                    asyncio.create_task(
                        asyncio.to_thread(
                            send_topic_notification,
                            f"batch_{req.year}",
                            f"New {req.year} {req.category.replace('_', ' ').title()} Uploaded!",
                            f"{result.get('title', 'New resource')} is now available on Lumina Edu LK.",
                        )
                    )
                INGEST_JOBS[job_id].update({
                    "status": "done",
                    "result": {**result, "push_sent": push_queued},
                    "progress": "Completed!",
                })
            except Exception as exc:
                INGEST_JOBS[job_id].update({"status": "error", "error": str(exc)})
            finally:
                gc.collect()

        asyncio.create_task(_run_tg())
        return {"job_id": job_id, "status": "running"}

    try:
        result = await ingest_telegram_message(
            message_link=req.message_link,
            year=req.year,
            category=req.category,
            teacher_id=req.teacher_id,
            lesson_id=req.lesson_id,
            paper_type=req.paper_type,
            filter_sinhala_tutes=req.filter_sinhala_tutes,
            extra_youtube_url=req.extra_youtube_url,
        )
        await asyncio.to_thread(_save_to_firebase_rtdb, req, result)
        push_queued = False
        if req.send_push_notification:
            push_queued = True
            background_tasks.add_task(
                send_topic_notification,
                f"batch_{req.year}",
                f"New {req.year} {req.category.replace('_', ' ').title()} Uploaded!",
                f"{result.get('title', 'New resource')} is now available on Lumina Edu LK.",
            )
        gc.collect()
        return {**result, "push_sent": push_queued}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _run_ffmpeg_media(src: Path, out_path: Path, mode: str, start_sec: Optional[float], end_sec: Optional[float]) -> bool:
    """Fast FFmpeg processor for iOS-compatible H.264/AAC video stickers & trimmed/standard videos."""
    import subprocess
    trim_args = []
    if start_sec is not None and start_sec >= 0:
        trim_args += ["-ss", f"{start_sec:.3f}"]
    if end_sec is not None and end_sec > (start_sec or 0):
        trim_args += ["-to", f"{end_sec:.3f}"]

    if mode == "sticker":
        cmd = [
            "ffmpeg", "-y", "-threads", "1", *trim_args, "-i", str(src),
            "-vf", "scale='min(480,iw)':'min(480,ih)':force_original_aspect_ratio=decrease,fps=24,pad=ceil(iw/2)*2:ceil(ih/2)*2",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-max_muxing_queue_size", "1024",
            "-movflags", "+faststart", str(out_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
        return res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0

    if mode == "video_high":
        if trim_args:
            cmd_copy = ["ffmpeg", "-y", "-threads", "1", *trim_args, "-i", str(src), "-c", "copy", "-movflags", "+faststart", str(out_path)]
            res = subprocess.run(cmd_copy, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=240)
            if res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0:
                return True
            cmd_hq = [
                "ffmpeg", "-y", "-threads", "1", *trim_args, "-i", str(src),
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-max_muxing_queue_size", "1024",
                "-movflags", "+faststart", str(out_path)
            ]
            res2 = subprocess.run(cmd_hq, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=360)
            return res2.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0
        return False

    if mode == "video_standard":
        cmd_std = [
            "ffmpeg", "-y", "-threads", "1", *trim_args, "-i", str(src),
            "-vf", "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-max_muxing_queue_size", "1024",
            "-movflags", "+faststart", str(out_path)
        ]
        res = subprocess.run(cmd_std, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=360)
        return res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0

    return False


@app.post("/api/v1/upload/media")
async def upload_media(
    file: UploadFile = File(...),
    folder: str = Form("uploads"),
    mode: str = Form("raw"),
    start_sec: Optional[float] = Form(None),
    end_sec: Optional[float] = Form(None),
):
    """Uploads images, videos, stickers, WAV voice notes, or PDFs directly to Lumina Cloudflare R2 CDN."""
    try:
        orig_name = Path(file.filename or "file.bin").name.replace(" ", "_")
        safe_name = f"{int(time.time())}_{orig_name}"
        base_tmp = None  # Use /tmp disk to avoid 64MB /dev/shm limit
        with tempfile.TemporaryDirectory(prefix="lumina_up_", dir=base_tmp) as tmpdir:
            dest = Path(tmpdir) / safe_name
            with open(dest, "wb") as out_f:
                while True:
                    chunk = await file.read(1024 * 1024)
                    if not chunk:
                        break
                    out_f.write(chunk)

            upload_path = dest
            upload_name = safe_name
            content_type = file.content_type or "application/octet-stream"

            if mode in ("sticker", "video_high", "video_standard"):
                mp4_name = f"{Path(safe_name).stem}.mp4"
                mp4_path = Path(tmpdir) / f"proc_{mp4_name}"
                try:
                    ok = await asyncio.to_thread(_run_ffmpeg_media, dest, mp4_path, mode, start_sec, end_sec)
                    if ok:
                        upload_path = mp4_path
                        upload_name = mp4_name
                        content_type = "video/mp4"
                except Exception as ff_exc:
                    print(f"[media] FFmpeg skipped ({mode}): {ff_exc}")

            key = f"{folder.strip('/')}/{upload_name}"
            url = await asyncio.to_thread(upload_to_r2, upload_path, key, content_type)
        return {"status": "ok", "url": url, "name": upload_name}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/admin/reset-email")
def send_admin_reset_email():
    """Generates a 6-digit recovery code and emails it to rajithathejan21@gmail.com."""
    code = f"{secrets.randbelow(900000) + 100000}"
    if init_firebase_admin():
        from firebase_admin import db
        db.reference("config/adminResetCode").set({
            "code": code,
            "expiresAt": int(time.time() * 1000) + 15 * 60 * 1000,
            "email": ADMIN_RECOVERY_EMAIL,
        })

    smtp_user = os.getenv("SMTP_USER", "")
    smtp_pass = os.getenv("SMTP_PASS", "")
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))

    if smtp_user and smtp_pass:
        try:
            em = EmailMessage()
            em["Subject"] = "Lumina Edu LK — Admin Password Reset Code"
            em["From"] = smtp_user
            em["To"] = ADMIN_RECOVERY_EMAIL
            em.set_content(f"Your Lumina Edu LK Admin Panel reset code is: {code}\nValid for 15 minutes.")
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as s:
                s.starttls()
                s.login(smtp_user, smtp_pass)
                s.send_message(em)
            return {"status": "sent", "to": ADMIN_RECOVERY_EMAIL}
        except Exception as exc:
            return {"status": "stored_in_db", "detail": str(exc)}

    return {"status": "stored_in_db", "to": ADMIN_RECOVERY_EMAIL}


@app.post("/api/v1/notify/chat")
def notify_chat(req: ChatNotifyRequest, background_tasks: BackgroundTasks):
    background_tasks.add_task(
        send_chat_and_mention_notifications,
        room_id=req.roomId,
        room_name=req.roomName,
        sender_id=req.senderId,
        sender_name=req.senderName,
        sender_dp=req.senderDp,
        text=req.text,
        mentions=req.mentions,
        bypass_mute_for_mentions=req.bypassMuteForMentions,
    )
    return {"status": "ok", "queued": True}


@app.post("/api/v1/notify/broadcast")
def notify_broadcast(req: BroadcastRequest, background_tasks: BackgroundTasks):
    background_tasks.add_task(
        send_topic_notification,
        topic=req.topic,
        title=req.title,
        body=req.body,
        image=req.image,
    )
    return {"status": "ok", "sent": True}


class WholeTutesRequest(BaseModel):
    tute_link: str
    year: str
    category: str
    teacher_id: str
    lesson_id: str
    cross_theory: bool = False
    async_mode: bool = False


def _save_whole_tutes_rtdb(req: WholeTutesRequest, tutes: list):
    if not init_firebase_admin():
        return
    from firebase_admin import db
    keys = [f"{req.year}_{req.category}_{req.teacher_id}_{req.lesson_id}"]
    if req.cross_theory and req.category == "revision":
        keys.append(f"{req.year}_theory_{req.teacher_id}_{req.lesson_id}")
    for key in keys:
        ref = db.reference(f"lessonTutes/{key}")
        existing = ref.get() or []
        if not isinstance(existing, list):
            existing = list(existing.values())
        seen_urls = {t.get("url") for t in existing if isinstance(t, dict)}
        for t in tutes:
            if t.get("url") not in seen_urls:
                existing.append(t)
                seen_urls.add(t.get("url"))
        ref.set(existing)


@app.post("/api/v1/ingest/whole-tutes")
async def ingest_whole_tutes_endpoint(req: WholeTutesRequest):
    if req.async_mode:
        _prune_old_jobs()
        job_id = f"wt_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
        INGEST_JOBS[job_id] = {
            "job_id": job_id,
            "status": "running",
            "progress": "Scanning Telegram tutes & streaming Sinhala PDFs to R2...",
            "created": time.time(),
        }

        async def _run_wt():
            try:
                result = await ingest_whole_tutes_from_telegram(
                    tute_link=req.tute_link,
                    year=req.year,
                    category=req.category,
                    teacher_id=req.teacher_id,
                    lesson_id=req.lesson_id,
                )
                INGEST_JOBS[job_id]["progress"] = "Saving tutes to Firebase..."
                await asyncio.to_thread(_save_whole_tutes_rtdb, req, result["tutes"])
                INGEST_JOBS[job_id].update({"status": "done", "result": result, "progress": "Completed!"})
            except Exception as exc:
                INGEST_JOBS[job_id].update({"status": "error", "error": str(exc)})
            finally:
                gc.collect()

        asyncio.create_task(_run_wt())
        return {"job_id": job_id, "status": "running"}

    try:
        result = await ingest_whole_tutes_from_telegram(
            tute_link=req.tute_link,
            year=req.year,
            category=req.category,
            teacher_id=req.teacher_id,
            lesson_id=req.lesson_id,
        )
        await asyncio.to_thread(_save_whole_tutes_rtdb, req, result["tutes"])
        gc.collect()
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class LessonPack2026Request(BaseModel):
    message_link: str
    year: str = "2026"
    category: str = "revision"
    teacher_id: str
    lesson_id: str
    cross_theory: bool = False


def _save_2026_lesson_pack_rtdb(req: LessonPack2026Request, recordings: list, tutes: list):
    if not init_firebase_admin():
        return
    from firebase_admin import db

    keys = [f"{req.year}_{req.category}_{req.teacher_id}_{req.lesson_id}"]
    if req.cross_theory and req.category == "revision":
        keys.append(f"{req.year}_theory_{req.teacher_id}_{req.lesson_id}")

    for key in keys:
        if recordings:
            rec_ref = db.reference(f"resources/{key}")
            existing_recs = rec_ref.get() or []
            if isinstance(existing_recs, dict):
                existing_recs = list(existing_recs.values())
            seen_vids = {r.get("videoUrl") for r in existing_recs if isinstance(r, dict) and r.get("videoUrl")}
            for r in recordings:
                if r.get("videoUrl") not in seen_vids:
                    existing_recs.append(r)
                    seen_vids.add(r.get("videoUrl"))
            rec_ref.set(existing_recs)

        if tutes:
            tute_ref = db.reference(f"lessonTutes/{key}")
            existing_tutes = tute_ref.get() or []
            if isinstance(existing_tutes, dict):
                existing_tutes = list(existing_tutes.values())
            seen_urls = {t.get("url") for t in existing_tutes if isinstance(t, dict) and t.get("url")}
            for t in tutes:
                if t.get("url") not in seen_urls:
                    existing_tutes.append(t)
                    seen_urls.add(t.get("url"))
            tute_ref.set(existing_tutes)


INGEST_JOBS: dict = {}


def _prune_old_jobs():
    now = time.time()
    stale = [jid for jid, j in INGEST_JOBS.items() if now - j.get("created", now) > 600]
    for jid in stale:
        INGEST_JOBS.pop(jid, None)
    if stale:
        gc.collect()


@app.get("/api/v1/ingest/job/{job_id}")
async def get_ingest_job_status(job_id: str):
    job = INGEST_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or expired.")
    return job


@app.post("/api/v1/ingest/lesson-pack-2026")
async def ingest_lesson_pack_2026_endpoint(req: LessonPack2026Request):
    """Async background Lesson Pack auto-importer (ALL Years & ALL Teachers — zero Render timeout)."""
    _prune_old_jobs()
    job_id = f"lp_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
    INGEST_JOBS[job_id] = {
        "job_id": job_id,
        "status": "running",
        "progress": "Connecting to Telegram & reading lesson pack...",
        "created": time.time(),
    }

    async def _run():
        try:
            result = await ingest_2026_lesson_pack(
                message_link=req.message_link,
                year=req.year,
                category=req.category,
                teacher_id=req.teacher_id,
                lesson_id=req.lesson_id,
            )
            INGEST_JOBS[job_id]["progress"] = "Saving recordings & tutes to Firebase..."
            await asyncio.to_thread(
                _save_2026_lesson_pack_rtdb,
                req,
                result.get("recordings", []),
                result.get("tutes", []),
            )
            INGEST_JOBS[job_id].update({"status": "done", "result": result, "progress": "Completed!"})
        except Exception as exc:
            INGEST_JOBS[job_id].update({"status": "error", "error": str(exc)})
        finally:
            gc.collect()

    asyncio.create_task(_run())
    return {"job_id": job_id, "status": "running"}


class SmartQuoteBlocksRequest(BaseModel):
    message_link: str
    year: str
    category: str
    teacher_id: str
    fallback_lesson_id: str = ""
    cross_theory: bool = False
    syllabus_lessons: Optional[list] = None


def _save_smart_quote_blocks_rtdb(req: SmartQuoteBlocksRequest, routed: list):
    if not init_firebase_admin():
        return
    from firebase_admin import db

    for entry in routed:
        l_id = entry.get("lessonId")
        rec = entry.get("recording") or {}
        tutes = entry.get("tutes") or []
        if not l_id:
            continue

        keys = [f"{req.year}_{req.category}_{req.teacher_id}_{l_id}"]
        if req.cross_theory and req.category == "revision":
            keys.append(f"{req.year}_theory_{req.teacher_id}_{l_id}")

        for key in keys:
            if rec.get("videoUrl") or rec.get("pdfUrl"):
                r_ref = db.reference(f"resources/{key}")
                existing = r_ref.get() or []
                if isinstance(existing, dict):
                    existing = list(existing.values())
                match_idx = next(
                    (i for i, x in enumerate(existing) if isinstance(x, dict) and rec.get("videoUrl") and x.get("videoUrl") == rec.get("videoUrl")),
                    None,
                )
                if match_idx is None:
                    existing.append(rec)
                    r_ref.set(existing)
                elif rec.get("pdfUrl") and not existing[match_idx].get("pdfUrl"):
                    existing[match_idx]["pdfUrl"] = rec["pdfUrl"]
                    r_ref.set(existing)

            if tutes:
                t_ref = db.reference(f"lessonTutes/{key}")
                existing_t = t_ref.get() or []
                if isinstance(existing_t, dict):
                    existing_t = list(existing_t.values())
                seen_u = {x.get("url") for x in existing_t if isinstance(x, dict) and x.get("url")}
                changed = False
                for t in tutes:
                    if t.get("url") and t.get("url") not in seen_u:
                        existing_t.append(t)
                        seen_u.add(t.get("url"))
                        changed = True
                if changed:
                    t_ref.set(existing_t)


@app.post("/api/v1/ingest/smart-quote-blocks")
async def ingest_smart_quote_blocks_endpoint(req: SmartQuoteBlocksRequest):
    """Async background Smart Quote-Block Auto-Router (ALL Years & ALL Teachers — zero Render timeout)."""
    _prune_old_jobs()
    job_id = f"sq_{int(time.time() * 1000)}_{secrets.token_hex(4)}"
    INGEST_JOBS[job_id] = {
        "job_id": job_id,
        "status": "running",
        "progress": "Connecting to Telegram & parsing quoted lessons...",
        "created": time.time(),
    }

    def _on_prog(msg: str):
        if job_id in INGEST_JOBS:
            INGEST_JOBS[job_id]["progress"] = msg

    async def _run():
        try:
            result = await ingest_quote_blocks_smart(
                message_link=req.message_link,
                year=req.year,
                category=req.category,
                teacher_id=req.teacher_id,
                fallback_lesson_id=req.fallback_lesson_id,
                syllabus_lessons=getattr(req, "syllabus_lessons", None),
                progress_cb=_on_prog,
            )
            INGEST_JOBS[job_id]["progress"] = "Saving routed lessons & tutes to Firebase..."
            await asyncio.to_thread(_save_smart_quote_blocks_rtdb, req, result.get("routed", []))
            INGEST_JOBS[job_id].update({"status": "done", "result": result, "progress": "Completed!"})
        except Exception as exc:
            INGEST_JOBS[job_id].update({"status": "error", "error": str(exc)})

    asyncio.create_task(_run())
    return {"job_id": job_id, "status": "running"}


# ==============================================================================
# NATIVE DESKTOP / MOBILE GOOGLE SIGN-IN RELAY (1-Time Ephemeral Handoff)
# ==============================================================================
NATIVE_AUTH_RELAY: dict = {}

class NativeAuthRelayRequest(BaseModel):
    sid: str
    id_token: Optional[str] = None
    access_token: Optional[str] = None

def _prune_native_auth_relay():
    now = time.time()
    expired = [k for k, v in NATIVE_AUTH_RELAY.items() if now - v.get("ts", 0) > 150]
    for k in expired:
        NATIVE_AUTH_RELAY.pop(k, None)

@app.post("/api/auth/native-relay")
async def post_native_auth_relay(req: NativeAuthRelayRequest):
    _prune_native_auth_relay()
    sid = (req.sid or "").strip()
    if not sid or len(sid) < 8 or len(sid) > 96:
        raise HTTPException(status_code=400, detail="Invalid session id")
    if not req.id_token and not req.access_token:
        raise HTTPException(status_code=400, detail="Missing Google OAuth token")
    NATIVE_AUTH_RELAY[sid] = {
        "id_token": req.id_token,
        "access_token": req.access_token,
        "ts": time.time(),
    }
    return {"ok": True}

@app.get("/api/auth/native-relay/{sid}")
async def get_native_auth_relay(sid: str):
    _prune_native_auth_relay()
    item = NATIVE_AUTH_RELAY.pop(sid, None)
    if not item:
        return {"status": "pending"}
    return {
        "status": "ready",
        "id_token": item.get("id_token"),
        "access_token": item.get("access_token"),
    }


# ==============================================================================
# v11.3 — 6-DIGIT EMAIL OTP VERIFICATION, PASSWORD RESET & QUICK BIOMETRIC/PIN AUTH
# ==============================================================================
import hashlib
import hmac

_MEM_OTP_STORE: dict = {}
_MEM_QUICK_TOKENS: dict = {}


def _safe_email_key(email: str) -> str:
    return hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()[:32]


def _get_smtp_config():
    user = (os.getenv("SMTP_USER") or os.getenv("SMTP_EMAIL") or "").strip()
    pwd = (os.getenv("SMTP_PASS") or os.getenv("SMTP_APP_PASSWORD") or "").strip().replace(" ", "")
    host = (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    return user, pwd, host, port


def _send_otp_email_sync(to_email: str, name: str, code: str, purpose: str):
    import json as _json
    import urllib.request as _urlreq

    is_reset = purpose == "reset"
    subject = (
        f"Lumina Edu LK - Reset Code {code}"
        if is_reset
        else f"Lumina Edu LK - Verification Code {code}"
    )
    safe_name = (name or "Student").strip()
    intro = (
        "Here is your 6-digit code to reset your Lumina Edu LK password:"
        if is_reset
        else "Here is your 6-digit code to verify your Lumina Edu LK account:"
    )
    plain_text = (
        f"Hi {safe_name},\n\n{intro}\n\n{code}\n\n"
        "This code is valid for 10 minutes.\n\nThanks,\nLumina Edu LK"
    )
    # Clean, lightweight Gmail-native layout (avoids heavy dark HTML boxes that trigger spam filters)
    html_body = (
        f'<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#222222;line-height:1.6;">'
        f'<p>Hi {safe_name},</p>'
        f'<p>{intro}</p>'
        f'<p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#111111;margin:16px 0;">{code}</p>'
        f'<p style="font-size:13px;color:#555555;">This code is valid for 10 minutes.</p>'
        f'<p style="margin-top:18px;">Thanks,<br>Lumina Edu LK</p>'
        f'</div>'
    )

    # Priority 1: Google Apps Script HTTPS Mail Relay (100% Free, Port 443, Main Inbox, never blocked on Render Free)
    webhook_url = (os.getenv("OTP_MAIL_WEBHOOK_URL") or "").strip()
    if webhook_url:
        payload = _json.dumps({
            "action": "send_otp",
            "to": to_email,
            "subject": subject,
            "text": plain_text,
            "html": html_body,
            "senderName": "Lumina Edu LK",
        }).encode("utf-8")
        req = _urlreq.Request(
            webhook_url,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with _urlreq.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            if resp.status >= 400:
                raise RuntimeError(f"Mail webhook returned HTTP {resp.status}: {body[:160]}")
            return

    # Priority 2: Brevo HTTP API (Free 300/day, Port 443, works on Render Free)
    brevo_key = (os.getenv("BREVO_API_KEY") or "").strip()
    smtp_user, smtp_pass, smtp_host, smtp_port = _get_smtp_config()
    if brevo_key and smtp_user:
        payload = _json.dumps({
            "sender": {"name": "Lumina Edu LK", "email": smtp_user},
            "to": [{"email": to_email, "name": safe_name}],
            "subject": subject,
            "htmlContent": html_body,
            "textContent": plain_text,
        }).encode("utf-8")
        req = _urlreq.Request(
            "https://api.brevo.com/v3/smtp/email",
            data=payload,
            headers={"Content-Type": "application/json", "api-key": brevo_key},
            method="POST",
        )
        with _urlreq.urlopen(req, timeout=15) as resp:
            if resp.status >= 400:
                raise RuntimeError(f"Brevo API returned HTTP {resp.status}")
            return

    # Priority 3: Resend HTTP API (Port 443)
    resend_key = (os.getenv("RESEND_API_KEY") or "").strip()
    if resend_key:
        sender_addr = (os.getenv("RESEND_FROM") or smtp_user or "Lumina Edu LK <onboarding@resend.dev>").strip()
        payload = _json.dumps({
            "from": sender_addr,
            "to": [to_email],
            "subject": subject,
            "html": html_body,
            "text": plain_text,
        }).encode("utf-8")
        req = _urlreq.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {resend_key}"},
            method="POST",
        )
        with _urlreq.urlopen(req, timeout=15) as resp:
            if resp.status >= 400:
                raise RuntimeError(f"Resend API returned HTTP {resp.status}")
            return

    # Priority 4: Direct SMTP (only works on Render Paid plans — Render Free blocks ports 25/465/587)
    if not smtp_user or not smtp_pass:
        raise RuntimeError(
            "Email relay not configured. Set OTP_MAIL_WEBHOOK_URL (Google Apps Script) or BREVO_API_KEY in Render Environment Variables."
        )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"Lumina Edu LK <{smtp_user}>"
    msg["To"] = to_email
    msg.set_content(plain_text)
    msg.add_alternative(html_body, subtype="html")

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=7) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=7) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
    except Exception as exc:
        raise RuntimeError(
            f"Render Free blocks SMTP ports 465/587 ({exc}). Add OTP_MAIL_WEBHOOK_URL (Google Apps Script) in Render Environment Variables."
        )


def _save_otp_record(email: str, record: dict):
    key = _safe_email_key(email)
    _MEM_OTP_STORE[key] = record
    if init_firebase_admin():
        try:
            from firebase_admin import db as fb_db
            fb_db.reference(f"authOtps/{key}").set(record)
        except Exception:
            pass


def _load_otp_record(email: str) -> Optional[dict]:
    key = _safe_email_key(email)
    if init_firebase_admin():
        try:
            from firebase_admin import db as fb_db
            val = fb_db.reference(f"authOtps/{key}").get()
            if isinstance(val, dict):
                return val
        except Exception:
            pass
    return _MEM_OTP_STORE.get(key)


def _delete_otp_record(email: str):
    key = _safe_email_key(email)
    _MEM_OTP_STORE.pop(key, None)
    if init_firebase_admin():
        try:
            from firebase_admin import db as fb_db
            fb_db.reference(f"authOtps/{key}").delete()
        except Exception:
            pass


class SendOtpRequest(BaseModel):
    email: str
    name: Optional[str] = "Student"
    purpose: str = "signup"  # "signup" or "reset"
    uid: Optional[str] = None


class VerifyOtpRequest(BaseModel):
    email: str
    code: str
    uid: Optional[str] = None


class ResetPasswordRequest(BaseModel):
    email: str
    code: str
    new_password: str


class RegisterQuickLoginRequest(BaseModel):
    id_token: str
    device_id: str
    mode: str = "biometric"  # "biometric" or "pin"
    pin_hash: Optional[str] = None


class QuickLoginTokenRequest(BaseModel):
    uid: str
    device_id: str
    quick_secret: str
    pin_hash: Optional[str] = None


@app.post("/api/auth/send-otp")
async def api_auth_send_otp(req: SendOtpRequest):
    email = (req.email or "").strip().lower()
    purpose = (req.purpose or "signup").strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    resolved_uid = (req.uid or "").strip() or None
    resolved_name = (req.name or "Student").strip()

    if purpose == "reset":
        if not init_firebase_admin():
            raise HTTPException(status_code=503, detail="Firebase Admin is not configured on backend.")
        from firebase_admin import auth as fb_auth
        try:
            u = fb_auth.get_user_by_email(email)
            resolved_uid = u.uid
            if u.display_name:
                resolved_name = u.display_name
        except Exception:
            raise HTTPException(status_code=404, detail="No account found with this email address.")

    code = f"{secrets.randbelow(900000) + 100000}"
    salt = secrets.token_hex(8)
    code_hash = hashlib.sha256(f"{salt}:{code}".encode("utf-8")).hexdigest()
    record = {
        "email": email,
        "uid": resolved_uid or "",
        "purpose": purpose,
        "salt": salt,
        "codeHash": code_hash,
        "expiresAt": int(time.time()) + 600,
        "attempts": 0,
        "createdAt": int(time.time()),
    }
    _save_otp_record(email, record)

    try:
        await asyncio.to_thread(_send_otp_email_sync, email, resolved_name, code, purpose)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to send OTP email: {exc}")

    return {"ok": True, "message": f"6-digit code sent to {email}"}


@app.post("/api/auth/verify-otp")
async def api_auth_verify_otp(req: VerifyOtpRequest):
    email = (req.email or "").strip().lower()
    code = re.sub(r"\D", "", (req.code or "").strip())
    if not email or len(code) != 6:
        raise HTTPException(status_code=400, detail="Please enter the 6-digit verification code.")

    rec = _load_otp_record(email)
    if not rec:
        raise HTTPException(status_code=400, detail="Verification code expired or not found. Please resend.")
    if int(time.time()) > int(rec.get("expiresAt", 0)):
        _delete_otp_record(email)
        raise HTTPException(status_code=400, detail="Verification code has expired. Please request a new code.")
    attempts = int(rec.get("attempts", 0))
    if attempts >= 5:
        _delete_otp_record(email)
        raise HTTPException(status_code=429, detail="Too many wrong attempts. Please request a new code.")

    expected = rec.get("codeHash", "")
    actual = hashlib.sha256(f"{rec.get('salt', '')}:{code}".encode("utf-8")).hexdigest()
    if not hmac.compare_digest(expected, actual):
        rec["attempts"] = attempts + 1
        _save_otp_record(email, rec)
        raise HTTPException(status_code=400, detail="Incorrect 6-digit code. Please check your email and try again.")

    _delete_otp_record(email)

    target_uid = (req.uid or rec.get("uid") or "").strip()
    if init_firebase_admin():
        from firebase_admin import auth as fb_auth
        try:
            if not target_uid:
                u = fb_auth.get_user_by_email(email)
                target_uid = u.uid
            if target_uid:
                fb_auth.update_user(target_uid, email_verified=True)
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Could not mark email verified: {exc}")

    return {"ok": True, "uid": target_uid, "email": email}


@app.post("/api/auth/reset-password")
async def api_auth_reset_password(req: ResetPasswordRequest):
    email = (req.email or "").strip().lower()
    code = re.sub(r"\D", "", (req.code or "").strip())
    new_password = req.new_password or ""
    if not email or len(code) != 6:
        raise HTTPException(status_code=400, detail="Please enter your email and the 6-digit reset code.")
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")

    rec = _load_otp_record(email)
    if not rec or rec.get("purpose") != "reset":
        raise HTTPException(status_code=400, detail="Reset code expired or not found. Please request a new code.")
    if int(time.time()) > int(rec.get("expiresAt", 0)):
        _delete_otp_record(email)
        raise HTTPException(status_code=400, detail="Reset code has expired. Please request a new code.")
    attempts = int(rec.get("attempts", 0))
    if attempts >= 5:
        _delete_otp_record(email)
        raise HTTPException(status_code=429, detail="Too many wrong attempts. Please request a new code.")

    expected = rec.get("codeHash", "")
    actual = hashlib.sha256(f"{rec.get('salt', '')}:{code}".encode("utf-8")).hexdigest()
    if not hmac.compare_digest(expected, actual):
        rec["attempts"] = attempts + 1
        _save_otp_record(email, rec)
        raise HTTPException(status_code=400, detail="Incorrect 6-digit reset code.")

    if not init_firebase_admin():
        raise HTTPException(status_code=503, detail="Firebase Admin is not configured on backend.")
    from firebase_admin import auth as fb_auth
    try:
        u = fb_auth.get_user_by_email(email)
        fb_auth.update_user(u.uid, password=new_password, email_verified=True)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not update password: {exc}")

    _delete_otp_record(email)
    return {"ok": True, "message": "Password updated successfully! You can now log in."}


@app.post("/api/auth/register-quick-login")
async def api_auth_register_quick_login(req: RegisterQuickLoginRequest):
    if not init_firebase_admin():
        raise HTTPException(status_code=503, detail="Firebase Admin is not configured on backend.")
    from firebase_admin import auth as fb_auth, db as fb_db
    try:
        decoded = fb_auth.verify_id_token(req.id_token)
        uid = decoded["uid"]
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")

    device_id = re.sub(r"[^a-zA-Z0-9_-]", "", (req.device_id or "").strip())[:64]
    if not device_id:
        device_id = secrets.token_hex(12)

    quick_secret = secrets.token_urlsafe(32)
    secret_hash = hashlib.sha256(quick_secret.encode("utf-8")).hexdigest()
    mode = "pin" if req.mode == "pin" else "biometric"

    rec = {
        "uid": uid,
        "deviceId": device_id,
        "mode": mode,
        "secretHash": secret_hash,
        "pinHash": (req.pin_hash or "").strip() if mode == "pin" else "",
        "updatedAt": int(time.time()),
    }
    _MEM_QUICK_TOKENS[f"{uid}:{device_id}"] = rec
    try:
        fb_db.reference(f"quickAuthTokens/{uid}/{device_id}").set(rec)
    except Exception:
        pass

    return {"ok": True, "uid": uid, "device_id": device_id, "quick_secret": quick_secret, "mode": mode}


@app.post("/api/auth/quick-login-token")
async def api_auth_quick_login_token(req: QuickLoginTokenRequest):
    if not init_firebase_admin():
        raise HTTPException(status_code=503, detail="Firebase Admin is not configured on backend.")
    from firebase_admin import auth as fb_auth, db as fb_db

    uid = (req.uid or "").strip()
    device_id = re.sub(r"[^a-zA-Z0-9_-]", "", (req.device_id or "").strip())[:64]
    quick_secret = (req.quick_secret or "").strip()
    if not uid or not device_id or not quick_secret:
        raise HTTPException(status_code=400, detail="Missing quick login credentials.")

    rec = None
    try:
        val = fb_db.reference(f"quickAuthTokens/{uid}/{device_id}").get()
        if isinstance(val, dict):
            rec = val
    except Exception:
        pass
    if not rec:
        rec = _MEM_QUICK_TOKENS.get(f"{uid}:{device_id}")
    if not rec:
        raise HTTPException(status_code=401, detail="Quick login not registered for this device. Please log in with email & password once.")

    actual_hash = hashlib.sha256(quick_secret.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(rec.get("secretHash", ""), actual_hash):
        raise HTTPException(status_code=401, detail="Quick login credential mismatch.")

    if rec.get("mode") == "pin":
        stored_pin_hash = rec.get("pinHash", "")
        if not req.pin_hash or not hmac.compare_digest(stored_pin_hash, req.pin_hash.strip()):
            raise HTTPException(status_code=401, detail="Incorrect PIN.")

    try:
        custom_token = fb_auth.create_custom_token(uid)
        token_str = custom_token.decode("utf-8") if isinstance(custom_token, bytes) else str(custom_token)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not mint login token: {exc}")

    return {"ok": True, "custom_token": token_str}
