# Task Summary

Fixed `/api/login` timeout behavior by instrumenting the backend login route, moving blocking login dependencies into timed worker calls, avoiding an extra database lookup during session creation, and increasing the frontend login timeout.

# Files Modified

- `backend/routes/auth.py`
- `frontend/assets/js/api.js`
- `frontend/assets/js/auth.js`

# Files Created

- `project_updates/UPDATE_login_timeout_fix.md`

# Backend Changes

- Added detailed login timing logs:
  - request received
  - Supabase user lookup start/end
  - password verify start/end
  - JWT creation start/end
  - online state update start/end
  - response send
  - background history record start/end
- Wrapped blocking Supabase lookup with `asyncio.to_thread()` and `asyncio.wait_for()`.
- Wrapped bcrypt password verification with `asyncio.to_thread()` and `asyncio.wait_for()`.
- Added total login request timeout protection.
- Added explicit `504` timeout responses for slow login stages.
- Added explicit `503` responses for login dependency failures.
- Avoided calling `create_session()` during login because it performs another user DB lookup.
- Added `create_session_from_user_data()` to create JWT/session from the already-loaded user record.
- Moved `record_history(username, "login")` into a background task so audit logging cannot delay login response.
- Set the session cookie on the actual returned `JSONResponse`.

# Frontend Changes

- Increased login request timeout to `45s`.
- Updated `API.post()` and `API.put()` to accept request options like `timeoutMs`.
- Prevented `/api/login` `401` responses from being treated as expired-session redirects.
- Invalid login credentials can now return normally to the login form.

# API Changes

- `/api/login` response contract is unchanged.
- `/api/login` can now return:
  - `504` when Supabase lookup, password verify, or total login exceeds configured timeout.
  - `503` when a login dependency fails unexpectedly.

# Database Changes

- None.

# Security Impact

- Password verification remains bcrypt-based.
- JWT/session creation still uses existing token signing logic.
- Rate limiting remains active.
- Login history recording still occurs, but after the response as a background task.

# Timeout Values

- Backend total login timeout: `30s` via `LOGIN_TOTAL_TIMEOUT_SECONDS`.
- Backend Supabase user lookup timeout: `12s` via `LOGIN_DB_TIMEOUT_SECONDS`.
- Backend password verification timeout: `8s` via `LOGIN_PASSWORD_TIMEOUT_SECONDS`.
- Frontend login request timeout: `45s`.

# Performance Fixes

- Removed duplicate user DB lookup during successful login.
- Prevented blocking Supabase/bcrypt calls from freezing the async request handler.
- Prevented login audit history writes from delaying the response.
- Added timing logs to identify whether future slowness is DB, password hashing, JWT, or response handling.

# Testing Performed

- `node --check frontend/assets/js/api.js` passed.
- `node --check frontend/assets/js/auth.js` passed.
- Reviewed backend login route after patching.
- Python runtime validation could not be executed because this workspace still has no working Python launcher.

# Remaining Issues

- Live login from laptop frontend, mobile frontend, and Swagger docs could not be executed from this sandbox.
- Timed-out Supabase calls may continue in their worker thread until the underlying client returns; the HTTP request is still protected and responds with `504`.
- If Supabase network latency regularly exceeds `12s`, increase `LOGIN_DB_TIMEOUT_SECONDS` after checking the new timing logs.

# Next Recommended Steps

- Restart the backend.
- Try `/api/login` from Swagger docs and watch `[LOGIN <id>]` timing logs.
- Try laptop frontend login.
- Try mobile frontend login on the LAN URL.
- If timeout still occurs, use the timing stage that logs `timeout` to identify the exact bottleneck.
