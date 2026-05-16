import secrets
import time
from typing import Optional

sessions: dict = {}
SESSION_MAX_AGE = 86400

def create_session(username: str) -> str:
    for tok in list(sessions.keys()):
        sess = sessions[tok]
        if time.time() - sess["created"] > SESSION_MAX_AGE:
            sessions.pop(tok, None)
    token = secrets.token_hex(32)
    sessions[token] = {
        "username": username,
        "created": time.time(),
        "last_activity": time.time(),
    }
    return token

def get_session_user(token: str) -> Optional[str]:
    if not token or token not in sessions:
        return None
    sess = sessions[token]
    now = time.time()
    if now - sess["created"] > SESSION_MAX_AGE:
        sessions.pop(token, None)
        return None
    if now - sess.get("last_activity", now) > 1800:
        sessions.pop(token, None)
        return None
    sess["last_activity"] = now
    return sess["username"]

def destroy_session(token: str):
    sessions.pop(token, None)