import bcrypt
import re

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except Exception:
        return False

def sanitize_username(u: str) -> str:
    return re.sub(r'[^a-zA-Z0-9_@.]', '', u)[:32]

def is_strong_password(p: str) -> bool:
    return (
        len(p) >= 8 and
        any(c.isupper() for c in p) and
        any(c.islower() for c in p) and
        any(c.isdigit() for c in p) and
        any(c in "!@#$%^&*()" for c in p)
    )