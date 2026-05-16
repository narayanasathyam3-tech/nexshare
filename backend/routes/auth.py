import re
import secrets
import logging
import os
import time
import asyncio
from fastapi import APIRouter, HTTPException, Request, Response, Depends, BackgroundTasks
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("nexshare_api")
router = APIRouter()

security = HTTPBearer()

from core import (
    supabase, get_user_from_db, get_user_by_email, create_user_db,
    update_user_role, hash_password, verify_password, sanitize_username,
    is_strong_password, create_session, create_jwt_token, sessions, get_session_user, destroy_session,
    record_login_attempt, check_rate_limit, set_user_online, is_admin,
    record_history, get_user_password_hash, normalize_role, get_session_context
)

LOGIN_TOTAL_TIMEOUT_SECONDS = int(os.getenv("LOGIN_TOTAL_TIMEOUT_SECONDS", "30"))
LOGIN_DB_TIMEOUT_SECONDS = int(os.getenv("LOGIN_DB_TIMEOUT_SECONDS", "12"))
LOGIN_PASSWORD_TIMEOUT_SECONDS = int(os.getenv("LOGIN_PASSWORD_TIMEOUT_SECONDS", "8"))

def _elapsed_ms(start: float) -> int:
    return int((time.perf_counter() - start) * 1000)

async def timed_blocking_call(label: str, func, *args, timeout: int = 10, request_id: str = ""):
    start = time.perf_counter()
    logger.info(f"[LOGIN {request_id}] {label} start")
    try:
        result = await asyncio.wait_for(asyncio.to_thread(func, *args), timeout=timeout)
        logger.info(f"[LOGIN {request_id}] {label} end elapsed_ms={_elapsed_ms(start)}")
        return result
    except asyncio.TimeoutError:
        logger.error(f"[LOGIN {request_id}] {label} timeout elapsed_ms={_elapsed_ms(start)} timeout_s={timeout}")
        raise HTTPException(status_code=504, detail=f"Login timed out during {label}")
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(f"[LOGIN {request_id}] {label} failed elapsed_ms={_elapsed_ms(start)} error={exc}")
        raise HTTPException(status_code=503, detail=f"Login dependency failed during {label}")

def create_session_from_user_data(username: str, user_data: dict, request_id: str = "") -> str:
    role = normalize_role((user_data or {}).get("role", "user"))
    token = create_jwt_token(username, str((user_data or {}).get("id") or ""), role)
    sessions[token] = {
        "username": username,
        "role": role,
        "created_at": int(time.time())
    }
    logger.info(f"[LOGIN {request_id}] JWT/session created username={username} role={role}")
    return token

def safe_record_login_history(username: str, request_id: str = ""):
    start = time.perf_counter()
    try:
        logger.info(f"[LOGIN {request_id}] history record start")
        record_history(username, "login")
        logger.info(f"[LOGIN {request_id}] history record end elapsed_ms={_elapsed_ms(start)}")
    except Exception as exc:
        logger.warning(f"[LOGIN {request_id}] history record failed elapsed_ms={_elapsed_ms(start)} error={exc}")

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

login_attempts = {}

class LoginRequest(BaseModel):
    username: str
    password: str

class RegisterRequest(BaseModel):
    username: str
    password: str
    email: str
    phone: str = ""

def get_client_ip(request: Request) -> str:
    fwd = request.headers.get("X-Forwarded-For", "")
    return fwd.split(",")[0].strip() if fwd else "unknown"

@router.post("/login")
async def login(request: Request, response: Response, data: LoginRequest, background_tasks: BackgroundTasks):
    request_id = secrets.token_hex(4)
    total_start = time.perf_counter()
    logger.info(f"[LOGIN {request_id}] request received")

    try:
        return await asyncio.wait_for(
            handle_login(request, response, data, background_tasks, request_id, total_start),
            timeout=LOGIN_TOTAL_TIMEOUT_SECONDS
        )
    except asyncio.TimeoutError:
        logger.error(f"[LOGIN {request_id}] total timeout elapsed_ms={_elapsed_ms(total_start)} timeout_s={LOGIN_TOTAL_TIMEOUT_SECONDS}")
        raise HTTPException(status_code=504, detail="Login request timed out. Please try again.")

async def handle_login(request: Request, response: Response, data: LoginRequest, background_tasks: BackgroundTasks, request_id: str, total_start: float):
    ip = get_client_ip(request)
    
    if not check_rate_limit(ip):
        logger.warning(f"[LOGIN {request_id}] rate limited ip={ip}")
        raise HTTPException(status_code=429, detail="Too many login attempts. Wait 60 seconds.")
    
    username = sanitize_username(data.username.strip())
    password = data.password
    
    record_login_attempt(ip)
    
    user_data = await timed_blocking_call(
        "Supabase user lookup",
        get_user_from_db,
        username,
        timeout=LOGIN_DB_TIMEOUT_SECONDS,
        request_id=request_id
    )
    
    if user_data:
        stored_hash = get_user_password_hash(user_data)
        password_ok = await timed_blocking_call(
            "password verify",
            verify_password,
            password,
            stored_hash,
            timeout=LOGIN_PASSWORD_TIMEOUT_SECONDS,
            request_id=request_id
        )
        if password_ok:
            if not user_data.get("email_verified", True):
                logger.info(f"[LOGIN {request_id}] email not verified username={username}")
                raise HTTPException(status_code=400, detail="Please verify your email before logging in")
            
            role = normalize_role(user_data.get("role", "user"))
            jwt_start = time.perf_counter()
            logger.info(f"[LOGIN {request_id}] JWT creation start")
            token = create_session_from_user_data(username, user_data, request_id)
            logger.info(f"[LOGIN {request_id}] JWT creation end elapsed_ms={_elapsed_ms(jwt_start)}")

            online_start = time.perf_counter()
            logger.info(f"[LOGIN {request_id}] online state start")
            set_user_online(username)
            logger.info(f"[LOGIN {request_id}] online state end elapsed_ms={_elapsed_ms(online_start)}")
            
            background_tasks.add_task(safe_record_login_history, username, request_id)
            
            login_response = JSONResponse(
                content={
                    "success": True,
                    "username": username,
                    "role": role,
                    "access_token": token,
                    "token_type": "bearer"
                },
                background=background_tasks
            )
            login_response.set_cookie(
                key="session",
                value=token,
                httponly=True,
                samesite="lax",
                max_age=86400,
                path="/",
            )
            logger.info(f"[LOGIN {request_id}] response send elapsed_ms={_elapsed_ms(total_start)}")
            return login_response
        logger.info(f"[LOGIN {request_id}] password mismatch username={username}")
    else:
        logger.info(f"[LOGIN {request_id}] user not found username={username}")
    
    logger.info(f"[LOGIN {request_id}] invalid credentials elapsed_ms={_elapsed_ms(total_start)}")
    raise HTTPException(status_code=401, detail="Invalid username or password")

@router.post("/register")
async def register(data: RegisterRequest):
    raw_username = data.username.strip()
    username = sanitize_username(raw_username)
    password = data.password
    email = data.email.strip().lower()
    phone = data.phone.strip()
    
    if not username or not password:
        raise HTTPException(status_code=400, detail="Username and password required")
    
    if len(username) < 3 or len(username) > 20:
        raise HTTPException(status_code=400, detail="Username must be 3-20 characters")
    
    if not is_strong_password(password):
        raise HTTPException(status_code=400, detail="Password must include upper, lower, number, symbol (8+ chars)")
    
    if username != raw_username:
        raise HTTPException(status_code=400, detail="Username: letters, numbers, _ @ . only")
    
    existing_user = get_user_from_db(username)
    if existing_user:
        raise HTTPException(status_code=400, detail="Username already taken")
    
    if not email or not re.match(r'^[^@\s]+@[^@\s]+\.[^@\s]+$', email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address")
    
    if get_user_by_email(email):
        raise HTTPException(status_code=400, detail="Email already registered")
    
    phone_digits = re.sub(r'\D', '', phone)
    if phone_digits and len(phone_digits) != 10:
        raise HTTPException(status_code=400, detail="Phone must be 10 digits")
    
    try:
        result = create_user_db(username, password, email, f"+91{phone_digits}" if phone_digits else "")
        
        if result:
            from services.storage import send_verification_email
            send_verification_email(email, result.get("verify_token", ""))
            return {"success": True, "message": "Account created! Check your email to verify."}
        
        raise HTTPException(status_code=500, detail="Registration failed")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Register error: {e}")
        raise HTTPException(status_code=500, detail="Registration failed")

@router.post("/logout")
async def logout(request: Request, response: Response):
    auth_header = request.headers.get("Authorization", "")
    bearer_token = auth_header.replace("Bearer ", "", 1).strip() if auth_header.startswith("Bearer ") else ""
    cookie_token = request.cookies.get("session")
    token = bearer_token or cookie_token
    user = get_session_user(token)
    if user:
        record_history(user, "logout")
    if token:
        destroy_session(token)
    response.delete_cookie(key="session", path="/")
    return JSONResponse(content={"success": True, "message": "Logged out"})

def should_redirect_verify_request(request: Request) -> bool:
    accept = request.headers.get("accept", "")
    return "text/html" in accept.lower()

@router.get("/verify")
async def verify_email(request: Request, token: str):
    if not token:
        raise HTTPException(status_code=400, detail="No token provided")

    if should_redirect_verify_request(request):
        frontend_base_url = os.getenv("FRONTEND_BASE_URL", "").rstrip("/")
        if frontend_base_url:
            return RedirectResponse(url=f"{frontend_base_url}/verify.html?token={token}")
    
    try:
        res = supabase.table("users").select("*").eq("verify_token", token).execute()
        
        if not res.data:
            raise HTTPException(status_code=400, detail="Invalid or expired link")
        
        user = res.data[0]
        
        if user.get("email_verified"):
            return JSONResponse(content={"success": True, "message": "Already verified! Login now."})
        
        supabase.table("users").update({
            "email_verified": True,
            "verify_token": None
        }).eq("username", user["username"]).execute()
        
        return JSONResponse(content={"success": True, "message": "Email verified! Login now."})
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Verify error: {e}")
        raise HTTPException(status_code=500, detail="Verification failed")

@router.get("/me")
async def get_me(user: str = Depends(get_current_user)):
    user_data = get_user_from_db(user)
    role = normalize_role(user_data.get("role", "user")) if user_data else "user"
    return JSONResponse(content={
        "username": user,
        "id": user_data.get("id") if user_data else "",
        "email": user_data.get("email") if user_data else "",
        "role": role
    })

@router.get("/debug-auth")
async def debug_auth(credentials: HTTPAuthorizationCredentials = Depends(security)):
    if os.getenv("ENV", "development").lower() not in {"development", "dev", "local"}:
        raise HTTPException(status_code=404, detail="Not found")

    context, reason = get_session_context(credentials.credentials)
    return JSONResponse(content={
        "scheme": credentials.scheme,
        "valid": bool(context),
        "reason": reason,
        "username": (context or {}).get("username"),
        "role": (context or {}).get("role"),
        "exp": (context or {}).get("exp"),
        "source": (context or {}).get("source")
    })
