import logging
from datetime import datetime
from fastapi import APIRouter, HTTPException, UploadFile, File, Depends, Form
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

logger = logging.getLogger("nexshare_api")
router = APIRouter()

security = HTTPBearer()

from core import (
    supabase, get_session_user, safe_filename, generate_unique_storage_filename, allowed_extension,
    get_storage_path, upload_to_storage,
    get_download_url, delete_from_storage,
    save_file_metadata, get_file_metadata, delete_file_metadata,
    record_history, is_admin, MAX_FILE_SIZE
)
from utils.settings import ALLOWED_EXTENSIONS

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    token = credentials.credentials
    
    print(f"[AUTH] TOKEN RECEIVED: {token[:30]}...")
    logger.info(f"[AUTH] Token received")
    
    user = get_session_user(token)
    
    if not user:
        print(f"[AUTH] Invalid token")
        logger.warning(f"[AUTH] Invalid token")
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    
    print(f"[AUTH] User authenticated: {user}")
    logger.info(f"[AUTH] User: {user}")
    return user

@router.get("")
async def list_files(user: str = Depends(get_current_user)):
    admin = is_admin(user)
    select_fields = "filename", "original_name", "size", "owner", "visibility", "created_at", "storage_path"
    
    try:
        if not supabase:
            return JSONResponse(content={"files": []})
        
        res = supabase.table("files").select(*select_fields).eq("visibility", "public").order("created_at", desc=True).execute()
        files = res.data or []
        
        if not admin:
            res = supabase.table("files").select(*select_fields).eq("visibility", "private").eq("owner", user).order("created_at", desc=True).execute()
            files.extend(res.data or [])
        else:
            res = supabase.table("files").select(*select_fields).order("created_at", desc=True).execute()
            files = res.data or []
        
        signed_files = []

        for f in files:
            visibility = f.get("visibility", "public")
            storage_path = f.get("storage_path") or get_storage_path(f["filename"], visibility, f.get("owner"))
            signed_url = get_download_url(storage_path, visibility)

            signed_files.append({
                "filename": f.get("filename"),
                "original_name": f.get("original_name") or f.get("filename"),
                "size": f.get("size", 0),
                "owner": f.get("owner"),
                "visibility": visibility,
                "created_at": f.get("created_at"),
                "preview_url": signed_url,
                "download_url": signed_url
            })
        
        logger.info(f"[LIST] User: {user}, Found {len(signed_files)} files")
        return JSONResponse(content={"files": signed_files})
    except Exception as e:
        logger.error(f"[LIST ERROR] {e}")
        return JSONResponse(content={"files": []})

@router.get("/{filename}")
async def download_file(filename: str, user: str = Depends(get_current_user)):
    admin = is_admin(user)
    filename = safe_filename(filename)

    if not filename or '..' in filename or filename.startswith('/'):
        raise HTTPException(status_code=400, detail="Invalid filename")

    metadata = get_file_metadata(filename)

    if not metadata:
        raise HTTPException(status_code=404, detail="File not found")

    visibility = metadata.get("visibility", "public")
    owner = metadata.get("owner")

    if visibility == "private" and not admin and owner != user:
        raise HTTPException(status_code=403, detail="Access denied")

    storage_path = metadata.get("storage_path") or get_storage_path(
        filename,
        visibility,
        owner
    )

    download_url = get_download_url(storage_path, visibility)

    if not download_url:
        raise HTTPException(status_code=500, detail="Failed to generate download link")

    record_history(user, "download", filename)

    original_name = metadata.get("original_name") or filename

    response = RedirectResponse(url=download_url)

    response.headers["Content-Disposition"] = f'attachment; filename="{original_name}"'

    return response

@router.get("/preview/{filename}")
async def preview_file(filename: str, user: str = Depends(get_current_user)):
    admin = is_admin(user)
    filename = safe_filename(filename)

    if not filename or '..' in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")

    metadata = get_file_metadata(filename)

    if not metadata:
        raise HTTPException(status_code=404, detail="File not found")

    visibility = metadata.get("visibility", "public")
    owner = metadata.get("owner")

    if visibility == "private" and not admin and owner != user:
        raise HTTPException(status_code=403, detail="Access denied")

    storage_path = metadata.get("storage_path") or get_storage_path(
        filename,
        visibility,
        owner
    )

    download_url = get_download_url(storage_path, visibility)

    if not download_url:
        raise HTTPException(status_code=500, detail="Failed to generate preview link")

    record_history(user, "preview", filename)

    return RedirectResponse(url=download_url)

@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    visibility: str = Form(default="public"),
    user: str = Depends(get_current_user)
):
    if visibility not in ["public", "private"]:
        visibility = "public"
    
    try:
        original = safe_filename(file.filename)
        
        if not original:
            raise HTTPException(status_code=400, detail="Invalid filename")
        
        if not allowed_extension(original):
            raise HTTPException(
                status_code=400,
                detail=f"File type not allowed. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
            )
        
        content = await file.read()
        
        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail=f"File exceeds {MAX_FILE_SIZE // (1024*1024)}MB")

        filename = generate_unique_storage_filename(original)

        if not filename or not allowed_extension(filename):
            raise HTTPException(
                status_code=400,
                detail=f"File type not allowed. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
            )
        
        storage_path = get_storage_path(filename, visibility, user)
        
        success = upload_to_storage(filename, content, storage_path)
        
        if not success:
            raise HTTPException(status_code=500, detail="Failed to upload file to storage")
        
        save_file_metadata(filename, user, len(content), original, visibility, storage_path)
        record_history(user, "upload", filename, len(content))
        
        logger.info(f"[UPLOAD] User: {user}, File: {filename}, Visibility: {visibility}, Path: {storage_path}")
        
        signed_url = get_download_url(storage_path, visibility)
        
        return JSONResponse(content={
            "success": True,
            "filename": filename,
            "original": original,
            "visibility": visibility,
            "size": len(content),
            "storage_path": storage_path,
            "preview_url": signed_url,
            "download_url": signed_url
        })
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[UPLOAD ERROR] {e}")
        raise HTTPException(status_code=500, detail="Upload failed")

@router.delete("/{filename}")
async def delete_file(filename: str, user: str = Depends(get_current_user)):
    admin = is_admin(user)
    filename = safe_filename(filename)
    
    if not filename or '..' in filename or filename.startswith('/'):
        raise HTTPException(status_code=400, detail="Invalid filename")
    
    metadata = get_file_metadata(filename)
    
    if not metadata:
        raise HTTPException(status_code=404, detail="File not found")
    
    visibility = metadata.get("visibility", "public")
    owner = metadata.get("owner")
    
    if not admin and owner != user:
        raise HTTPException(status_code=403, detail="Access denied")
    
    storage_path = metadata.get("storage_path") or get_storage_path(filename, visibility, owner)
    
    logger.info(f"[DELETE] User: {user}, File: {filename}, Path: {storage_path}")
    
    delete_from_storage(storage_path)
    delete_file_metadata(filename)
    record_history(user, "delete", filename)
    
    return JSONResponse(content={"success": True, "message": "File deleted"})

@router.put("/{filename}/rename")
async def rename_file(filename: str, new_name: str, user: str = Depends(get_current_user)):
    admin = is_admin(user)

    filename = safe_filename(filename)
    new_name = safe_filename(new_name)

    if not filename or not new_name:
        raise HTTPException(status_code=400, detail="Invalid filename")

    old_ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    new_ext = new_name.rsplit(".", 1)[-1].lower() if "." in new_name else ""

    if old_ext != new_ext:
        raise HTTPException(
            status_code=400,
            detail="File extension cannot be changed"
        )

    metadata = get_file_metadata(filename)

    if not metadata:
        raise HTTPException(status_code=404, detail="File not found")

    visibility = metadata.get("visibility", "public")
    owner = metadata.get("owner")

    if not admin and owner != user:
        raise HTTPException(status_code=403, detail="Access denied")

    if not supabase:
        raise HTTPException(status_code=500, detail="Database unavailable")

    try:
        supabase.table("files").update({
            "original_name": new_name
        }).eq("filename", filename).execute()

        record_history(user, "rename", f"{filename} -> {new_name}")

        return JSONResponse(content={
            "success": True,
            "filename": filename,
            "original_name": new_name
        })

    except Exception as e:
        logger.error(f"[RENAME ERROR] {e}")
        raise HTTPException(status_code=500, detail="Rename failed")
