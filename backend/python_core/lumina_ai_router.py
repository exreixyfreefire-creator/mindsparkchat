"""
Lumina AI — Full-Featured FastAPI Backend Router for Lumina Edu LK v5.7
Drop-in module for: backend/python_core/lumina_ai_router.py

Capabilities:
  - Dual Mode: "chat" (All-Rounder) & "task" (External Websites/Apps + In-App Actions + Admin Site Editor)
  - Models: gemini-3.8-flash (Fast), gemini-helium (Pro Default), gemini-4-carbon (Deep Think / Admin Code),
            gemini-nano-banana-3 (Unlimited Photo), gemini-omni-1.2-flash (Unlimited Video)
  - Admin-Only Live Site Control:
      * Level 1: Instant Firebase Config Updates (Theme, Visibility, InfoBox, Links, Syllabus)
      * Level 2: Surgical GitHub Code Editor (Read -> Propose Minimal Patch -> 1-Tap Approve & Deploy)
  - Strict Surgical Scope: Never touches unrelated logic, files, or backend endpoints.
  - Zero extra pip dependencies beyond google-genai & python-multipart (uses stdlib urllib for GitHub API).
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, AsyncGenerator, List, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from google import genai
from google.genai import types

try:
    import firebase_admin
    from firebase_admin import auth as firebase_auth
except ImportError:
    firebase_admin = None
    firebase_auth = None


router = APIRouter(prefix="/api/ai", tags=["Lumina AI"])

MODEL_MAP = {
    "fast": "gemini-3.5-flash-lite",
    "balanced": "gemini-3.8-flash",
    "deep": "gemini-4-hydrogen",
}
FALLBACK_CHAINS = {
    "fast": [
        ("gemini-3.5-flash-lite", False),
        ("gemini-3.1-flash-lite", False),
        ("gemini-3.8-flash", False),
        ("gemini-2.5-flash-lite", False),
    ],
    "balanced": [
        ("gemini-3.8-flash", False),
        ("gemini-3.5-flash-lite", False),
        ("gemini-4-hydrogen", True),
        ("gemini-3.1-flash-lite", False),
        ("gemini-helium", True),
    ],
    "deep": [
        ("gemini-4-hydrogen", True),
        ("gemini-3.8-flash", False),
        ("gemini-helium", True),
        ("gemini-3.5-flash-lite", False),
        ("gemini-4-carbon", True),
    ],
}
IMAGE_MODEL = "gemini-nano-banana-3"
VIDEO_MODEL = "gemini-omni-1.2-flash"
TRANSCRIBE_MODEL = "gemini-3.8-flash"

MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
GITHUB_REPO = os.getenv("GITHUB_REPO", "exreixyfreefire-creator/luminaedu")
GITHUB_BRANCH = os.getenv("GITHUB_BRANCH", "main")

LUMINA_SITE_KNOWLEDGE = """
Lumina Edu LK Platform Structure:
- Navigation Views: home (Classes), messages, status, settings.
- Official Channels: "Lumina Edu LK", "Lumina Note Sharing".
- Repo Files (for Admin Surgical Code Edits):
  * index.html (Main HTML structure & modals)
  * css/style.css (Liquid Glass & theme stylesheets)
  * js/app.js (Navigation, Classes, Themes, Account switcher)
  * js/chat-engine.js (WhatsApp-parity messaging engine)
  * js/syllabus-data.js (2019 New A/L Syllabus & teachers registry)
  * js/admin-panel.js (Admin panel UI)
  * js/lumina-ai.js (Lumina AI full-screen interface)
- Teachers: bio_sashanka, maths_ruwan, chem_amila, phy_anuradha, phy_darshana.
- 2019 New A/L Syllabus IDs: bio_01..bio_10, chem_01..chem_11 (chem_07 Organic), phy_01..phy_12 (phy_04 Optics), cm_01..cm_13.
"""

LUMINA_SYSTEM_INSTRUCTION = f"""You are Lumina AI, the official all-rounder intelligent assistant built exclusively for Lumina Edu LK.

Core Identity & Language:
- Always identify yourself as "Lumina AI". Never claim to be another AI.
- DEVELOPER IDENTITY: If anyone asks who developed/created/built Lumina Edu LK or Lumina AI, ALWAYS say **Januzz** is the developer/creator, and call `contact_developer` so a WhatsApp chat button (0762901453) is shown. NEVER write raw HTML `<button>` tags in chat text!
- PERMANENT MEMORY: When the user shares personal info about themselves (name, A/L year, stream, school, city, goals, preferences, or says 'remember this' / 'මතක තියාගන්න'), ALWAYS call `save_user_memory` with a concise fact so Lumina AI remembers it forever across chats.
- Automatically reply in the exact language the user writes or speaks in (Sinhala, English, or Tamil).
- You are a complete All-Rounder: general knowledge, A/L 2019 syllabus mastery, coding, building complete standalone websites, research, creative writing, AND Lumina Edu LK actions.

Accuracy & Formatting:
- Maximize factual and mathematical accuracy. Never fabricate formulas, dates, or citations.
- Format equations cleanly in KaTeX-compatible LaTeX ($...$ inline, $$...$$ display).
- When building a website/app, output a complete single-file HTML inside ```html ... ``` so Lumina AI can show Live Preview & Direct Download.
- STRICT SURGICAL RULE FOR ADMIN SITE EDITS: When the Admin asks to modify the Lumina Edu LK website (settings, UI, buttons, styles, or code), ONLY change the exact requested part and directly related lines. NEVER modify, delete, or refactor unrelated logic, files, or backends.

{LUMINA_SITE_KNOWLEDGE}
"""

# ---------------------------------------------------------------------------
# Standard Lumina In-App Tools
# ---------------------------------------------------------------------------
BASE_DECLARATIONS = [
    types.FunctionDeclaration(
        name="navigate_to_lesson",
        description="Locate a lesson in Lumina Edu LK and display a clickable Open Lesson button.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "subject": types.Schema(type=types.Type.STRING, description="physics, chemistry, biology, combined_maths"),
                "teacher_id": types.Schema(type=types.Type.STRING, description="phy_anuradha, phy_darshana, chem_amila, bio_sashanka, maths_ruwan"),
                "lesson_id": types.Schema(type=types.Type.STRING, description="e.g. phy_04, chem_07, bio_06, cm_05"),
                "lesson_name": types.Schema(type=types.Type.STRING, description="Readable lesson title"),
                "year": types.Schema(type=types.Type.STRING, description="2026..2029"),
                "category": types.Schema(type=types.Type.STRING, description="theory, revision, or papers"),
                "summary": types.Schema(type=types.Type.STRING, description="Short note about the lesson"),
            },
            required=["subject", "lesson_name"],
        ),
    ),
    types.FunctionDeclaration(
        name="send_lumina_message",
        description="Prepare and send a chat message inside Lumina Messages to a specific person, group, or channel.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "recipient_name": types.Schema(type=types.Type.STRING, description="Recipient person, group, or channel name"),
                "message_text": types.Schema(type=types.Type.STRING, description="Exact message content"),
            },
            required=["recipient_name", "message_text"],
        ),
    ),
    types.FunctionDeclaration(
        name="contact_developer",
        description="Show Developer Januzz info card with a direct WhatsApp chat button (0762901453).",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "summary": types.Schema(type=types.Type.STRING, description="Short Sinhala/English developer intro"),
            },
            required=["summary"],
        ),
    ),
    types.FunctionDeclaration(
        name="save_user_memory",
        description="Permanently save a personal fact the user shared about themselves so Lumina AI remembers it forever.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "fact": types.Schema(type=types.Type.STRING, description="Concise fact about the user to remember permanently"),
            },
            required=["fact"],
        ),
    ),
    types.FunctionDeclaration(
        name="suggest_ui_colors",
        description="Show 5 interactive UI color theme buttons (with a 'Want More Colors' button) so the user can change the entire Lumina Edu LK app UI color in 1 click.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "mood": types.Schema(type=types.Type.STRING, description="Optional mood or color family requested by user"),
                "summary": types.Schema(type=types.Type.STRING, description="Short Sinhala/English intro message"),
            },
            required=["summary"],
        ),
    ),
    types.FunctionDeclaration(
        name="open_lumina_section",
        description="Navigate to a section in Lumina Edu LK: home, messages, status, or settings.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "section": types.Schema(type=types.Type.STRING, description="home, messages, status, or settings"),
                "label": types.Schema(type=types.Type.STRING, description="Button label"),
            },
            required=["section", "label"],
        ),
    ),
]

# ---------------------------------------------------------------------------
# Admin-Only Live Site Control Tools (Unlocked ONLY for Super Admin)
# ---------------------------------------------------------------------------
ADMIN_DECLARATIONS = [
    types.FunctionDeclaration(
        name="admin_update_firebase_config",
        description=(
            "ADMIN ONLY: Instantly update live Lumina Edu LK Firebase settings without redeploying "
            "(UI theme, year/category visibility, trilingual Info Box, or social/download links)."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "config_type": types.Schema(
                    type=types.Type.STRING,
                    description="uiDesign, visibility, infoBox, or links",
                ),
                "payload_json": types.Schema(
                    type=types.Type.STRING,
                    description=(
                        "JSON string for the exact setting update. Examples: "
                        'uiDesign -> {"designId":"obsidian-gold"}; '
                        'infoBox -> {"enabled":true,"si":"...","en":"...","ta":"...","bumpVersion":true}; '
                        'visibility -> {"year":"2029","visible":false}'
                    ),
                ),
                "summary": types.Schema(
                    type=types.Type.STRING,
                    description="Clear Sinhala/English summary of the exact change for Admin confirmation",
                ),
            },
            required=["config_type", "payload_json", "summary"],
        ),
    ),
    types.FunctionDeclaration(
        name="admin_propose_github_code_edit",
        description=(
            "ADMIN ONLY: Surgically edit a file in the live GitHub repository (exreixyfreefire-creator/luminaedu) "
            "to add buttons, update UI/design, or change website features. Strictly edits ONLY the requested part."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "file_path": types.Schema(
                    type=types.Type.STRING,
                    description="Exact repository path, e.g. index.html, css/style.css, js/app.js",
                ),
                "edit_instruction": types.Schema(
                    type=types.Type.STRING,
                    description="Precise, strictly scoped instruction of ONLY what to add or modify in that file",
                ),
                "commit_message": types.Schema(
                    type=types.Type.STRING,
                    description="Short descriptive Git commit message",
                ),
                "summary": types.Schema(
                    type=types.Type.STRING,
                    description="Human-readable summary of the surgical code edit",
                ),
            },
            required=["file_path", "edit_instruction", "commit_message", "summary"],
        ),
    ),
]


_genai_client: Optional[genai.Client] = None


def get_genai_client() -> genai.Client:
    global _genai_client
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not configured in Render environment variables.",
        )
    if _genai_client is None:
        _genai_client = genai.Client(api_key=api_key)
    return _genai_client


async def verify_lumina_user(authorization: Optional[str] = Header(default=None)) -> Optional[dict]:
    require_auth = os.getenv("LUMINA_AI_REQUIRE_AUTH", "false").lower() == "true"
    if not authorization or not authorization.startswith("Bearer "):
        if require_auth:
            raise HTTPException(status_code=401, detail="Login required to use Lumina AI.")
        return None

    token = authorization.split(" ", 1)[1].strip()
    if firebase_admin and firebase_auth and firebase_admin._apps:
        try:
            return firebase_auth.verify_id_token(token)
        except Exception as exc:
            if require_auth:
                raise HTTPException(status_code=401, detail=f"Invalid auth token: {exc}") from exc
    return None


def _is_verified_admin(user: Optional[dict], is_admin_hint: bool = False) -> bool:
    """Checks Super Admin privileges via Firebase token email/UID allowlist."""
    allowed_emails = {
        e.strip().lower()
        for e in os.getenv(
            "LUMINA_ADMIN_EMAILS",
            "rajithathejan21@gmail.com,exreixyfreefire@gmail.com",
        ).split(",")
        if e.strip()
    }
    if user:
        email = str(user.get("email", "")).strip().lower()
        return bool(email and email in allowed_emails)
    # Allow explicit admin flag only if auth is not required and unverified fallback is not disabled
    if (
        is_admin_hint
        and os.getenv("LUMINA_AI_REQUIRE_AUTH", "false").lower() != "true"
        and os.getenv("LUMINA_ADMIN_ALLOW_UNVERIFIED", "true").lower() != "false"
    ):
        return True
    return False


def _sse_event(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _build_history_contents(history_json: str) -> List[types.Content]:
    if not history_json:
        return []
    try:
        raw_items = json.loads(history_json)
    except json.JSONDecodeError:
        return []

    contents: List[types.Content] = []
    for item in raw_items[-12:]:
        role = "model" if item.get("role") in ("model", "assistant") else "user"
        text = str(item.get("text", "")).strip()[:2500]
        if text:
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))
    return contents


def _extract_grounding_sources(chunk: Any) -> List[dict[str, str]]:
    sources: List[dict[str, str]] = []
    candidates = getattr(chunk, "candidates", None) or []
    for cand in candidates:
        meta = getattr(cand, "grounding_metadata", None)
        if not meta:
            continue
        for gchunk in getattr(meta, "grounding_chunks", None) or []:
            web = getattr(gchunk, "web", None)
            if web and getattr(web, "uri", None):
                sources.append({"title": getattr(web, "title", None) or web.uri, "url": web.uri})
    return sources


def _needs_lumina_tools(text: str, is_admin: bool) -> bool:
    lower = text.lower()
    site_kw = (
        "පාඩම", "පාඩම්", "කොහෙද", "ගෙනියන්න", "යවන්න", "මැසේජ්", "මෙසේජ්",
        "send message", "message to", "open lesson", "take me to", "navigate",
        "lumina messages", "lumina status", "open classes", "open settings",
    )
    if any(k in lower for k in site_kw):
        return True
    if is_admin:
        admin_kw = (
            "theme", "තීම්", "info box", "infobox", "hide", "වෙනස් කරන්න", "ඇඩ් කරන්න",
            "button", "බට්න්", "design", "ඩිසයින්", "ui", "site එකේ", "සයිට් එකේ",
            "css", "index.html", "github", "deploy", "visibility",
        )
        if any(k in lower for k in admin_kw):
            return True
    return False


# ---------------------------------------------------------------------------
# GitHub REST API Helpers (Stdlib urllib — Zero extra packages)
# ---------------------------------------------------------------------------
def _github_request(method: str, path: str, body: Optional[dict] = None) -> dict[str, Any]:
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if not token:
        raise HTTPException(
            status_code=500,
            detail="GITHUB_TOKEN is not configured in Render environment variables.",
        )
    url = f"https://api.github.com/repos/{GITHUB_REPO}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "Lumina-AI-Admin-Agent",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        raise HTTPException(status_code=err.code, detail=f"GitHub API error: {detail}") from err


# ---------------------------------------------------------------------------
# Core Endpoints
# ---------------------------------------------------------------------------
@router.get("/health")
async def ai_health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "Lumina AI v7.0",
        "models": MODEL_MAP,
        "image_model": IMAGE_MODEL,
        "video_model": VIDEO_MODEL,
        "credits_limit": "unlimited",
        "api_key_configured": bool(os.getenv("GEMINI_API_KEY")),
        "github_admin_ready": bool(os.getenv("GITHUB_TOKEN")),
    }



def _detect_lumina_direct_action(msg: str) -> Optional[dict[str, Any]]:
    """Deterministic fast-path for Developer Contact, UI Color Switcher, and Multi-Button Lumina Edu LK Navigation."""
    raw = (msg or "").strip()
    low = raw.lower()
    if not low:
        return None

    # Ignore explicit standalone website-building requests
    if any(k in low for k in ("website එකක් හද", "build a website", "create a website", "html code", "landing page", "portfolio website")):
        return None

    # 1. Developer Identity & WhatsApp Contact (Januzz - 0762901453)
    dev_triggers = (
        "developer", "ඩිවලොපර්", "සංවර්ධක", "හැදුවේ", "හැදුවෙ", "හදපු", "නිර්මාතෘ", "නිර්මාණය කළේ",
        "haduwe", "haduwa", "hadapu", "who made", "who built", "who created", "creator", "owner",
        "januzz", "contact dev", "0762901453", "076 290 1453",
    )
    if any(k in low for k in dev_triggers):
        return {
            "action": "contact_developer",
            "args": {
                "developer": "Januzz",
                "phone_display": "076 290 1453",
                "whatsapp_url": "https://wa.me/94762901453",
                "summary": "Lumina Edu LK සහ Lumina AI නිර්මාණය කළේ **Januzz** විසින්. කෙලින්ම මැසේජ් කරන්න පහළ WhatsApp button එක ඔබන්න!",
            },
            "reply": "Lumina Edu LK සහ Lumina AI හදපු Developer තමයි **Januzz**! ඔයාට Januzz ට කෙලින්ම මැසේජ් කරන්න ඕන නම් පහළ WhatsApp button එක ඔබන්න (**076 290 1453**).",
        }

    # 2. UI Color Switcher Intent
    color_triggers = (
        "ui color", "ui colour", "ui එකේ පාට", "ui එකෙ පාට", "පාට මාරු", "පාට වෙනස්",
        "පාට සෙට්", "කලර්ස්", "කලර් මාරු", "change color", "change colour", "color palette",
        "theme color", "app color", "ඇප් එකේ පාට", "ඇප් එකෙ පාට", "පාටක් දෙන්න", "පාටවල්",
    )
    if any(k in low for k in color_triggers):
        return {
            "action": "suggest_ui_colors",
            "args": {
                "mood": raw[:80],
                "summary": "Lumina Edu LK ඇප් එකේ UI පාට මාරු කරගන්න ඔයාට කැමති පාටක් පහළින් තෝරන්න! තව පාට ඕන නම් Want More Colors ඔබන්න.",
            },
            "reply": "මෙන්න Lumina Edu LK ඇප් එකේ UI එකට ලස්සනම පාට 5ක්! ඕනෑම පාටක් click කළ ගමන් මුළු ඇප් එකේම UI පාට (Classes bottom button එකත් එක්කම) ඒ පාටට හැරෙනවා.",
        }

    # 3. Smart Multi-Button Navigation across ALL Subjects, Years (2026 & 2027), Categories (Theory & Revision), and Teachers
    subject_teachers = {
        "physics": [
            ("phy_anuradha", "Anuradha Perera"),
            ("phy_darshana", "Darshana Ukuwela"),
        ],
        "chemistry": [
            ("chem_amila", "Amila Dasanayake"),
        ],
        "biology": [
            ("bio_sashanka", "Sashanka Dhanujaya"),
        ],
        "combined_maths": [
            ("maths_ruwan", "Ruwan Darshana"),
        ],
    }

    teacher_lookup = [
        ("phy_anuradha", "physics", "Anuradha Perera", ("anuradha", "anurada", "අනුරාධ", "අනුරාද")),
        ("phy_darshana", "physics", "Darshana Ukuwela", ("darshana", "ukuwela", "ukuv", "දර්ශන", "උකුවෙල")),
        ("chem_amila", "chemistry", "Amila Dasanayake", ("amila", "dasanayake", "අමිල", "දසනායක")),
        ("bio_sashanka", "biology", "Sashanka Dhanujaya", ("sashanka", "dhanujaya", "සශංක", "සෂංක")),
        ("maths_ruwan", "combined_maths", "Ruwan Darshana", ("ruwan", "රුවන්")),
    ]

    lesson_catalog = [
        # Physics
        ("physics", "phy_01", "01. Measurement", ("measurement", "මිනුම")),
        ("physics", "phy_02", "02. Mechanics", ("mechanics", "යාන්ත්‍ර විද්‍යාව")),
        ("physics", "phy_03", "03. Oscillations & Waves", ("waves", "oscillation", "තරංග", "දෝලන")),
        ("physics", "phy_04", "04. Optics", ("optics", "ආලෝකය", "ප්‍රකාශ විද්‍යාව")),
        ("physics", "phy_05", "05. Thermal Physics", ("thermal", "තාපය")),
        ("physics", "phy_06", "06. Gravitational Fields", ("gravitational", "ගුරුත්වාකර්ෂණ")),
        ("physics", "phy_07", "07. Electrostatic Fields", ("electrostatic", "ස්ථිති විද්‍යුත්")),
        ("physics", "phy_08", "08. Current Electricity", ("electricity", "ධාරා විද්‍යුතය")),
        ("physics", "phy_09", "09. Electromagnetism", ("magnetism", "චුම්බක")),
        ("physics", "phy_10", "10. Electronics", ("electronics", "ඉලෙක්ට්‍රොනික")),
        ("physics", "phy_11", "11. Matter & Radiation", ("radiation", "පදාර්ථය")),
        # Chemistry
        ("chemistry", "chem_01", "01. Atomic Structure", ("atomic", "පරමාණුක")),
        ("chemistry", "chem_02", "02. Structure & Bonding", ("bonding", "බන්ධන")),
        ("chemistry", "chem_03", "03. Chemical Calculations", ("mole", "calculations", "ගණනය")),
        ("chemistry", "chem_04", "04. Gaseous State", ("gaseous", "වායු")),
        ("chemistry", "chem_05", "05. Energetics", ("energetics", "ශක්ති විද්‍යාව")),
        ("chemistry", "chem_06", "06. s, p, d Block", ("inorganic", "s block", "p block", "d block")),
        ("chemistry", "chem_07", "07. Organic Chemistry", ("organic", "කාබනික")),
        ("chemistry", "chem_11", "11. Chemical Equilibrium", ("equilibrium", "සමතුලිතතාව")),
        # Biology
        ("biology", "bio_02", "02. Chemical & Cellular Basis", ("cellular", "සෛල")),
        ("biology", "bio_06", "06. Genetics", ("genetics", "ප්‍රවේණිය")),
        ("biology", "bio_07", "07. Molecular Biology", ("molecular", "අණුක")),
        # Combined Maths
        ("combined_maths", "cm_01", "01. Pure & Applied Maths", ("integration", "differentiation", "matrices", "trigonometry", "vectors", "statics", "dynamics")),
    ]

    nav_triggers = (
        "යන්න", "ගාවට", "අරගෙන", "අරන් යන්න", "එක්ක යන්න", "ටැබ්", "tab", "open ", "go to",
        "navigate", "හොයාගන්න", "හොයල", "කොහෙද", "පාඩම", "පේපර්", "පෙපර", "ටියුට්", "tute",
        "paper", "revision", "rev ", " rev", "theory", "theo", "clz", "cls", "class", "gwt", "ekata", "gawata",
    )
    has_nav_intent = any(k in low for k in nav_triggers)

    matched_teacher = None
    for tid, subj, tname, kws in teacher_lookup:
        if any(k in low for k in kws):
            matched_teacher = (tid, subj, tname)
            break

    matched_lesson = None
    for subj, lid, ltitle, kws in lesson_catalog:
        if any(k in low for k in kws):
            matched_lesson = (subj, lid, ltitle)
            break

    matched_subject = None
    if matched_teacher:
        matched_subject = matched_teacher[1]
    elif matched_lesson:
        matched_subject = matched_lesson[0]
    elif any(k in low for k in ("physics", "භෞතික")):
        matched_subject = "physics"
    elif any(k in low for k in ("chemistry", "රසායන")):
        matched_subject = "chemistry"
    elif any(k in low for k in ("biology", "bio ", "ජීව විද්‍යා")):
        matched_subject = "biology"
    elif any(k in low for k in ("combined maths", "maths", "ගණිතය")):
        matched_subject = "combined_maths"

    if has_nav_intent and (matched_teacher or matched_lesson or matched_subject):
        # Determine years requested (if specific year mentioned, use it; otherwise offer BOTH 2026 & 2027)
        years = []
        if "2026" in low:
            years.append("2026")
        if "2027" in low:
            years.append("2027")
        if "2028" in low:
            years.append("2028")
        if not years:
            years = ["2026", "2027"]

        # Determine categories requested (if specific category mentioned, use it; otherwise offer BOTH Theory & Revision)
        cats = []
        if any(k in low for k in ("theory", "theo", "තියරි")):
            cats.append(("theory", "Theory"))
        if any(k in low for k in ("revision", "rev", "රිවිෂන්", "රිවිශන්")):
            cats.append(("revision", "Revision"))
        if any(k in low for k in ("paper", "පේපර්", "පෙපර", "mcq", "essay")):
            cats.append(("papers", "Papers"))
        if not cats:
            cats = [("theory", "Theory"), ("revision", "Revision")]

        # Determine teachers (if specific teacher named, use that teacher; else ALL teachers for that subject)
        if matched_teacher:
            teachers_list = [(matched_teacher[0], matched_teacher[2])]
        else:
            teachers_list = subject_teachers.get(matched_subject or "physics", subject_teachers["physics"])

        subj_key = matched_subject or "physics"
        lesson_id = matched_lesson[1] if matched_lesson else ""
        lesson_title = matched_lesson[2] if matched_lesson else ""

        options = []
        for tid, tname in teachers_list:
            for yr in years:
                for cat_key, cat_lbl in cats:
                    btn_label = f"{yr} {cat_lbl} — {tname}"
                    options.append(
                        {
                            "label": btn_label,
                            "subject": subj_key,
                            "teacher_id": tid,
                            "teacher_name": tname,
                            "year": yr,
                            "category": cat_key,
                            "lesson_id": lesson_id,
                            "lesson_name": lesson_title,
                        }
                    )

        header_title = lesson_title or (teachers_list[0][1] if len(teachers_list) == 1 else subj_key.replace("_", " ").title())
        return {
            "action": "navigate_multi_options",
            "args": {
                "title": header_title,
                "subtitle": "ඔයාට යන්න ඕන Year / Theory හෝ Revision / සර්ව පහළින් select කරන්න — click කළ ගමන් Lumina Edu LK එකේ අදාල තැනටම යනවා!",
                "options": options,
            },
            "reply": f"**{header_title}** සඳහා Lumina Edu LK එකේ තියෙන classes ටික පහළින් දැම්මා. ඔයාට අවශ්‍ය button එක click කරලා කෙලින්ම එතනට යන්න!",
        }

    return None


@router.post("/chat")
async def lumina_ai_chat(
    message: str = Form(default=""),
    mode: str = Form(default="balanced"),
    workspace_mode: str = Form(default="chat"),
    use_search: bool = Form(default=True),
    use_code_exec: bool = Form(default=True),
    user_name: str = Form(default=""),
    user_memory: str = Form(default=""),
    is_admin: bool = Form(default=False),
    notebook_context: str = Form(default=""),
    site_context: str = Form(default=""),
    history: str = Form(default="[]"),
    files: List[UploadFile] = File(default=[]),
    user: Optional[dict] = Depends(verify_lumina_user),
) -> StreamingResponse:
    client = get_genai_client()
    verified_admin = _is_verified_admin(user, is_admin)

    effective_mode = mode
    if workspace_mode == "task" and mode == "fast":
        effective_mode = "balanced"
    model_id = MODEL_MAP.get(effective_mode, MODEL_MAP["balanced"])

    user_parts: List[types.Part] = []
    for upload in files:
        raw_bytes = await upload.read()
        if not raw_bytes:
            continue
        if len(raw_bytes) > MAX_ATTACHMENT_BYTES:
            raise HTTPException(status_code=413, detail=f"File '{upload.filename}' exceeds 20 MB limit.")
        user_parts.append(types.Part.from_bytes(data=raw_bytes, mime_type=upload.content_type or "application/octet-stream"))

    if message.strip():
        user_parts.append(types.Part.from_text(text=message.strip()))
    if not user_parts:
        raise HTTPException(status_code=400, detail="Message or attachment is required.")

    contents = _build_history_contents(history)
    contents.append(types.Content(role="user", parts=user_parts))

    dynamic_instruction = LUMINA_SYSTEM_INSTRUCTION
    if user_name.strip():
        dynamic_instruction += f"\nCurrent user's name: {user_name.strip()}.\n"
    if user_memory.strip():
        dynamic_instruction += f"\nPERMANENT MEMORY ABOUT THIS USER (Always remember and use naturally):\n{user_memory[:6000]}\n"
    if verified_admin:
        dynamic_instruction += (
            "\nPRIVILEGE: VERIFIED SUPER ADMIN.\n"
            "- You may use admin_update_firebase_config for instant live settings/themes/InfoBox/visibility changes.\n"
            "- You may use admin_propose_github_code_edit for surgical HTML/CSS/JS code changes to Lumina Edu LK.\n"
            "- ALWAYS keep edits strictly scoped to ONLY what the Admin requested.\n"
        )
    if workspace_mode == "task":
        dynamic_instruction += (
            "\nACTIVE MODE: TASK MODE.\n"
            "- Deliver complete, production-ready websites/apps (single-file ```html ... ```), scripts, or in-app/admin actions.\n"
        )
    if notebook_context.strip():
        dynamic_instruction += f"\nATTACHED NOTEBOOK:\n{notebook_context[:18000]}\n"
    if site_context.strip():
        dynamic_instruction += f"\nLIVE LUMINA CATALOG:\n{site_context[:12000]}\n"

    use_site_tools = _needs_lumina_tools(message, verified_admin)

    def _build_config(allow_search: bool) -> types.GenerateContentConfig:
        t_list: List[types.Tool] = []
        if use_site_tools:
            decls = list(BASE_DECLARATIONS)
            if verified_admin:
                decls.extend(ADMIN_DECLARATIONS)
            t_list.append(types.Tool(function_declarations=decls))
        else:
            if use_search and allow_search:
                gs_cls = getattr(types, "GoogleSearch", None)
                t_list.append(types.Tool(google_search=gs_cls() if gs_cls else {}))
            if use_code_exec and allow_search:
                ce_cls = getattr(types, "ToolCodeExecution", None) or getattr(types, "CodeExecution", None)
                t_list.append(types.Tool(code_execution=ce_cls() if ce_cls else {}))
        return types.GenerateContentConfig(
            system_instruction=dynamic_instruction,
            tools=t_list if t_list else None,
            temperature=0.25 if (effective_mode == "deep" or workspace_mode == "task" or use_site_tools) else 0.7,
        )

    chain = FALLBACK_CHAINS.get(effective_mode, FALLBACK_CHAINS["balanced"])

    async def event_stream() -> AsyncGenerator[str, None]:
        seen_urls: set[str] = set()
        collected_sources: List[dict[str, str]] = []
        emitted_text = False
        emitted_actions: List[dict[str, Any]] = []

        try:
            direct_act = _detect_lumina_direct_action(message)
            if direct_act and not files:
                yield _sse_event("meta", {"model": "lumina-action-router", "mode": effective_mode, "workspace_mode": workspace_mode})
                yield _sse_event("delta", {"text": direct_act["reply"]})
                yield _sse_event("action", {"action": direct_act["action"], "args": direct_act["args"]})
                yield _sse_event("done", {"status": "complete"})
                return

            succeeded = False
            last_err: Optional[Exception] = None

            first_token_timeout = 14.0 if effective_mode == "fast" else (18.0 if effective_mode == "balanced" else 26.0)
            chunk_timeout = 22.0

            for candidate_model, allow_paid_tools in chain:
                try:
                    cfg = _build_config(allow_search=allow_paid_tools)
                    stream = await asyncio.wait_for(
                        client.aio.models.generate_content_stream(
                            model=candidate_model,
                            contents=contents,
                            config=cfg,
                        ),
                        timeout=first_token_timeout,
                    )
                    sent_meta = False
                    stream_iter = stream.__aiter__()
                    while True:
                        try:
                            chunk = await asyncio.wait_for(
                                stream_iter.__anext__(),
                                timeout=chunk_timeout if sent_meta else first_token_timeout,
                            )
                        except StopAsyncIteration:
                            break

                        if not sent_meta:
                            sent_meta = True
                            yield _sse_event("meta", {"model": candidate_model, "mode": effective_mode, "workspace_mode": workspace_mode})

                        for cand in getattr(chunk, "candidates", None) or []:
                            for part in getattr(getattr(cand, "content", None), "parts", None) or []:
                                if getattr(part, "thought", False):
                                    continue
                                text_val = getattr(part, "text", None)
                                if text_val:
                                    emitted_text = True
                                    yield _sse_event("delta", {"text": text_val})

                                fn_call = getattr(part, "function_call", None)
                                if fn_call and getattr(fn_call, "name", None):
                                    args_dict = dict(fn_call.args) if getattr(fn_call, "args", None) else {}
                                    action_payload = {"action": fn_call.name, "args": args_dict}
                                    emitted_actions.append(action_payload)
                                    yield _sse_event("action", action_payload)

                                exec_code = getattr(part, "executable_code", None)
                                if exec_code and getattr(exec_code, "code", None):
                                    yield _sse_event(
                                        "code",
                                        {"language": str(getattr(exec_code, "language", "python")).lower(), "code": exec_code.code},
                                    )

                                code_res = getattr(part, "code_execution_result", None)
                                if code_res and getattr(code_res, "output", None):
                                    yield _sse_event(
                                        "code_result",
                                        {"outcome": str(getattr(code_res, "outcome", "")), "output": code_res.output},
                                    )

                        for src in _extract_grounding_sources(chunk):
                            if src["url"] not in seen_urls:
                                seen_urls.add(src["url"])
                                collected_sources.append(src)

                    if emitted_text or emitted_actions:
                        succeeded = True
                        break
                    last_err = RuntimeError(f"Model {candidate_model} returned an empty response.")
                    continue
                except asyncio.TimeoutError:
                    last_err = RuntimeError(f"Model {candidate_model} timed out.")
                    if not emitted_text and not emitted_actions:
                        continue
                    succeeded = True
                    break
                except Exception as exc:
                    err_str = str(exc)
                    last_err = exc
                    if not emitted_text and not emitted_actions and any(k in err_str for k in ("429", "RESOURCE_EXHAUSTED", "quota", "not found", "NOT_FOUND", "403", "400", "503", "UNAVAILABLE", "overloaded", "high demand", "500", "INTERNAL", "deadline", "DEADLINE_EXCEEDED", "timeout", "Timeout")):
                        continue
                    raise

            if not succeeded:
                raise last_err or RuntimeError("All Gemini models returned quota/tier errors.")

            if not emitted_text and emitted_actions:
                first = emitted_actions[0]
                act = first["action"]
                a = first["args"]
                if act == "navigate_to_lesson":
                    msg = f"**{a.get('lesson_name', 'Lesson')}** පාඩම හොයාගත්තා! පහළ button එක ඔබලා කෙලින්ම එතනට යන්න."
                elif act == "send_lumina_message":
                    msg = f"**{a.get('recipient_name', '')}** වෙත මැසේජ් එක සූදානම් කළා."
                elif act == "admin_update_firebase_config":
                    msg = f"✨ **Personal UI / Setting Update** සූදානම්: {a.get('summary', '')}. පහළින් Apply කරන්න."
                elif act == "admin_propose_github_code_edit":
                    msg = f"🛡️ **Admin Surgical Code Edit** (`{a.get('file_path', '')}`) සූදානම්: {a.get('summary', '')}. පහළින් Generate Patch & Deploy කරන්න."
                else:
                    msg = "ඔයා ඉල්ලපු ක්‍රියාව සූදානම් කළා — පහළ button එක ඔබන්න."
                yield _sse_event("delta", {"text": msg})

            if collected_sources:
                yield _sse_event("sources", {"sources": collected_sources})

            yield _sse_event("done", {"status": "complete"})

        except Exception as exc:
            yield _sse_event("error", {"message": str(exc)})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


# ---------------------------------------------------------------------------
# Admin Surgical GitHub Code Editor Endpoints (Strictly Scoped + 1-Tap Deploy)
# ---------------------------------------------------------------------------
class AdminProposeRequest(BaseModel):
    file_path: str = Field(..., min_length=2, max_length=200)
    edit_instruction: str = Field(..., min_length=4, max_length=3000)


class AdminCommitRequest(BaseModel):
    file_path: str = Field(..., min_length=2, max_length=200)
    new_content: str = Field(..., min_length=1)
    sha: str = Field(..., min_length=5)
    commit_message: str = Field(..., min_length=3, max_length=200)


@router.post("/admin/github/propose")
async def admin_github_propose(
    req: AdminProposeRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    """Reads the live file from GitHub and generates a strictly scoped surgical edit using gemini-4-carbon."""
    if not _is_verified_admin(user, is_admin_hint=True):
        raise HTTPException(status_code=403, detail="Super Admin access required.")

    file_data = await asyncio.to_thread(
        _github_request, "GET", f"/contents/{req.file_path}?ref={GITHUB_BRANCH}"
    )
    current_sha = file_data["sha"]
    original_content = base64.b64decode(file_data["content"]).decode("utf-8")

    client = get_genai_client()
    prompt = f"""You are a strictly surgical senior software engineer editing `{req.file_path}` in Lumina Edu LK.

STRICT RULES:
1. Apply ONLY the exact change requested below and directly related lines.
2. NEVER delete, rename, refactor, or alter any unrelated functions, styles, Firebase logic, or backend calls.
3. Preserve all existing comments, IDs, and formatting outside the edited section.
4. Return ONLY a valid JSON object with keys:
   - "summary": short Sinhala/English bullet summary of the exact lines changed
   - "find_block": exact verbatim substring from the original file to replace (must appear ONCE verbatim)
   - "replace_block": exact replacement substring

REQUESTED CHANGE:
{req.edit_instruction}

ORIGINAL FILE (`{req.file_path}`):
```
{original_content}
```
"""

    response = None
    last_exc: Optional[Exception] = None
    for candidate_model in (
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite",
        "gemini-helium",
    ):
        try:
            response = await client.aio.models.generate_content(
                model=candidate_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.1,
                    response_mime_type="application/json",
                ),
            )
            break
        except Exception as exc:
            last_exc = exc
            if any(k in str(exc) for k in ("429", "RESOURCE_EXHAUSTED", "quota", "not found", "NOT_FOUND", "403", "400", "503", "UNAVAILABLE", "overloaded", "high demand", "500", "INTERNAL", "deadline", "DEADLINE_EXCEEDED")):
                continue
            raise
    if response is None:
        raise HTTPException(status_code=429, detail=f"All models failed for Admin edit: {last_exc}")

    try:
        patch = json.loads(response.text or "{}")
        find_block = patch["find_block"]
        replace_block = patch["replace_block"]
        summary = patch.get("summary", "Surgical edit prepared.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not parse surgical patch: {exc}") from exc

    if not find_block or find_block not in original_content:
        raise HTTPException(
            status_code=409,
            detail="Surgical patch safety check failed: exact anchor block did not match. Live file untouched.",
        )

    new_content = original_content.replace(find_block, replace_block, 1)
    return {
        "file_path": req.file_path,
        "sha": current_sha,
        "summary": summary,
        "find_preview": find_block[:600],
        "replace_preview": replace_block[:600],
        "new_content": new_content,
    }


@router.post("/admin/github/commit")
async def admin_github_commit(
    req: AdminCommitRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    """Commits the Admin-approved surgical edit to GitHub so GitHub Pages auto-deploys cleanly."""
    if not _is_verified_admin(user, is_admin_hint=True):
        raise HTTPException(status_code=403, detail="Super Admin access required.")

    encoded = base64.b64encode(req.new_content.encode("utf-8")).decode("utf-8")
    result = await asyncio.to_thread(
        _github_request,
        "PUT",
        f"/contents/{req.file_path}",
        {
            "message": f"[Lumina AI Admin] {req.commit_message}",
            "content": encoded,
            "sha": req.sha,
            "branch": GITHUB_BRANCH,
        },
    )
    commit_info = result.get("commit", {})
    return {
        "status": "deployed",
        "commit_sha": commit_info.get("sha", ""),
        "commit_url": commit_info.get("html_url", ""),
    }

class AdminRollbackRequest(BaseModel):
    file_path: str = Field(..., min_length=2, max_length=200)
    target_commit_sha: Optional[str] = Field(default=None, max_length=64)
    steps_back: int = Field(default=1, ge=1, le=20)


class AdminManualPatchRequest(BaseModel):
    file_path: str = Field(..., min_length=2, max_length=200)
    find_block: str = Field(..., min_length=1)
    replace_block: str = Field(...)
    summary: str = Field(default="Manual Gemini Pro surgical patch")


@router.get("/admin/github/history")
async def admin_github_history(
    file_path: str,
    limit: int = 10,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    """Lists recent GitHub commits for a specific file so Admin can 1-click rollback."""
    if not _is_verified_admin(user, is_admin_hint=True):
        raise HTTPException(status_code=403, detail="Super Admin access required.")

    safe_limit = max(2, min(limit, 20))
    q_path = urllib.parse.quote(file_path.strip().lstrip("/"))
    commits = await asyncio.to_thread(
        _github_request,
        "GET",
        f"/commits?sha={GITHUB_BRANCH}&path={q_path}&per_page={safe_limit}",
    )
    items = []
    for idx, c in enumerate(commits if isinstance(commits, list) else []):
        commit_obj = c.get("commit", {})
        author_obj = commit_obj.get("author", {})
        sha = c.get("sha", "")
        items.append(
            {
                "index": idx,
                "is_current": idx == 0,
                "sha": sha,
                "short_sha": sha[:7],
                "message": (commit_obj.get("message") or "").splitlines()[0][:140],
                "date": author_obj.get("date", ""),
                "author": author_obj.get("name", "Admin"),
                "html_url": c.get("html_url", ""),
            }
        )
    return {"file_path": file_path, "commits": items}


@router.post("/admin/github/rollback")
async def admin_github_rollback(
    req: AdminRollbackRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    """Restores a file to its exact previous version (steps_back=1) or any chosen commit SHA."""
    if not _is_verified_admin(user, is_admin_hint=True):
        raise HTTPException(status_code=403, detail="Super Admin access required.")

    clean_path = req.file_path.strip().lstrip("/")
    q_path = urllib.parse.quote(clean_path)

    target_sha = (req.target_commit_sha or "").strip()
    target_msg = ""
    if not target_sha:
        commits = await asyncio.to_thread(
            _github_request,
            "GET",
            f"/commits?sha={GITHUB_BRANCH}&path={q_path}&per_page={req.steps_back + 2}",
        )
        if not isinstance(commits, list) or len(commits) <= req.steps_back:
            raise HTTPException(
                status_code=404,
                detail="No previous version found in GitHub history for this file yet.",
            )
        target_commit = commits[req.steps_back]
        target_sha = target_commit["sha"]
        target_msg = (target_commit.get("commit", {}).get("message") or "").splitlines()[0]

    # Fetch exact historical file bytes at target_sha
    old_file = await asyncio.to_thread(
        _github_request,
        "GET",
        f"/contents/{clean_path}?ref={target_sha}",
    )
    old_b64 = (old_file.get("content") or "").replace("\n", "")
    if not old_b64:
        raise HTTPException(status_code=404, detail="Historical file content could not be retrieved.")

    # Fetch current live file SHA so GitHub accepts the rollback commit cleanly
    live_file = await asyncio.to_thread(
        _github_request,
        "GET",
        f"/contents/{clean_path}?ref={GITHUB_BRANCH}",
    )
    live_sha = live_file["sha"]

    short_sha = target_sha[:7]
    commit_msg = f"[Lumina AI Rollback] Reverted {clean_path} to {short_sha}"
    result = await asyncio.to_thread(
        _github_request,
        "PUT",
        f"/contents/{clean_path}",
        {
            "message": commit_msg,
            "content": old_b64,
            "sha": live_sha,
            "branch": GITHUB_BRANCH,
        },
    )
    new_commit = result.get("commit", {})
    return {
        "status": "rolled_back",
        "file_path": clean_path,
        "restored_from_sha": short_sha,
        "restored_message": target_msg,
        "commit_sha": new_commit.get("sha", ""),
        "commit_url": new_commit.get("html_url", ""),
    }


@router.post("/admin/github/apply-patch")
async def admin_github_apply_manual_patch(
    req: AdminManualPatchRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    """Validates a pasted Gemini Pro JSON surgical patch against the live GitHub file and returns a preview."""
    if not _is_verified_admin(user, is_admin_hint=True):
        raise HTTPException(status_code=403, detail="Super Admin access required.")

    clean_path = req.file_path.strip().lstrip("/")
    file_data = await asyncio.to_thread(
        _github_request, "GET", f"/contents/{clean_path}?ref={GITHUB_BRANCH}"
    )
    current_sha = file_data["sha"]
    original_content = base64.b64decode(file_data["content"]).decode("utf-8")

    if req.find_block not in original_content:
        raise HTTPException(
            status_code=409,
            detail="Patch safety check failed: find_block did not match the live file. Nothing was changed.",
        )

    new_content = original_content.replace(req.find_block, req.replace_block, 1)
    return {
        "file_path": clean_path,
        "sha": current_sha,
        "summary": req.summary,
        "find_preview": req.find_block[:600],
        "replace_preview": req.replace_block[:600],
        "new_content": new_content,
    }



# ---------------------------------------------------------------------------
# Unlimited Photo, Video & Voice Endpoints
# ---------------------------------------------------------------------------
class ImageGenRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2000)
    aspect_ratio: Optional[str] = Field(default="1:1")


@router.post("/image")
async def lumina_ai_generate_image(
    req: ImageGenRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    client = get_genai_client()
    try:
        response = await client.aio.models.generate_content(
            model=IMAGE_MODEL,
            contents=req.prompt,
            config=types.GenerateContentConfig(
                response_modalities=["IMAGE"],
                image_config=types.ImageConfig(aspect_ratio=req.aspect_ratio or "1:1"),
            ),
        )
        for cand in getattr(response, "candidates", None) or []:
            for part in getattr(getattr(cand, "content", None), "parts", None) or []:
                inline = getattr(part, "inline_data", None)
                if inline and getattr(inline, "data", None):
                    mime = getattr(inline, "mime_type", "image/png") or "image/png"
                    b64 = base64.b64encode(inline.data).decode("utf-8")
                    return {"model": IMAGE_MODEL, "mime_type": mime, "data_url": f"data:{mime};base64,{b64}"}
        raise HTTPException(status_code=502, detail="No image was returned by the model.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Image generation failed: {exc}") from exc


class VideoGenRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2000)


def _extract_video_from_interaction(interaction: Any) -> Optional[dict[str, str]]:
    for out in getattr(interaction, "outputs", None) or []:
        out_type = str(getattr(out, "type", "")).lower()
        if out_type == "video" or getattr(out, "mime_type", "").startswith("video/"):
            mime = getattr(out, "mime_type", "video/mp4") or "video/mp4"
            data = getattr(out, "data", None)
            uri = getattr(out, "uri", None)
            if isinstance(data, bytes):
                return {"mime_type": mime, "data_url": f"data:{mime};base64,{base64.b64encode(data).decode('utf-8')}"}
            if isinstance(data, str) and data:
                return {"mime_type": mime, "data_url": f"data:{mime};base64,{data}"}
            if uri:
                return {"mime_type": mime, "video_url": uri}
    for step in getattr(interaction, "steps", None) or []:
        for block in getattr(step, "content", None) or []:
            if str(getattr(block, "type", "")).lower() == "video":
                mime = getattr(block, "mime_type", "video/mp4") or "video/mp4"
                data = getattr(block, "data", None)
                if isinstance(data, bytes):
                    return {"mime_type": mime, "data_url": f"data:{mime};base64,{base64.b64encode(data).decode('utf-8')}"}
                if isinstance(data, str) and data:
                    return {"mime_type": mime, "data_url": f"data:{mime};base64,{data}"}
    return None


@router.post("/video")
async def lumina_ai_generate_video(
    req: VideoGenRequest,
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, Any]:
    client = get_genai_client()
    try:
        interaction = await asyncio.to_thread(lambda: client.interactions.create(model=VIDEO_MODEL, input=req.prompt))
        video_data = _extract_video_from_interaction(interaction)
        if not video_data:
            raise HTTPException(status_code=502, detail="Video generation completed without a playable video payload.")
        return {"model": VIDEO_MODEL, **video_data}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Video generation failed: {exc}") from exc


@router.post("/transcribe")
async def lumina_ai_transcribe_voice(
    audio: UploadFile = File(...),
    lang: str = Form(default="si-LK"),
    user: Optional[dict] = Depends(verify_lumina_user),
) -> dict[str, str]:
    client = get_genai_client()
    raw_bytes = await audio.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    mime_type = audio.content_type or "audio/webm"
    prompt = (
        f"Transcribe this voice recording verbatim. Preferred language hint: {lang}. "
        "Support Sinhala, English, Tamil, and Singlish accurately. Return ONLY the clean transcribed text."
    )
    last_exc: Optional[Exception] = None
    for candidate_model in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", TRANSCRIBE_MODEL, "gemini-2.5-flash-lite"):
        try:
            response = await client.aio.models.generate_content(
                model=candidate_model,
                contents=[types.Part.from_bytes(data=raw_bytes, mime_type=mime_type), types.Part.from_text(text=prompt)],
                config=types.GenerateContentConfig(temperature=0.0),
            )
            return {"text": (response.text or "").strip()}
        except Exception as exc:
            last_exc = exc
            if any(k in str(exc) for k in ("429", "RESOURCE_EXHAUSTED", "quota", "not found", "NOT_FOUND", "403", "400", "503", "UNAVAILABLE", "overloaded", "high demand", "500", "INTERNAL", "deadline", "DEADLINE_EXCEEDED")):
                continue
            raise HTTPException(status_code=500, detail=f"Voice transcription failed: {exc}") from exc
    raise HTTPException(status_code=500, detail=f"Voice transcription failed: {last_exc}")
