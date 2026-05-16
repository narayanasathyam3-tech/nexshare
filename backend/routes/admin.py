import logging
import secrets
from fastapi import APIRouter, HTTPException, Depends, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from core import is_maintenance_mode, set_maintenance_mode

load_dotenv()

logger = logging.getLogger("nexshare_api")
router = APIRouter()

security = HTTPBearer(auto_error=False)

from core import (
    get_session_user, get_all_users, get_user_from_db, update_user_role,
    is_admin, get_stats, get_history, get_online_users,
    get_user_files, record_history, STORAGE_MODE,
    supabase, supabase_admin, get_file_metadata, is_share_expired,
    MAX_FILE_SIZE, MAX_USER_STORAGE, BUCKET_NAME, create_backup,
    is_maintenance_mode, get_maintenance_state, get_backup_history, get_latest_backup,
    hash_password, get_session_context, normalize_role
)

def _admin_auth_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={
            "success": False,
            "error": code,
            "message": message
        }
    )

def require_admin(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    if not credentials or not credentials.credentials:
        logger.warning("[ADMIN AUTH] missing token")
        raise _admin_auth_error(401, "missing_token", "Missing bearer token")

    context, reason = get_session_context(credentials.credentials)
    if not context:
        status = 401
        message = "Invalid or expired token" if reason != "expired_token" else "Token expired"
        logger.warning(f"[ADMIN AUTH] {reason}")
        raise _admin_auth_error(status, reason, message)

    username = context.get("username", "")
    role = normalize_role(context.get("role"))
    if role != "admin":
        logger.warning(f"[ADMIN AUTH] non-admin role username={username} role={role}")
        raise _admin_auth_error(403, "non_admin_role", "Admin access required")

    logger.info(f"[ADMIN AUTH] authorized username={username} role={role} source={context.get('source')}")
    return username

@router.get("")
async def admin_panel(user: str = Depends(require_admin)):
    """Admin dashboard"""
    stats = get_stats()
    history = get_history(50)
    online = get_online_users()
    
    return JSONResponse(content={
        "stats": stats,
        "recent_activity": history,
        "online_users": online
    })

@router.get("/users")
async def admin_users(user: str = Depends(require_admin)):
    """List all users"""
    users = get_all_users()
    return JSONResponse(content={
        "users": [
            {
                "username": u.get("username"),
                "email": u.get("email"),
                "role": u.get("role"),
                "files": len(get_user_files(u.get("username"))),
                "created_at": u.get("created_at")
            }
            for u in users
        ]
    })

@router.post("/promote")
async def promote_user(username: str, user: str = Depends(require_admin)):
    """Promote user to admin"""
    if update_user_role(username, "admin"):
        record_history(username, "promoted_to_admin")
        return JSONResponse(content={"success": True, "message": f"{username} is now admin"})
    
    raise HTTPException(status_code=500, detail="Failed to promote user")

@router.post("/demote")
async def demote_user(username: str, user: str = Depends(require_admin)):
    """Demote admin to user"""
    if update_user_role(username, "user"):
        record_history(username, "demoted_to_user")
        return JSONResponse(content={"success": True, "message": f"{username} is now user"})
    
    raise HTTPException(status_code=500, detail="Failed to demote user")

@router.post("/users/{username}/reset-password")
async def reset_user_password(username: str, user: str = Depends(require_admin)):
    """Generate a temporary password for a user"""
    if not get_user_from_db(username):
        raise HTTPException(status_code=404, detail="User not found")

    temporary_password = f"Nex-{secrets.token_urlsafe(9)}"
    password_hash = hash_password(temporary_password)
    try:
        client = supabase_admin or supabase
        client.table("users").update({
            "password_hash": password_hash,
            "password": password_hash
        }).eq("username", username).execute()
        record_history(user, "admin_reset_password", username)
        return JSONResponse(content={"success": True, "temporary_password": temporary_password})
    except Exception as exc:
        logger.error(f"[ADMIN RESET PASSWORD] Failed for {username}: {exc}")
        raise HTTPException(status_code=500, detail="Failed to reset password")

@router.delete("/users/{username}")
async def delete_user(username: str, user: str = Depends(require_admin)):
    """Delete a user account"""
    if username == user:
        raise HTTPException(status_code=400, detail="Admins cannot delete their own active account")
    if not get_user_from_db(username):
        raise HTTPException(status_code=404, detail="User not found")

    try:
        client = supabase_admin or supabase
        client.table("users").delete().eq("username", username).execute()
        record_history(user, "admin_delete_user", username)
        return JSONResponse(content={"success": True})
    except Exception as exc:
        logger.error(f"[ADMIN DELETE USER] Failed for {username}: {exc}")
        raise HTTPException(status_code=500, detail="Failed to delete user")

@router.get("/history")
async def admin_history(limit: int = 100, user: str = Depends(require_admin)):
    """Get activity history"""
    history = get_history(limit)
    return JSONResponse(content={"history": history})

@router.get("/stats")
async def admin_stats(user: str = Depends(require_admin)):
    """Get system statistics"""
    stats = get_stats()
    online = get_online_users()
    
    return JSONResponse(content={
        "stats": stats,
        "online_users": online
    })

@router.get("/online")
async def admin_online(user: str = Depends(require_admin)):
    """Get online users"""
    users = get_online_users()
    return JSONResponse(content={"online": users})

@router.get("/system")
async def admin_system(user: str = Depends(require_admin)):
    """Get admin system controls and service status"""
    return JSONResponse(content={
        "maintenance": is_maintenance_mode(),
        "maintenance_state": get_maintenance_state(),
        "latest_backup": get_latest_backup(),
        "storage_mode": STORAGE_MODE,
        "bucket": BUCKET_NAME,
        "max_file_size": MAX_FILE_SIZE,
        "max_user_storage": MAX_USER_STORAGE,
        "allowed_upload_constraints": {
            "blocked_extensions": ["exe", "bat", "cmd", "com", "msi", "ps1", "sh", "jar", "scr", "vbs", "js", "html", "php"],
            "storage_backend": STORAGE_MODE,
        },
        "services": {
            "server": True,
            "file_server": True,
            "database": bool(supabase),
            "backup_channel": bool(supabase_admin or supabase),
            "google_drive": False,
            "storage": bool(supabase_admin or supabase),
        }
    })

@router.post("/limits")
async def admin_limits(max_upload_size: int = MAX_FILE_SIZE, user_storage_quota: int = MAX_USER_STORAGE, user: str = Depends(require_admin)):
    """Acknowledge storage limit controls without mutating runtime settings"""
    record_history(user, "limits_reviewed")
    return JSONResponse(content={
        "success": True,
        "message": "Limits received. Persisting runtime limits requires backend configuration changes.",
        "max_upload_size": max_upload_size,
        "user_storage_quota": user_storage_quota
    })

@router.get("/backups")
async def admin_backups(user: str = Depends(require_admin)):
    """List recent backup archives and upload status"""
    return JSONResponse(content={
        "backups": get_backup_history(50),
        "latest": get_latest_backup()
    })

@router.post("/backup")
async def admin_backup(user: str = Depends(require_admin)):
    """Trigger a backend backup run"""
    result = create_backup(user)
    success = result.get("status") in {"success", "partial"}
    return JSONResponse(content={"success": bool(success), "backup": result})

@router.get("/shares")
async def admin_shares(request: Request, user: str = Depends(require_admin)):
    """List all share links for admin management"""
    client = supabase_admin or supabase
    if not client:
        return JSONResponse(content={"shares": []})

    try:
        res = client.table("shared_links").select("*").order("created_at", desc=True).execute()
        shares = []
        base_url = str(request.base_url).rstrip("/")

        for share in res.data or []:
            metadata = get_file_metadata(share.get("filename")) or {}
            token = share.get("share_token")
            shares.append({
                "share_token": token,
                "filename": share.get("filename"),
                "original_name": metadata.get("original_name") or share.get("filename"),
                "owner": share.get("owner"),
                "created_at": share.get("created_at"),
                "expires_at": share.get("expires_at"),
                "expired": is_share_expired(share),
                "revoked": _share_flag(share.get("revoked")),
                "require_login": _share_flag(share.get("require_login")),
                "allow_public": _share_flag(share.get("allow_public")),
                "preview_url": f"{base_url}/api/share/{token}/preview",
                "download_url": f"{base_url}/api/share/{token}/download",
                "share_url": f"{base_url}/api/share/{token}/preview",
            })

        return JSONResponse(content={"shares": shares})
    except Exception as exc:
        logger.error(f"[ADMIN SHARES] Failed to load shares: {exc}")
        return JSONResponse(content={"shares": []})

@router.post("/maintenance")
async def toggle_maintenance(mode: bool, reason: str = "", estimated_downtime: str = "", user: str = Depends(require_admin)):
    """Toggle maintenance mode"""

    from core import set_maintenance_mode

    state = set_maintenance_mode(mode, reason=reason, updated_by=user, estimated_downtime=estimated_downtime)
    record_history(user, "maintenance_enabled" if mode else "maintenance_disabled", reason)

    logger.info(f"[MAINTENANCE] Mode: {mode}")

    return JSONResponse(content={
        "success": True,
        "maintenance": mode,
        "maintenance_state": state
    })

def _share_flag(value) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.lower() in {"1", "true", "yes", "on"}
    return bool(value)
