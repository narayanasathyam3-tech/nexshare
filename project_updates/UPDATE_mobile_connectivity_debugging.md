# Task Summary

Added a mobile-focused LAN connectivity diagnostics panel and stronger health-check diagnostics for NexShare login. This helps distinguish app URL issues from phone/router/firewall problems when the laptop frontend works but mobile browsers intermittently cannot reach the API.

# Files Modified

- `frontend/login.html`
- `frontend/assets/js/utils.js`
- `frontend/assets/js/resilience.js`
- `frontend/assets/js/auth.js`
- `frontend/assets/css/components.css`

# Files Created

- `project_updates/UPDATE_mobile_connectivity_debugging.md`

# Backend Changes

- None.

# Frontend Changes

- Added visible login-page connectivity diagnostics panel.
- Added a `Test connection` button on the login page.
- Added `window.NEXSHARE_API_HOST` support for LAN host override.
- Preserved `window.NEXSHARE_API_PORT` support for backend port override.
- Health checks now use cache-busted `GET API_BASE + "/health"` requests.
- Connectivity diagnostics now retry health checks with exponential backoff.
- Added Android/mobile-friendly fetch timeout handling with a fresh `AbortController` per attempt.
- Added panel fields for:
  - resolved API base
  - health endpoint result
  - fetch latency
  - page hostname and optional API host override
  - timeout/failure reason
  - browser online/offline state
- Added diagnostic note explaining that browsers do not expose the resolved DNS/IP address.

# API Changes

- No endpoint contract changes.
- Diagnostics use the existing `/api/health` endpoint through `API_BASE + "/health"`.

# Database Changes

- None.

# Security Impact

- No auth policy changes.
- The diagnostics panel exposes only local connection metadata already visible to the browser.
- `window.NEXSHARE_API_HOST` is a frontend override for LAN testing; production should still use a fixed deployment host/config.

# Mobile-Specific Fixes

- Added repeated health attempts: 3 attempts on login diagnostics.
- Added exponential backoff between attempts.
- Added 10 second mobile diagnostic timeout per attempt.
- Added startup logs for:
  - `navigator.onLine`
  - resolved hostname
  - API base
  - API host override
  - fetch timing
  - retry/backoff state
- Avoided stale cached health checks with `cache: "no-store"` and a timestamp query.

# Network Diagnostics Added

- Console log: `Resolved API Base:`.
- Console log: startup protocol/hostname/API host/online state.
- Console log: health attempt start/result/failure.
- Console log: retry backoff state.
- Login panel displays the latest health attempt status and latency.

# Testing Performed

- `node --check frontend/assets/js/utils.js` passed.
- `node --check frontend/assets/js/resilience.js` passed.
- `node --check frontend/assets/js/auth.js` passed.
- Scanned active frontend/backend source for `localhost` and `127.0.0.1`; none remain outside ignored virtualenv/vendor paths.

# Remaining Issues

- Physical Android Chrome testing was not possible inside this sandbox.
- If the panel shows timeout or fetch failure while laptop works, likely causes include:
  - Windows firewall blocking inbound port `8000`.
  - Router/AP client isolation preventing phone-to-laptop traffic.
  - Phone connected to guest WiFi or different subnet.
  - Backend bound to loopback instead of `0.0.0.0`.
  - HTTPS frontend with HTTP API blocked as mixed content.
  - Mobile browser/private DNS/VPN filtering local LAN requests.

# Next Recommended Steps

- Open the mobile login page and tap `Test connection`.
- Confirm the displayed API base matches the LAN backend host and port.
- If needed, define `window.NEXSHARE_API_HOST` before loading `utils.js` to force the LAN backend IP.
- Confirm Windows firewall allows inbound TCP `8000`.
- Confirm phone and laptop are on the same non-guest WiFi subnet.
