import logging
import os
from datetime import datetime
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer
from fastapi.openapi.utils import get_openapi
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("nexshare_api")

from utils.settings import STORAGE_MODE, PORT, HOST, ALLOWED_EXTENSIONS

security = HTTPBearer()

app = FastAPI(title="NexShare API", version="4.0")

DEFAULT_CORS_ORIGINS = [
    "http://127.0.0.1:5500",
    "http://localhost:5500",
]

ALLOWED_CORS_ORIGINS = [
    origin.strip()
    for origin in ",".join([",".join(DEFAULT_CORS_ORIGINS), os.getenv("ALLOWED_CORS_ORIGINS", "")]).split(",")
    if origin.strip()
]
ALLOWED_CORS_REGEX = os.getenv(
    "ALLOWED_CORS_REGEX",
    r"https?://(([a-zA-Z0-9.-]+\.trycloudflare\.com)|([a-zA-Z0-9.-]+\.local)|(10\.\d{1,3}\.\d{1,3}\.\d{1,3})|(172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})|(192\.168\.\d{1,3}\.\d{1,3}))(:\d{1,5})?"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_origin_regex=ALLOWED_CORS_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

logger.info(f"[CORS] Allowed origins: {', '.join(ALLOWED_CORS_ORIGINS) or 'env none'}; regex={ALLOWED_CORS_REGEX}")

@app.middleware("http")
async def cors_diagnostics(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin:
        logger.info(f"[CORS] request origin={origin} path={request.url.path}")
    response = await call_next(request)
    if origin:
        logger.info(
            f"[CORS] response origin={origin} path={request.url.path} "
            f"allow_origin={response.headers.get('access-control-allow-origin')} status={response.status_code}"
        )
    return response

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

from routes.auth import router as auth_router
from routes.files import router as files_router
from routes.admin import router as admin_router
from routes.shares import router as shares_router, public_router as public_share_router

MAINTENANCE_EXCLUDED_PREFIXES = (
    "/api/login",
    "/api/register",
    "/api/verify",
    "/api/admin",
    "/api/health",
    "/api/mode",
    "/api/maintenance",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/static",
    "/assets",
)

@app.middleware("http")
async def maintenance_gate(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api") or path.startswith(MAINTENANCE_EXCLUDED_PREFIXES):
        return await call_next(request)

    from core import get_maintenance_state, get_session_context

    state = get_maintenance_state()
    if not state.get("enabled"):
        return await call_next(request)

    token = ""
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    context, _reason = get_session_context(token)
    if context and context.get("role") == "admin":
        return await call_next(request)

    return JSONResponse(
        status_code=503,
        content={
            "success": False,
            "error": "maintenance_mode",
            "message": "NexShare is temporarily in maintenance mode.",
            "maintenance": state
        },
        headers={"Retry-After": "60"}
    )

app.include_router(auth_router, prefix="/api", tags=["auth"])
app.include_router(files_router, prefix="/api/files", tags=["files"])
app.include_router(admin_router, prefix="/api/admin", tags=["admin"])
app.include_router(shares_router, prefix="/api/shares", tags=["shares"])
app.include_router(public_share_router, prefix="/api/share", tags=["shared-access"])

@app.get("/")
async def root():
    return {"message": "NexShare API", "version": "4.0", "mode": STORAGE_MODE}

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

@app.get("/api/maintenance")
async def maintenance_status():
    from core import get_maintenance_state
    return JSONResponse(content={"maintenance": get_maintenance_state()})

def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    
    openapi_schema = get_openapi(
        title="NexShare API",
        version="4.0",
        description="File sharing API with Bearer token authentication",
        routes=app.routes,
    )
    
    openapi_schema["components"]["securitySchemes"] = {
        "BearerAuth": {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
            "description": "Enter your access token"
        }
    }
    
    public_paths = ["/", "/api/health", "/api/mode", "/api/login", "/api/register", "/api/verify"]
    
    for path in openapi_schema["paths"]:
        for method in openapi_schema["paths"][path]:
            if method in ["get", "post", "put", "delete", "patch"]:
                if path not in public_paths:
                    openapi_schema["paths"][path][method].setdefault("security", [])
                    openapi_schema["paths"][path][method]["security"].append({"BearerAuth": []})
    
    app.openapi_schema = openapi_schema
    return app.openapi_schema

app.openapi = custom_openapi

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", PORT))
    host = os.getenv("HOST", HOST) or "0.0.0.0"
    logger.info(f"[SERVER] Starting NexShare API on {host}:{port}. For LAN/mobile use: uvicorn main:app --host 0.0.0.0 --port {port}")
    uvicorn.run(app, host=host, port=port)
