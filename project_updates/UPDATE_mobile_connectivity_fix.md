# Task Summary

Fully corrected the remaining mobile LAN API false-offline behavior. The frontend now distinguishes timeouts from true unreachable network failures, and backend CORS defaults are explicitly LAN/mobile friendly.

# Root Cause

The frontend still treated self-imposed `AbortError` request timeouts the same as real network failures. On Android Chrome, a slow or aborted health/login/upload request could incorrectly trigger the reconnect/offline path even when the backend was reachable and Swagger worked from the same phone.

# Fixed Files

- `frontend/assets/js/api.js`
- `frontend/assets/js/resilience.js`
- `frontend/assets/js/dashboard.js`
- `backend/server.py`
- `project_updates/UPDATE_mobile_connectivity_fix.md`

# Networking Fixes

- `api.js` now separates:
  - `AbortError` -> request timeout, no offline state
  - `TypeError` -> real fetch/network failure, reconnect handling allowed
- Timed-out frontend requests no longer mark the API offline.
- Upload XHR timeout no longer starts the offline/reconnect banner.
- Existing API base resolution continues to use the LAN hostname/override path, not loopback.
- Active source scan found no `localhost` or `127.0.0.1` references outside ignored vendor/venv paths.

# CORS Changes

- Backend default CORS regex now explicitly allows LAN/mobile origins:
  - `10.x.x.x`
  - `172.16.x.x` through `172.31.x.x`
  - `192.168.x.x`
  - `.local` hostnames
  - any port, including `5500`
- Added CORS diagnostics logging for request origin, path, response status, and returned `access-control-allow-origin`.
- `ALLOWED_CORS_ORIGINS` and `ALLOWED_CORS_REGEX` environment overrides remain supported.

# Frontend Retry Changes

- Health diagnostics still retry with exponential backoff.
- Timeout is reported as `timeout`.
- Fetch failures while browser is online are reported as `cors_or_lan_unreachable`.
- Mixed HTTPS frontend with HTTP API is classified as `mixed_content_blocked`.
- Console diagnostics include:
  - actual API URL used
  - health URL
  - fetch timing
  - error name/message
  - response status
  - likely cause

# API Changes

- No endpoint contract changes.
- Health checks continue to use `API_BASE + "/health"`, resolving to `/api/health`.

# Database Changes

- None.

# Security Impact

- CORS remains restricted to LAN/private-network style origins by default rather than a broad wildcard.
- Production deployments should still set explicit `ALLOWED_CORS_ORIGINS` or a stricter `ALLOWED_CORS_REGEX`.

# Testing Results

- `node --check frontend/assets/js/api.js` passed.
- `node --check frontend/assets/js/resilience.js` passed.
- `node --check frontend/assets/js/dashboard.js` passed.
- Scanned active frontend/backend source for `localhost` and `127.0.0.1`; none remain outside ignored vendor/venv paths.

# Remaining Risks

- Physical Android Chrome/mobile hotspot testing was not possible inside this sandbox.
- If mobile still fails while Swagger works, likely remaining causes are router client isolation, OS firewall rules, mobile VPN/private DNS filtering, or frontend loaded over HTTPS while API is HTTP.
- Backend must be restarted for CORS changes to take effect.

# Next Recommended Steps

- Restart the backend.
- Open mobile login with `?debug=1`.
- Run the debug connection test and check the reason:
  - `timeout`: backend/LAN is slow or packet loss exists.
  - `cors_or_lan_unreachable`: CORS, firewall, router isolation, or wrong host.
  - `mixed_content_blocked`: serve frontend/API with matching protocol.
- Verify login on Android Chrome, mobile hotspot, and same-WiFi LAN.
