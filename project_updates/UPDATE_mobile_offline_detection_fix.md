# Task Summary

Fixed false mobile offline detection in the NexShare frontend. The reconnect banner now starts only after an actual fetch/XHR network failure or timeout, not from browser `navigator.onLine`, auth failures, admin permissions, validation errors, or maintenance responses.

# Files Modified

- `frontend/assets/js/utils.js`
- `frontend/assets/js/api.js`
- `frontend/assets/js/resilience.js`
- `frontend/assets/js/auth.js`
- `frontend/assets/js/dashboard.js`
- `frontend/assets/js/admin.js`
- `frontend/maintenance.html`

# Files Created

- `project_updates/UPDATE_mobile_offline_detection_fix.md`

# Backend Changes

- None.

# Frontend Changes

- Added startup console log: `Resolved API Base:`.
- Added debug logs for API requests, failed fetch reasons, health check URL/result, reconnect monitor state, admin health checks, maintenance checks, login preflight health checks, and upload URL.
- Removed eager offline failure from `api.js`; API requests now attempt the real fetch first.
- Limited reconnect banner activation to actual `TypeError` fetch failures, `AbortError` timeouts, XHR error, or XHR timeout.
- Browser `offline` events are logged but no longer show the reconnect banner by themselves.
- Login page now performs a health check before enabling login, clears stale reconnect state on success, and does not permanently lock into offline mode.
- Register flow now uses the shared `API.post()` wrapper.
- Upload flow no longer fails early from browser offline state; it waits for XHR error/timeout.
- Admin health checks now use the same shared API base resolver.

# API Changes

- No endpoint changes.
- Health checking is standardized to the existing API health endpoint through `API_BASE + "/health"`, which resolves to `/api/health`.

# Database Changes

- None.

# Security Impact

- No auth/security policy changes.
- `401`, `403`, `422`, and maintenance `503` responses no longer trigger network/offline state.

# Responsive Improvements

- Mobile users now get clearer inline and banner messages when the API truly fails.
- Retry banner remains available but is no longer shown from false browser offline events.

# Performance Improvements

- Reconnect polling only starts after a real network failure.
- Health check timeout is bounded, avoiding long hanging checks on mobile.

# Testing Performed

- `node --check frontend/assets/js/utils.js` passed.
- `node --check frontend/assets/js/api.js` passed.
- `node --check frontend/assets/js/resilience.js` passed.
- `node --check frontend/assets/js/auth.js` passed.
- `node --check frontend/assets/js/dashboard.js` passed.
- `node --check frontend/assets/js/admin.js` passed.
- Scanned active frontend/backend source for `localhost` and `127.0.0.1`; none remain outside ignored virtualenv/vendor paths.
- Confirmed health checks use `API_BASE + "/health"` consistently, resolving to `/api/health`.

# Remaining Issues

- Physical Android Chrome testing was not possible from this sandbox.
- Python backend runtime checks remain blocked because no working Python launcher is available in this workspace.
- API port remains configurable through `window.NEXSHARE_API_PORT` and defaults to the NexShare backend port expected by the current deployment.

# Next Recommended Steps

- Open the login page on Android Chrome using the LAN frontend URL.
- Confirm the console prints `Resolved API Base:` with the LAN hostname.
- Confirm `/api/health` succeeds from the same resolved API base.
- Test login, dashboard file list, mobile upload, and admin panel on the phone.
