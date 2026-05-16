# Task Summary

Fixed NexShare mobile API connectivity by replacing loopback API URLs with dynamic hostname-based API detection. Mobile devices on the same WiFi now build API URLs from the frontend hostname instead of trying to call their own local device.

# Files Modified

- `frontend/assets/js/utils.js`
- `frontend/assets/js/api.js`
- `frontend/assets/js/resilience.js`
- `frontend/assets/js/admin.js`
- `frontend/maintenance.html`
- `backend/server.py`
- `backend/services/storage.py`
- `backend/routes/auth.py`

# Files Created

- `project_updates/UPDATE_mobile_api_connectivity.md`

# Backend Changes

- Replaced fixed CORS localhost origins with environment-driven origins and a LAN-compatible origin regex.
- Removed loopback fallback URLs from verification email and auth redirect helpers.
- `ALLOWED_CORS_ORIGINS` can now be supplied as a comma-separated environment variable.
- `ALLOWED_CORS_REGEX` can override the default LAN-friendly CORS pattern.

# Frontend Changes

- Centralized API origin/base detection in `frontend/assets/js/utils.js`.
- API origin now resolves from:
  - `window.NEXSHARE_API_ORIGIN` or `window.NEXSHARE_API_BASE` when explicitly configured.
  - Otherwise `window.location.protocol`, `window.location.hostname`, and port `8000`.
- Added `API_ORIGIN`, `API_BASE`, `WS_BASE`, `getApiOrigin`, `getApiBase`, and `getWebSocketBase` globals.
- Updated API request handling to use the centralized base resolver.
- Updated maintenance page API fallback to use the current frontend hostname.
- Removed hardcoded `localhost` and `127.0.0.1` from active frontend/backend source.

# API Changes

- No endpoint contract changes.
- API clients now call the same hostname that served the frontend, on backend port `8000`.
- WebSocket base generation is available through `WS_BASE` for future socket usage.

# Database Changes

- None.

# Security Impact

- CORS is now LAN-compatible for local/mobile testing.
- Production deployments should set `ALLOWED_CORS_ORIGINS` or a stricter `ALLOWED_CORS_REGEX` to avoid broad development origins.
- Existing auth tokens and admin protections are unchanged.

# Responsive Improvements

- Added clearer mobile-facing network error text explaining same-WiFi and backend port requirements.
- Reconnect banner now includes a manual Retry button suitable for mobile users.

# Performance Improvements

- No heavy runtime work added.
- Reconnect checks continue to use the existing interval monitor and only run after offline/network failures.

# Testing Performed

- `node --check frontend/assets/js/utils.js` passed.
- `node --check frontend/assets/js/api.js` passed.
- `node --check frontend/assets/js/resilience.js` passed.
- `node --check frontend/assets/js/admin.js` passed.
- Source scan found no remaining `localhost` or `127.0.0.1` references in active frontend/backend source, excluding vendored virtualenv packages.
- Source scan found no active hardcoded WebSocket URLs; dynamic `WS_BASE` is now available.

# Remaining Issues

- Android Chrome and physical mobile uploads were not device-tested from this sandbox.
- Python backend runtime checks still cannot run here because the available Python launchers are missing or broken in this workspace.
- Backend must be reachable from the LAN on port `8000`; host firewall/router rules can still block mobile devices.

# Next Recommended Steps

- Start the backend bound to `0.0.0.0:8000`.
- Serve the frontend from the machine LAN hostname or IP.
- Open the frontend URL on Android Chrome while connected to the same WiFi.
- Verify login, dashboard file listing, upload, and admin panel from the mobile browser.
- Tighten CORS settings for production with explicit allowed origins.
