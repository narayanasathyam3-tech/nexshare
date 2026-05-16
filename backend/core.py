import re
import secrets
import time
import logging
import uuid
import mimetypes
import os
import base64
import hashlib
import hmac
import json
import unicodedata
import bcrypt
import io
import zipfile
import urllib.request
import urllib.error
from datetime import datetime, timedelta
from typing import Optional
from dotenv import load_dotenv

load_dotenv()

from supabase import create_client

SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
SUPABASE_SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

supabase = None
supabase_admin = None

if SUPABASE_URL and SUPABASE_KEY:
    try:
        supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
        print("[SUPABASE] Client initialized")
    except Exception as e:
        print(f"[SUPABASE] Failed: {e}")

if SUPABASE_SERVICE_KEY and SUPABASE_URL:
    try:
        supabase_admin = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)
        print("[SUPABASE] Admin client initialized")
    except Exception as e:
        print(f"[SUPABASE] Admin failed: {e}")

# Settings
from utils.settings import (
    STORAGE_MODE, BUCKET_NAME, MAX_FILE_SIZE, MAX_USER_STORAGE,
    SESSION_MAX_AGE, SESSION_INACTIVITY, BACKUP_INTERVAL, ALLOWED_EXTENSIONS,
    MAINTENANCE_MODE
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RUNTIME_DIR = os.path.join(BASE_DIR, "runtime")
BACKUP_DIR = os.path.join(BASE_DIR, "backups")
MAINTENANCE_FILE = os.path.join(RUNTIME_DIR, "maintenance.json")
BACKUP_HISTORY_FILE = os.path.join(RUNTIME_DIR, "backup_history.json")

os.makedirs(RUNTIME_DIR, exist_ok=True)
os.makedirs(BACKUP_DIR, exist_ok=True)

# JWT / token storage
sessions = {}
revoked_tokens = set()
login_attempts = {}
online_users = {}

JWT_SECRET_KEY = (
    os.environ.get("JWT_SECRET_KEY")
    or os.environ.get("SECRET_KEY")
    or os.environ.get("SUPABASE_SERVICE_KEY")
    or SUPABASE_SERVICE_KEY
    or secrets.token_urlsafe(32)
)
JWT_ALGORITHM = "HS256"
JWT_ISSUER = "nexshare"
JWT_EXPIRE_SECONDS = int(os.environ.get("JWT_EXPIRE_SECONDS", str(SESSION_MAX_AGE)))

def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))

def normalize_role(role: str) -> str:
    return str(role or "user").strip().lower()

def create_jwt_token(username: str, user_id: str = "", role: str = "user") -> str:
    now = int(time.time())
    normalized_role = normalize_role(role)
    header = {"alg": JWT_ALGORITHM, "typ": "JWT"}
    payload = {
        "sub": username,
        "username": username,
        "role": normalized_role,
        "user_id": user_id or "",
        "iat": now,
        "exp": now + JWT_EXPIRE_SECONDS,
        "iss": JWT_ISSUER,
        "jti": secrets.token_urlsafe(16)
    }
    signing_input = ".".join([
        _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8")),
        _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")),
    ])
    signature = hmac.new(
        JWT_SECRET_KEY.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256
    ).digest()
    return f"{signing_input}.{_b64url_encode(signature)}"

def verify_jwt_token(token: str) -> Optional[dict]:
    try:
        if token in revoked_tokens:
            return None

        header_b64, payload_b64, signature_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}"
        expected_signature = hmac.new(
            JWT_SECRET_KEY.encode("utf-8"),
            signing_input.encode("ascii"),
            hashlib.sha256
        ).digest()

        if not hmac.compare_digest(_b64url_encode(expected_signature), signature_b64):
            return None

        header = json.loads(_b64url_decode(header_b64))
        payload = json.loads(_b64url_decode(payload_b64))

        if header.get("alg") != JWT_ALGORITHM or payload.get("iss") != JWT_ISSUER:
            return None

        if int(payload.get("exp", 0)) < int(time.time()):
            return None

        return payload
    except Exception:
        return None

def inspect_jwt_token(token: str) -> tuple[Optional[dict], str]:
    try:
        if not token:
            return None, "missing_token"
        if token in revoked_tokens:
            return None, "revoked_token"

        parts = token.split(".")
        if len(parts) != 3:
            return None, "invalid_format"

        header_b64, payload_b64, signature_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}"
        expected_signature = hmac.new(
            JWT_SECRET_KEY.encode("utf-8"),
            signing_input.encode("ascii"),
            hashlib.sha256
        ).digest()

        if not hmac.compare_digest(_b64url_encode(expected_signature), signature_b64):
            return None, "invalid_signature"

        header = json.loads(_b64url_decode(header_b64))
        payload = json.loads(_b64url_decode(payload_b64))

        if header.get("alg") != JWT_ALGORITHM or payload.get("iss") != JWT_ISSUER:
            return None, "invalid_claims"

        if int(payload.get("exp", 0)) < int(time.time()):
            return None, "expired_token"

        return payload, "ok"
    except Exception:
        return None, "invalid_token"

def get_session_context(token: str) -> tuple[Optional[dict], str]:
    if not token:
        return None, "missing_token"

    if token in revoked_tokens:
        return None, "revoked_token"

    session_value = sessions.get(token)
    payload, reason = inspect_jwt_token(token)

    if session_value:
        username = session_value.get("username") if isinstance(session_value, dict) else session_value
        user_data = get_user_from_db(username)
        if not user_data:
            return None, "user_not_found"
        role = normalize_role(user_data.get("role") or (payload or {}).get("role"))
        return {
            "username": username,
            "role": role,
            "user_id": str(user_data.get("id") or (payload or {}).get("user_id") or ""),
            "exp": (payload or {}).get("exp"),
            "source": "active_session"
        }, "ok"

    if not payload:
        return None, reason

    username = payload.get("username") or payload.get("sub")
    user_data = get_user_from_db(username)
    if not username or not user_data:
        return None, "user_not_found"

    role = normalize_role(user_data.get("role") or payload.get("role"))
    return {
        "username": username,
        "role": role,
        "user_id": str(user_data.get("id") or payload.get("user_id") or ""),
        "exp": payload.get("exp"),
        "source": "jwt"
    }, "ok"

def create_session(username: str) -> str:
    global sessions
    user_data = get_user_from_db(username) or {}
    role = normalize_role(user_data.get("role", "user"))
    token = create_jwt_token(username, str(user_data.get("id") or ""), role)
    sessions[token] = {
        "username": username,
        "role": role,
        "created_at": int(time.time())
    }
    print(f"[AUTH] Created JWT for {username} role={role}")
    return token

def get_session_user(token: str) -> Optional[str]:
    context, _reason = get_session_context(token)
    return context.get("username") if context else None

def destroy_session(token: str):
    global sessions
    sessions.pop(token, None)
    if token:
        revoked_tokens.add(token)

def record_login_attempt(ip: str):
    global login_attempts
    now = time.time()
    login_attempts.setdefault(ip, [])
    login_attempts[ip] = [t for t in login_attempts[ip] if now - t < 60]
    login_attempts[ip].append(now)

def check_rate_limit(ip: str) -> bool:
    global login_attempts
    now = time.time()
    attempts = login_attempts.get(ip, [])
    return len([t for t in attempts if now - t < 60]) < 5

def set_user_online(username: str):
    global online_users
    online_users[username] = time.time()

def set_user_offline(username: str):
    global online_users
    online_users.pop(username, None)

def get_online_users() -> list:
    global online_users
    now = time.time()
    users = [u for u, t in online_users.items() if now - t < 300]
    for u in list(online_users.keys()):
        if now - online_users.get(u, 0) >= 300:
            online_users.pop(u, None)
    return users

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except:
        return False

def sanitize_username(u: str) -> str:
    return re.sub(r'[^a-zA-Z0-9_@.]', '', u)[:32]

def is_strong_password(p: str) -> bool:
    return len(p) >= 8 and any(c.isupper() for c in p) and any(c.islower() for c in p) and any(c.isdigit() for c in p) and any(c in "!@#$%^&*()" for c in p)

def safe_filename(f: str) -> str:
    f = f.replace("\\", "/").split("/")[-1]
    f = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '', f)
    if f.startswith('.'): f = '_' + f[1:]
    return f.strip('. ')[:255]

def sanitize_filename(filename: str) -> str:
    """Create a Supabase-safe storage filename while preserving the extension."""
    raw_name = (filename or "").replace("\\", "/").split("/")[-1].strip()
    raw_name = re.sub(r"[\x00-\x1f]", "", raw_name).strip(". ")

    if not raw_name:
        return "file"

    if "." in raw_name:
        stem, extension = raw_name.rsplit(".", 1)
    else:
        stem, extension = raw_name, ""

    stem = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode("ascii")
    extension = unicodedata.normalize("NFKD", extension).encode("ascii", "ignore").decode("ascii")

    stem = stem.lower()
    extension = extension.lower()

    stem = re.sub(r"[^a-z0-9_]+", "-", stem)
    stem = re.sub(r"-{2,}", "-", stem).strip("-_.")
    extension = re.sub(r"[^a-z0-9]+", "", extension)

    if not stem:
        stem = "file"

    stem = stem[:180]
    extension = extension[:32]

    return f"{stem}.{extension}" if extension else stem

def generate_unique_storage_filename(filename: str, suffix: str = None) -> str:
    """Create a sanitized storage filename with a short unique suffix."""
    sanitized = sanitize_filename(filename)
    unique_suffix = re.sub(r"[^a-z0-9]", "", (suffix or secrets.token_hex(3)).lower())[:8]

    if not unique_suffix:
        unique_suffix = secrets.token_hex(3)

    if "." in sanitized:
        stem, extension = sanitized.rsplit(".", 1)
        stem = stem.rstrip("-_.") or "file"
        max_stem_length = max(1, 220 - len(unique_suffix) - len(extension) - 2)
        return f"{stem[:max_stem_length]}-{unique_suffix}.{extension}"

    stem = sanitized.rstrip("-_.") or "file"
    max_stem_length = max(1, 220 - len(unique_suffix) - 1)
    return f"{stem[:max_stem_length]}-{unique_suffix}"

def allowed_extension(filename: str) -> bool:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return ext in ALLOWED_EXTENSIONS

def generate_unique_filename(original: str) -> str:
    ext = original.rsplit(".", 1)[-1] if "." in original else ""
    unique_id = f"{datetime.now().strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:8]}"
    return f"{unique_id}.{ext}" if ext else unique_id

def get_storage_path(filename: str, visibility: str, user: str = None) -> str:
    user = sanitize_username(user or "unknown")

    if visibility == "public":
        return f"{user}/public/{filename}"
    else:
        return f"{user}/private/{filename}"

def upload_to_storage(filename: str, data: bytes, path: str) -> bool:
    if not supabase:
        return False

    try:
        content_type = mimetypes.guess_type(filename)[0]

        if not content_type:
            content_type = "application/octet-stream"

        (supabase_admin or supabase).storage.from_(BUCKET_NAME).upload(
            path,
            data,
            file_options={
                "content-type": content_type
            }
        )

        print(f"[UPLOAD] Uploaded: {path}")
        return True

    except Exception as e:
        print(f"[STORAGE UPLOAD ERROR] {e}")
        return False

SIGNED_URL_EXPIRY_SECONDS = 300

def get_download_url(path: str, visibility: str = "public") -> Optional[str]:
    client = supabase_admin or supabase

    if not client:
        return None

    try:
        res = client.storage.from_(BUCKET_NAME).create_signed_url(
            path,
            SIGNED_URL_EXPIRY_SECONDS
        )

        if isinstance(res, dict):
            return (
                res.get("signedURL")
                or res.get("signedUrl")
                or res.get("signed_url")
            )

        return str(res)

    except Exception as e:
        print(f"[STORAGE URL ERROR] {e}")
        return None


def download_from_storage(path: str) -> Optional[bytes]:
    client = supabase_admin or supabase

    if not client:
        return None

    try:
        return client.storage.from_(BUCKET_NAME).download(path)

    except Exception as e:
        print(f"[STORAGE DOWNLOAD ERROR] {e}")
        return None


def delete_from_storage(path: str) -> bool:
    client = supabase_admin or supabase

    if not client:
        return False

    try:
        client.storage.from_(BUCKET_NAME).remove([path])
        print(f"[DELETE] Removed: {path}")
        return True

    except Exception as e:
        print(f"[STORAGE DELETE ERROR] {e}")
        return False

print(f"[STORAGE MODE] Supabase-only storage enabled (bucket: {BUCKET_NAME})")

def _read_json_file(path: str, fallback):
    try:
        if not os.path.exists(path):
            return fallback
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception as exc:
        print(f"[RUNTIME CONFIG] Failed reading {path}: {exc}")
        return fallback

def _write_json_file(path: str, data) -> bool:
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
        return True
    except Exception as exc:
        print(f"[RUNTIME CONFIG] Failed writing {path}: {exc}")
        return False

def _default_maintenance_state() -> dict:
    return {
        "enabled": bool(MAINTENANCE_MODE),
        "reason": "",
        "estimated_downtime": os.environ.get("MAINTENANCE_ESTIMATE", "A few minutes"),
        "updated_at": datetime.utcnow().isoformat(),
        "updated_by": "system"
    }

maintenance_state = _read_json_file(MAINTENANCE_FILE, _default_maintenance_state())

def is_maintenance_mode():
    return bool(get_maintenance_state().get("enabled"))

def get_maintenance_state() -> dict:
    global maintenance_state
    stored = _read_json_file(MAINTENANCE_FILE, maintenance_state or _default_maintenance_state())
    maintenance_state = {**_default_maintenance_state(), **(stored or {})}
    return maintenance_state

def set_maintenance_mode(value: bool, reason: str = "", updated_by: str = "admin", estimated_downtime: str = ""):
    global maintenance_state
    current = get_maintenance_state()
    maintenance_state = {
        **current,
        "enabled": bool(value),
        "reason": (reason or current.get("reason") or "").strip(),
        "estimated_downtime": (estimated_downtime or current.get("estimated_downtime") or "A few minutes").strip(),
        "updated_at": datetime.utcnow().isoformat(),
        "updated_by": updated_by or "admin"
    }
    _write_json_file(MAINTENANCE_FILE, maintenance_state)
    return maintenance_state

def is_admin(username: str) -> bool:
    user = get_user_from_db(username)
    return bool(user and normalize_role(user.get("role")) == "admin")

# Database functions
def get_user_from_db(username: str):
    if not supabase: return None
    try:
        res = supabase.table("users").select("*").eq("username", username).execute()
        return res.data[0] if res.data else None
    except: return None

def get_user_by_email(email: str):
    if not supabase: return None
    try:
        res = supabase.table("users").select("*").eq("email", email).execute()
        return res.data[0] if res.data else None
    except: return None

def create_user_db(username: str, password: str, email: str, phone: str):
    if not supabase: return None
    password_hash = hash_password(password)
    try:
        verify_token = secrets.token_urlsafe(32)
        payload = {
            "username": username,
            "email": email,
            "password_hash": password_hash,
            "password": password_hash,
            "phone": phone,
            "role": "user",
            "email_verified": False,
            "verify_token": verify_token,
            "created_at": datetime.now().isoformat()
        }
        res = supabase.table("users").insert(payload).execute()
        return res.data[0] if res.data else None
    except Exception as e:
        print(f"[USER CREATE] Full insert failed, retrying minimal schema: {e}")
        try:
            res = supabase.table("users").insert({
                "username": username,
                "email": email,
                "password_hash": password_hash,
                "created_at": datetime.now().isoformat()
            }).execute()
            return res.data[0] if res.data else None
        except Exception as e2:
            print(f"[USER CREATE ERROR] {e2}")
            return create_user_db_legacy(username, password, email, phone)

def get_user_id(username: str) -> str:
    user = get_user_from_db(username)
    return str(user.get("id") or "") if user else ""

def get_user_password_hash(user_data: dict) -> str:
    return (user_data or {}).get("password_hash") or (user_data or {}).get("password") or ""

def create_user_db_legacy(username: str, password: str, email: str, phone: str):
    if not supabase: return None
    try:
        verify_token = secrets.token_urlsafe(32)
        res = supabase.table("users").insert({
            "username": username, "password": hash_password(password),
            "email": email, "phone": phone, "role": "user",
            "email_verified": False, "verify_token": verify_token
        }).execute()
        return res.data[0] if res.data else None
    except: return None

def update_user_role(username: str, role: str):
    if not supabase: return False
    try:
        supabase.table("users").update({"role": role}).eq("username", username).execute()
        return True
    except: return False

def get_all_users():
    if not supabase: return []
    try:
        res = supabase.table("users").select("*").execute()
        return res.data or []
    except: return []

def get_file_metadata(filename: str):
    if not supabase: return None
    try:
        res = supabase.table("files").select("*").eq("filename", filename).execute()
        return res.data[0] if res.data else None
    except: return None

def save_file_metadata(filename: str, owner: str, size: int, original_name: str = "", visibility: str = "public", storage_path: str = ""):
    if not supabase: return False
    payload = {
        "filename": filename,
        "original_name": original_name or filename,
        "size": size,
        "owner": owner,
        "owner_id": get_user_id(owner),
        "visibility": visibility,
        "storage_path": storage_path or get_storage_path(filename, visibility, owner),
        "created_at": datetime.now().isoformat()
    }
    try:
        supabase.table("files").upsert(payload, on_conflict="filename").execute()
        return True
    except Exception as e:
        print(f"[FILE METADATA] owner_id insert failed, retrying legacy schema: {e}")
        try:
            payload.pop("owner_id", None)
            supabase.table("files").upsert(payload, on_conflict="filename").execute()
            return True
        except Exception as e2:
            print(f"[FILE METADATA ERROR] {e2}")
            return False

def get_user_files(owner: str):
    if not supabase: return []
    try:
        res = supabase.table("files").select("*").eq("owner", owner).execute()
        return res.data or []
    except: return []

def delete_file_metadata(filename: str):
    if not supabase: return False
    try:
        supabase.table("files").delete().eq("filename", filename).execute()
        return True
    except: return False

def create_share_link(filename: str, owner: str, expires_in_minutes: int, require_login: bool = False, allow_public: bool = True):
    client = supabase_admin or supabase
    if not client:
        return None

    try:
        token = secrets.token_urlsafe(32)
        now = datetime.utcnow()
        expires_at = now + timedelta(minutes=max(1, min(expires_in_minutes, 43200)))

        res = client.table("shared_links").insert({
            "share_token": token,
            "filename": filename,
            "owner": owner,
            "expires_at": expires_at.isoformat(),
            "require_login": bool(require_login),
            "allow_public": bool(allow_public),
            "revoked": False,
            "created_at": now.isoformat()
        }).execute()

        return res.data[0] if res.data else None
    except Exception as e:
        print(f"[SHARE CREATE ERROR] {e}")
        return None

def list_share_links(owner: str, filename: str = None):
    client = supabase_admin or supabase
    if not client:
        return []

    try:
        query = client.table("shared_links").select("*").eq("owner", owner).order("created_at", desc=True)
        if filename:
            query = query.eq("filename", filename)
        res = query.execute()
        return res.data or []
    except Exception as e:
        print(f"[SHARE LIST ERROR] {e}")
        return []

def get_share_link(share_token: str):
    client = supabase_admin or supabase
    if not client:
        return None

    try:
        res = client.table("shared_links").select("*").eq("share_token", share_token).execute()
        return res.data[0] if res.data else None
    except Exception as e:
        print(f"[SHARE GET ERROR] {e}")
        return None

def revoke_share_link(share_token: str, owner: str = None, admin: bool = False):
    client = supabase_admin or supabase
    if not client:
        return False

    try:
        query = client.table("shared_links").update({
            "revoked": True,
            "revoked_at": datetime.utcnow().isoformat()
        }).eq("share_token", share_token)

        if owner and not admin:
            query = query.eq("owner", owner)

        query.execute()
        return True
    except Exception as e:
        print(f"[SHARE REVOKE ERROR] {e}")
        return False

def is_share_expired(share: dict) -> bool:
    expires_at = share.get("expires_at")
    if not expires_at:
        return True

    try:
        expires_at = expires_at.replace("Z", "+00:00")
        parsed = datetime.fromisoformat(expires_at)
        if parsed.tzinfo:
            return parsed.timestamp() <= datetime.utcnow().timestamp()
        return parsed <= datetime.utcnow()
    except Exception:
        return True

def record_history(user: str, action: str, filename: str = "", size: int = 0):
    if not supabase: return
    try:
        supabase.table("history").insert({
            "user_name": user, "action": action, "file": filename, "size": size
        }).execute()
    except: pass

def get_history(limit: int = 100):
    if not supabase: return []
    try:
        res = supabase.table("history").select("*").order("created_at", desc=True).limit(limit).execute()
        return res.data or []
    except: return []

def get_stats():
    if not supabase: return {"users": 0, "files": 0, "storage": 0}
    try:
        users = supabase.table("users").select("*", count="exact").execute()
        files = supabase.table("files").select("*", count="exact").execute()
        storage = sum(f.get("size", 0) for f in (files.data or []))
        return {"users": users.count or 0, "files": files.count or 0, "storage": storage}
    except: return {"users": 0, "files": 0, "storage": 0}

def _table_export(table_name: str, limit: int = 5000) -> list:
    client = supabase_admin or supabase
    if not client:
        return []
    try:
        res = client.table(table_name).select("*").limit(limit).execute()
        return res.data or []
    except Exception as exc:
        print(f"[BACKUP] Table export skipped for {table_name}: {exc}")
        return []

def _storage_stats(files: list) -> dict:
    total_size = sum(int(item.get("size") or 0) for item in files)
    return {
        "file_count": len(files),
        "total_bytes": total_size,
        "bucket": BUCKET_NAME,
        "storage_mode": STORAGE_MODE
    }

def _load_backup_history() -> list:
    history = _read_json_file(BACKUP_HISTORY_FILE, [])
    return history if isinstance(history, list) else []

def _save_backup_history(history: list) -> None:
    _write_json_file(BACKUP_HISTORY_FILE, history[:100])

def get_backup_history(limit: int = 25) -> list:
    return _load_backup_history()[:limit]

def get_latest_backup() -> Optional[dict]:
    history = get_backup_history(1)
    return history[0] if history else None

def _record_backup_history(entry: dict) -> dict:
    history = _load_backup_history()
    normalized = {
        "id": entry.get("id") or secrets.token_hex(8),
        "timestamp": entry.get("timestamp") or datetime.utcnow().isoformat(),
        "status": entry.get("status") or "unknown",
        "filename": entry.get("filename") or "",
        "path": entry.get("path") or "",
        "storage_path": entry.get("storage_path") or "",
        "size": int(entry.get("size") or 0),
        "retry_count": int(entry.get("retry_count") or 0),
        "telegram": entry.get("telegram") or {},
        "error": entry.get("error") or "",
        "storage_stats": entry.get("storage_stats") or {}
    }
    history.insert(0, normalized)
    _save_backup_history(history)
    return normalized

def _telegram_upload(file_path: str, caption: str) -> dict:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip() or os.environ.get("TELEGRAM_BACKUP_CHAT_ID", "").strip()
    max_retries = int(os.environ.get("BACKUP_MAX_RETRIES", "3"))

    if not token or not chat_id:
        return {"configured": False, "sent": False, "retry_count": 0, "last_upload_time": None, "error": "Telegram credentials not configured"}

    url = f"https://api.telegram.org/bot{token}/sendDocument"
    boundary = f"----NexShareBackup{secrets.token_hex(12)}"
    filename = os.path.basename(file_path)

    with open(file_path, "rb") as handle:
        file_bytes = handle.read()

    fields = [
        ("chat_id", chat_id),
        ("caption", caption[:1024]),
    ]

    body = bytearray()
    for name, value in fields:
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8"))
    body.extend(f"--{boundary}\r\n".encode("utf-8"))
    body.extend(f'Content-Disposition: form-data; name="document"; filename="{filename}"\r\n'.encode("utf-8"))
    body.extend(b"Content-Type: application/zip\r\n\r\n")
    body.extend(file_bytes)
    body.extend(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    last_error = ""
    for attempt in range(max_retries + 1):
        try:
            request = urllib.request.Request(
                url,
                data=bytes(body),
                headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}
            )
            with urllib.request.urlopen(request, timeout=45) as response:
                ok = 200 <= response.status < 300
                return {
                    "configured": True,
                    "sent": ok,
                    "retry_count": attempt,
                    "last_upload_time": datetime.utcnow().isoformat(),
                    "error": "" if ok else f"Telegram returned HTTP {response.status}"
                }
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError) as exc:
            last_error = str(exc)
            print(f"[TELEGRAM BACKUP] Attempt {attempt + 1} failed: {last_error}")
            time.sleep(min(2 ** attempt, 8))

    return {
        "configured": True,
        "sent": False,
        "retry_count": max_retries,
        "last_upload_time": None,
        "error": last_error or "Telegram upload failed"
    }

# Backup function
def create_backup(triggered_by: str = "scheduler"):
    if not supabase:
        return _record_backup_history({
            "status": "failed",
            "error": "Supabase client is not configured",
            "retry_count": 0
        })
    try:
        timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
        filename = f"nexshare_backup_{timestamp}.zip"
        archive_path = os.path.join(BACKUP_DIR, filename)
        users = get_all_users()
        files = _table_export("files")
        history = get_history(5000)
        shares = _table_export("shared_links")
        backup_data = {
            "timestamp": datetime.utcnow().isoformat(),
            "triggered_by": triggered_by,
            "users": users,
            "files": files,
            "logs": history,
            "shares": shares,
            "activity_history": history,
            "settings": {
                "maintenance": get_maintenance_state(),
                "storage_mode": STORAGE_MODE,
                "bucket": BUCKET_NAME,
                "max_file_size": MAX_FILE_SIZE,
                "max_user_storage": MAX_USER_STORAGE
            },
            "supabase_export_metadata": {
                "url_configured": bool(SUPABASE_URL),
                "admin_client": bool(supabase_admin),
                "tables": ["users", "files", "history", "shared_links"],
                "created_at": datetime.utcnow().isoformat()
            },
            "storage_stats": _storage_stats(files)
        }

        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("manifest.json", json.dumps({
                "timestamp": backup_data["timestamp"],
                "triggered_by": triggered_by,
                "storage_stats": backup_data["storage_stats"],
                "tables": backup_data["supabase_export_metadata"]["tables"]
            }, indent=2))
            for key in ["users", "files", "logs", "shares", "activity_history", "settings", "supabase_export_metadata"]:
                archive.writestr(f"{key}.json", json.dumps(backup_data[key], indent=2, default=str))

        backup_size = os.path.getsize(archive_path)
        storage_path = f"backups/{filename}"
        with open(archive_path, "rb") as handle:
            (supabase_admin or supabase).storage.from_(BUCKET_NAME).upload(
                storage_path,
                handle.read(),
                file_options={"content-type": "application/zip"}
            )

        caption = (
            f"NexShare backup {timestamp}\n"
            f"Status: OK\n"
            f"Size: {backup_size} bytes\n"
            f"Files: {backup_data['storage_stats']['file_count']}\n"
            f"Storage: {backup_data['storage_stats']['total_bytes']} bytes\n"
            f"Server: {STORAGE_MODE}/{BUCKET_NAME}"
        )
        telegram = _telegram_upload(archive_path, caption)
        status = "success" if telegram.get("sent") or not telegram.get("configured") else "partial"
        entry = _record_backup_history({
            "status": status,
            "filename": filename,
            "path": archive_path,
            "storage_path": storage_path,
            "size": backup_size,
            "retry_count": telegram.get("retry_count", 0),
            "telegram": telegram,
            "storage_stats": backup_data["storage_stats"]
        })
        record_history(triggered_by, f"backup_{status}", filename, backup_size)
        print(f"[BACKUP] Created: {storage_path} ({backup_size} bytes)")
        return entry
    except Exception as e:
        print(f"[BACKUP] Failed: {e}")
        record_history(triggered_by, "backup_failed", str(e))
        return _record_backup_history({"status": "failed", "error": str(e)})

# Start backup scheduler
import threading
def start_backup_scheduler():
    if os.environ.get("BACKUP_ENABLED", "true").lower() == "true":
        def run():
            while True:
                time.sleep(BACKUP_INTERVAL)
                create_backup("scheduler")
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        print("[BACKUP] Scheduler started")

start_backup_scheduler()
