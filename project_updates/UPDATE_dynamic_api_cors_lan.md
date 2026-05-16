# Task Summary

Fixed NexShare API resolution and CORS for LAN/mobile access. The frontend now resolves the API base from the current page hostname instead of loopback hosts, and the backend accepts local port `5500` origins plus LAN IP origins on port `5500`.

# Files Modified

- `frontend/assets/js/utils.js`
- `frontend/assets/js/api.js`
- `frontend/assets/js/auth.js`
- `frontend/assets/js/resilience.js`
- `frontend/maintenance.html`
- `backend/server.py`
- `backend/utils/main.py`
- `backend/.env.example`

# Files Created

- `backend/main.py`
- `project_updates/UPDATE_dynamic_api_cors_lan.md`

# Backend Changes

- Added default CORS origins for:
  - `http://127.0.0.1:5500`
  - `http://localhost:5500`
- Added default CORS regex support for LAN/private IP frontend origins on port `5500`.
- Added environment-aware public bind handling through `HOST`, defaulting to `0.0.0.0`.
- Added `backend/main.py` so `uvicorn main:app --host 0.0.0.0 --port 8000` works from the backend directory.
- Updated `.env.example` with LAN-friendly host/CORS settings.

# Frontend Changes

- Removed frontend API host override paths that could preserve `127.0.0.1`/`localhost` behavior.
- Centralized API resolution around the current page hostname:
  - `${window.location.protocol}//${window.location.hostname}:8000/api`
- Updated maintenance page API resolution to match shared dynamic hostname behavior.
- Updated login diagnostics to show the actual current hostname.
- Updated reconnect diagnostics to report the current page hostname.

# API Changes

- No route contract changes.
- API base resolution now follows the frontend page host dynamically for dashboard, admin, login, upload, auth, share/verify legacy pages, and reconnect/health logic through shared frontend config.

# Database Changes

No database changes.

# Security Impact

- CORS remains explicit for local development origins and LAN/private-IP origins on port `5500`.
- No wildcard CORS with credentials was added in the primary backend entrypoint.
- No authentication or authorization behavior changed.

# Responsive Improvements

No responsive UI changes.

# Performance Improvements

- API diagnostics are simple console logs only.
- No request retry or polling frequency changes.

# Testing Performed

- Searched source files for hardcoded `127.0.0.1:8000`, `localhost:8000`, and legacy frontend API host override globals.
- Ran JavaScript syntax checks for touched frontend files.
- Ran Python compile checks for touched backend entrypoints.
- Verified backend CORS and Uvicorn bind settings are present in source.

# Remaining Issues

- Historical notes under `project_updates/` and vendor dependency files may still mention loopback URLs, but source runtime code no longer depends on them.
- Real Android Chrome LAN testing requires the backend running on the same network with firewall access allowed.

# Next Recommended Steps

- Start the backend from `backend/` with `uvicorn main:app --host 0.0.0.0 --port 8000`.
- Serve the frontend on `http://<LAN-IP>:5500`.
- Open the frontend from Android Chrome using the same LAN IP and confirm diagnostics resolve `http://<LAN-IP>:8000/api`.
