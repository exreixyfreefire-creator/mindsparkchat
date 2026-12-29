"""
Lumina Edu LK v5.0 — Firebase Cloud Messaging (FCM) Push Notification Engine
- Delivers instant chat notifications with circular sender DP, name & message text
- Filters strictly to room members (DMs / Groups / Channels)
- Supports both {tokenKey: true} and {tokenKey: {token: "..."}} RTDB schemas
- High-priority @mention notifications bypass room mute
"""

import json
import os
from typing import List, Optional

import firebase_admin
from firebase_admin import credentials, db, messaging

FIREBASE_CRED_RAW = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "serviceAccountKey.json")
FIREBASE_DB_URL = os.getenv(
    "FIREBASE_DATABASE_URL",
    "https://lumina-edu-lk-default-rtdb.asia-southeast1.firebasedatabase.app",
)

_initialized = False


def init_firebase_admin() -> bool:
    global _initialized
    if _initialized:
        return True
    if not FIREBASE_DB_URL:
        return False
    cred = None
    raw = (FIREBASE_CRED_RAW or "").strip()
    if raw.startswith("{"):
        try:
            cred = credentials.Certificate(json.loads(raw))
        except Exception as e:
            print(f"[Firebase Admin] Invalid inline JSON cred: {e}")
            return False
    elif raw and os.path.exists(raw):
        cred = credentials.Certificate(raw)
    if cred is None:
        return False
    firebase_admin.initialize_app(cred, {"databaseURL": FIREBASE_DB_URL})
    _initialized = True
    return True


def send_topic_notification(
    topic: str,
    title: str,
    body: str,
    icon_url: Optional[str] = None,
    image: Optional[str] = None,
    click_url: str = "./index.html",
) -> bool:
    if not init_firebase_admin():
        return False
    icon = icon_url or image or "https://exreixyfreefire-creator.github.io/luminaedu/assets/icon-192.png"
    msg = messaging.Message(
        topic=topic,
        notification=messaging.Notification(title=title, body=body[:200]),
        data={
            "title": title,
            "body": body[:200],
            "senderDp": icon,
            "clickUrl": click_url,
            "type": "broadcast",
        },
        android=messaging.AndroidConfig(priority="high"),
        webpush=messaging.WebpushConfig(
            headers={"Urgency": "high"},
            notification=messaging.WebpushNotification(
                title=title,
                body=body[:200],
                icon=icon,
                badge="https://exreixyfreefire-creator.github.io/luminaedu/assets/icon-192.png",
            ),
        ),
    )
    messaging.send(msg)
    return True


def _extract_tokens(tokens_dict) -> List[str]:
    if not isinstance(tokens_dict, dict):
        return []
    out: List[str] = []
    for k, v in tokens_dict.items():
        if isinstance(v, dict) and v.get("token"):
            out.append(str(v["token"]))
        elif isinstance(v, str) and len(v) > 20:
            out.append(v)
        elif v is True and isinstance(k, str) and len(k) > 20:
            out.append(k)
    return list(dict.fromkeys(out))


def send_chat_and_mention_notifications(
    room_id: str,
    room_name: str,
    sender_id: str,
    sender_name: str,
    sender_dp: str,
    text: str,
    mentions: Optional[List[str]] = None,
    bypass_mute_for_mentions: bool = True,
) -> int:
    """
    Delivers instant high-priority chat notifications with sender DP, name & message text.
    """
    if not init_firebase_admin():
        return 0

    users_snap = db.reference("users").get() or {}
    room_snap = db.reference(f"rooms/{room_id}").get() or {}
    room_type = room_snap.get("type", "")
    is_channel = room_id in ("lumina_edu_lk", "lumina_note_sharing") or room_type == "channel"

    raw_members = room_snap.get("members") or {}
    if isinstance(raw_members, list):
        member_uids = set(raw_members)
    elif isinstance(raw_members, dict):
        member_uids = {k for k, v in raw_members.items() if v}
    else:
        member_uids = set()

    mention_set = {m.lower() for m in (mentions or [])}
    dp_icon = sender_dp if (sender_dp and sender_dp.startswith("http")) else "https://exreixyfreefire-creator.github.io/luminaedu/assets/icon-192.png"
    sent_count = 0

    for uid, udata in users_snap.items():
        if uid == sender_id or not isinstance(udata, dict):
            continue
        if not is_channel and member_uids and uid not in member_uids:
            continue

        tokens = _extract_tokens(udata.get("fcmTokens"))
        if not tokens:
            continue

        username = (udata.get("username") or "").lower()
        is_mentioned = username in mention_set
        muted_rooms = udata.get("mutedRooms") or {}
        is_muted = bool(muted_rooms.get(room_id))

        if is_muted and not (bypass_mute_for_mentions and is_mentioned):
            continue

        if room_type == "dm" or str(room_id).startswith("dm_"):
            title = sender_name
        elif is_mentioned:
            title = f"{sender_name} mentioned you in {room_name}"
        else:
            title = f"{sender_name} • {room_name}"

        body = (text or "New message")[:180]
        multicast = messaging.MulticastMessage(
            tokens=tokens,
            data={
                "title": title,
                "body": body,
                "senderName": sender_name,
                "senderDp": dp_icon,
                "roomId": room_id,
                "isMention": "true" if is_mentioned else "false",
                "type": "mention" if is_mentioned else "chat",
                "clickUrl": "./index.html",
            },
            android=messaging.AndroidConfig(priority="high"),
            webpush=messaging.WebpushConfig(
                headers={"Urgency": "high"},
                notification=messaging.WebpushNotification(
                    title=title,
                    body=body,
                    icon=dp_icon,
                    badge="https://exreixyfreefire-creator.github.io/luminaedu/assets/icon-192.png",
                    tag=room_id,
                ),
            ),
        )
        try:
            resp = messaging.send_each_for_multicast(multicast)
            sent_count += resp.success_count
        except Exception as exc:
            print(f"[FCM] Multicast send skipped for {uid}: {exc}")

    return sent_count
