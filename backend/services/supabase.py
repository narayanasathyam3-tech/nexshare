import os
import re
import logging
from dotenv import load_dotenv

load_dotenv()

from supabase import create_client

logger = logging.getLogger("nexshare_api")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")

supabase = None
supabase_admin = None

if SUPABASE_URL and SUPABASE_KEY:
    try:
        supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
        logger.info("[SUPABASE] Client initialized with anon key")
    except Exception as e:
        logger.error(f"[SUPABASE] Failed to initialize client: {e}")

if SUPABASE_SERVICE_KEY and SUPABASE_URL:
    try:
        supabase_admin = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)
        logger.info("[SUPABASE] Admin client initialized with service role key")
    except Exception as e:
        logger.error(f"[SUPABASE] Failed to initialize admin client: {e}")
else:
    logger.warning("[SUPABASE] No service role key found - uploads may fail with RLS errors")

def get_user(username: str):
    if not supabase:
        return None
    try:
        res = supabase.table("users").select("*").eq("username", username).execute()
        return res.data[0] if res.data else None
    except Exception as e:
        logger.warning(f"Supabase error in get_user: {e}")
        return None

def get_all_users():
    if not supabase:
        return []
    try:
        res = supabase.table("users").select("*").execute()
        return res.data if res.data else []
    except Exception as e:
        logger.warning(f"Supabase error in get_all_users: {e}")
        return []

def create_user(username: str, password: str, email: str, phone: str):
    if not supabase:
        return None
    try:
        res = supabase.table("users").insert({
            "username": username,
            "password": password,
            "role": "user",
            "email": email,
            "phone": phone,
        }).execute()
        return res.data[0] if res.data else None
    except Exception as e:
        logger.warning(f"Supabase error in create_user: {e}")
        return None

def update_user_role(username: str, role: str):
    if not supabase:
        return False
    try:
        supabase.table("users").update({"role": role}).eq("username", username).execute()
        return True
    except Exception as e:
        logger.warning(f"Supabase error in update_user_role: {e}")
        return False

def update_user_password(username: str, password: str):
    if not supabase:
        return False
    try:
        supabase.table("users").update({"password": password}).eq("username", username).execute()
        return True
    except Exception as e:
        logger.warning(f"Supabase error in update_user_password: {e}")
        return False

def delete_user(username: str):
    if not supabase:
        return False
    try:
        supabase.table("users").delete().eq("username", username).execute()
        return True
    except Exception as e:
        logger.warning(f"Supabase error in delete_user: {e}")
        return False

def clear_force_pw_change(username: str):
    if not supabase:
        return False
    try:
        supabase.table("users").update({"force_pw_change": False}).eq("username", username).execute()
        return True
    except Exception as e:
        logger.warning(f"Supabase error in clear_force_pw_change: {e}")
        return False

def get_user_role(username: str) -> str:
    user = get_user(username)
    return user.get("role", "user") if user else "user"

def is_admin(username: str) -> bool:
    return get_user_role(username) == "admin"