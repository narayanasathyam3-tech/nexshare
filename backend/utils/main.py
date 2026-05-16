import logging
import os
from datetime import datetime
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from core import is_maintenance_mode
from fastapi.responses import JSONResponse

load_dotenv()

from utils.settings import STORAGE_MODE, PORT, HOST, BUCKET_NAME

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("nexshare_api")

app = FastAPI(title="NexShare API", version="4.0")

@app.middleware("http")
async def maintenance_middleware(request, call_next):

    if is_maintenance_mode():

        if not request.url.path.startswith("/api/admin"):

            return JSONResponse(
                status_code=503,
                content={
                    "success": False,
                    "message": "Server under maintenance"
                }
            )

    return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
    ],
    allow_origin_regex=r"https?://(([a-zA-Z0-9.-]+\.trycloudflare\.com)|([a-zA-Z0-9.-]+\.local)|(10\.\d{1,3}\.\d{1,3}\.\d{1,3})|(172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})|(192\.168\.\d{1,3}\.\d{1,3}))(:\d{1,5})?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from routes.auth import router as auth_router
from routes.files import router as files_router
from routes.admin import router as admin_router
from core import (
    supabase, supabase_admin, sessions, online_users,
    create_session, get_session_user, destroy_session,
    hash_password, verify_password, sanitize_username,
    is_strong_password, record_login_attempt, check_rate_limit,
    set_user_online, set_user_offline, get_online_users,
    is_admin, get_all_users, get_user_from_db, get_user_by_email,
    create_user_db, update_user_role, get_file_metadata,
    save_file_metadata, get_user_files, delete_file_metadata,
    record_history, get_history, get_stats, STORAGE_MODE,
    MAX_FILE_SIZE, BUCKET_NAME
)
from utils.settings import ALLOWED_EXTENSIONS

app.include_router(auth_router, prefix="/api", tags=["auth"])
app.include_router(files_router, prefix="/api/files", tags=["files"])
app.include_router(admin_router, prefix="/api/admin", tags=["admin"])

@app.get("/")
async def root():
    return {"message": "NexShare API", "version": "4.0", "mode": STORAGE_MODE, "bucket": BUCKET_NAME}

@app.get("/api/health")
async def health():
    db_status = "OK" if supabase else "ERROR"
    return JSONResponse(content={
        "status": "ok",
        "timestamp": datetime.now().isoformat(),
        "database": db_status
    })

@app.get("/api/mode")
async def get_mode():
    return JSONResponse(content={
        "mode": STORAGE_MODE,
        "label": f"Supabase Storage (bucket: {BUCKET_NAME})",
        "bucket": BUCKET_NAME
    })

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", PORT))
    host = os.getenv("HOST", HOST) or "0.0.0.0"
    logger.info(f"[SERVER] Starting NexShare API on {host}:{port}. For LAN/mobile use: uvicorn main:app --host 0.0.0.0 --port {port}")
    uvicorn.run(app, host=host, port=port)
