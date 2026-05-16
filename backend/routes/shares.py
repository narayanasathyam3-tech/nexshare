import logging
import mimetypes
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from core import (
    create_share_link,
    get_download_url,
    get_file_metadata,
    get_session_user,
    get_share_link,
    get_storage_path,
    is_admin,
    is_share_expired,
    list_share_links,
    record_history,
    revoke_share_link,
)

logger = logging.getLogger("nexshare_api")
router = APIRouter()
public_router = APIRouter()

security = HTTPBearer()
optional_security = HTTPBearer(auto_error=False)


class ShareCreateRequest(BaseModel):
    filename: str
    expires_in_minutes: int = 60
    require_login: bool = False
    allow_public: bool = True


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    user = get_session_user(credentials.credentials)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user


def get_optional_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(optional_security),
) -> Optional[str]:
    if credentials and credentials.credentials:
        user = get_session_user(credentials.credentials)
        if user:
            return user

    session_token = request.cookies.get("session")
    return get_session_user(session_token) if session_token else None


def build_share_response(request: Request, share: dict, metadata: dict = None) -> dict:
    token = share.get("share_token")
    base_url = str(request.base_url).rstrip("/")
    preview_url = f"{base_url}/api/share/{token}/preview"
    download_url = f"{base_url}/api/share/{token}/download"
    expired = is_share_expired(share)

    return {
        "share_token": token,
        "filename": share.get("filename"),
        "original_name": (metadata or {}).get("original_name") or share.get("filename"),
        "owner": share.get("owner"),
        "created_at": share.get("created_at"),
        "expires_at": share.get("expires_at"),
        "expired": expired,
        "revoked": share_flag(share.get("revoked")),
        "require_login": share_flag(share.get("require_login")),
        "allow_public": share_flag(share.get("allow_public")),
        "preview_url": preview_url,
        "download_url": download_url,
        "share_url": preview_url,
    }


def get_file_type(filename: str) -> str:
    content_type = mimetypes.guess_type(filename or "")[0] or "application/octet-stream"
    if content_type.startswith("image/"):
        return "image"
    if content_type == "application/pdf":
        return "pdf"
    if content_type.startswith("video/"):
        return "video"
    if content_type.startswith("audio/"):
        return "audio"
    return "file"


def share_flag(value) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"true", "1", "yes", "on"}
    return bool(value)


def build_share_info(
    request: Request,
    share_token: str,
    access_state: str,
    share: dict = None,
    metadata: dict = None,
    include_urls: bool = False,
) -> dict:
    base_url = str(request.base_url).rstrip("/")
    filename = (metadata or {}).get("original_name") or (share or {}).get("filename")

    info = {
        "filename": filename,
        "owner": (share or {}).get("owner"),
        "expires_at": (share or {}).get("expires_at"),
        "file_type": get_file_type(filename or ""),
        "preview_url": None,
        "download_url": None,
        "access_state": access_state,
    }

    if include_urls:
        info["preview_url"] = f"{base_url}/api/share/{share_token}/preview"
        info["download_url"] = f"{base_url}/api/share/{share_token}/download"

    return info


def validate_share_access(share_token: str, user: Optional[str]) -> tuple[dict, dict]:
    share = get_share_link(share_token)
    if not share or share_flag(share.get("revoked")):
        raise HTTPException(status_code=404, detail="Share link not found")

    if is_share_expired(share):
        raise HTTPException(status_code=410, detail="Share link has expired")

    if (share_flag(share.get("require_login")) or not share_flag(share.get("allow_public"))) and not user:
        raise HTTPException(status_code=401, detail="Login required to access this share")

    metadata = get_file_metadata(share.get("filename"))
    if not metadata:
        raise HTTPException(status_code=404, detail="Shared file not found")

    return share, metadata


@router.post("")
async def create_share(data: ShareCreateRequest, request: Request, user: str = Depends(get_current_user)):
    metadata = get_file_metadata(data.filename)
    if not metadata:
        raise HTTPException(status_code=404, detail="File not found")

    if metadata.get("owner") != user and not is_admin(user):
        raise HTTPException(status_code=403, detail="Only the owner or an admin can share this file")

    if data.expires_in_minutes < 1 or data.expires_in_minutes > 43200:
        raise HTTPException(status_code=400, detail="Expiry must be between 1 minute and 30 days")

    allow_public = bool(data.allow_public) and not bool(data.require_login)
    share = create_share_link(
        filename=data.filename,
        owner=user,
        expires_in_minutes=data.expires_in_minutes,
        require_login=data.require_login,
        allow_public=allow_public,
    )

    if not share:
        raise HTTPException(status_code=500, detail="Failed to create share link")

    record_history(user, "share_create", data.filename)
    logger.info(f"[SHARE CREATE] User: {user}, File: {data.filename}")
    return JSONResponse(content={"success": True, "share": build_share_response(request, share, metadata)})


@router.get("")
async def list_shares(request: Request, filename: Optional[str] = None, user: str = Depends(get_current_user)):
    shares = list_share_links(user, filename)
    enriched = []

    for share in shares:
        metadata = get_file_metadata(share.get("filename")) or {}
        enriched.append(build_share_response(request, share, metadata))

    return JSONResponse(content={"shares": enriched})


@router.delete("/{share_token}")
async def revoke_share(share_token: str, user: str = Depends(get_current_user)):
    share = get_share_link(share_token)
    if not share:
        raise HTTPException(status_code=404, detail="Share link not found")

    admin = is_admin(user)
    if share.get("owner") != user and not admin:
        raise HTTPException(status_code=403, detail="Only the owner or an admin can revoke this share")

    if not revoke_share_link(share_token, owner=user, admin=admin):
        raise HTTPException(status_code=500, detail="Failed to revoke share link")

    record_history(user, "share_revoke", share.get("filename", ""))
    return JSONResponse(content={"success": True, "message": "Share link revoked"})


@public_router.get("/{share_token}/info")
async def get_shared_file_info(
    share_token: str,
    request: Request,
    user: Optional[str] = Depends(get_optional_user),
):
    logger.info(f"[SHARE INFO] Step 1: looking up token {share_token}")
    share = get_share_link(share_token)
    if not share:
        logger.info(f"[SHARE INFO] Token: {share_token}, State: invalid")
        return JSONResponse(content=build_share_info(request, share_token, "invalid"))

    filename = share.get("filename")
    metadata = None
    requires_login = share_flag(share.get("require_login"))
    allows_public = share_flag(share.get("allow_public"))
    revoked = share_flag(share.get("revoked"))

    logger.info(
        f"[SHARE INFO] Step 2: token found. File: {filename}, "
        f"revoked={revoked}, require_login={requires_login}, allow_public={allows_public}, "
        f"user={'authenticated' if user else 'anonymous'}"
    )

    if revoked:
        logger.info(f"[SHARE INFO] Token: {share_token}, File: {filename}, State: revoked")
        return JSONResponse(content=build_share_info(request, share_token, "revoked", share, metadata))

    logger.info(f"[SHARE INFO] Step 3: checking expiry for token {share_token}")
    if is_share_expired(share):
        logger.info(f"[SHARE INFO] Token: {share_token}, File: {filename}, State: expired")
        return JSONResponse(content=build_share_info(request, share_token, "expired", share, metadata))

    logger.info(f"[SHARE INFO] Step 4: checking authentication policy before metadata lookup for token {share_token}")
    if (requires_login or not allows_public) and not user:
        logger.info(f"[SHARE INFO] Token: {share_token}, File: {filename}, State: login_required")
        return JSONResponse(content=build_share_info(request, share_token, "login_required", share, metadata))

    logger.info(f"[SHARE INFO] Step 5: authentication passed; loading metadata for token {share_token}, file {filename}")
    try:
        metadata = get_file_metadata(filename)
    except Exception as e:
        logger.error(f"[SHARE INFO] Metadata lookup failed. Token: {share_token}, File: {filename}, Error: {e}")
        metadata = None

    if not metadata:
        logger.warning(f"[SHARE INFO] Token: {share_token}, File: {filename}, State: file_unavailable")
        return JSONResponse(content=build_share_info(request, share_token, "file_unavailable", share))

    logger.info(f"[SHARE INFO] Token: {share_token}, File: {filename}, User: {user or 'public'}, State: accessible")
    return JSONResponse(content=build_share_info(
        request,
        share_token,
        "accessible",
        share,
        metadata,
        include_urls=True
    ))


@public_router.get("/{share_token}/preview")
async def preview_shared_file(
    share_token: str,
    request: Request,
    user: Optional[str] = Depends(get_optional_user),
):
    share, metadata = validate_share_access(share_token, user)
    storage_path = metadata.get("storage_path") or get_storage_path(
        metadata["filename"],
        metadata.get("visibility", "private"),
        metadata.get("owner"),
    )
    signed_url = get_download_url(storage_path, metadata.get("visibility", "private"))
    if not signed_url:
        raise HTTPException(status_code=500, detail="Failed to generate signed preview URL")

    record_history(user or "public_share", "share_preview", metadata.get("filename", ""))
    return RedirectResponse(url=signed_url)


@public_router.get("/{share_token}/download")
async def download_shared_file(
    share_token: str,
    request: Request,
    user: Optional[str] = Depends(get_optional_user),
):
    share, metadata = validate_share_access(share_token, user)
    storage_path = metadata.get("storage_path") or get_storage_path(
        metadata["filename"],
        metadata.get("visibility", "private"),
        metadata.get("owner"),
    )
    signed_url = get_download_url(storage_path, metadata.get("visibility", "private"))
    if not signed_url:
        raise HTTPException(status_code=500, detail="Failed to generate signed download URL")

    record_history(user or "public_share", "share_download", metadata.get("filename", ""))
    response = RedirectResponse(url=signed_url)
    response.headers["Content-Disposition"] = f'attachment; filename="{metadata.get("original_name") or metadata.get("filename")}"'
    return response
