# Task Summary

Added temporary Cloudflare Tunnel API routing for NexShare development. Local frontend pages keep using the local backend at `http://127.0.0.1:8000/api`, while any frontend loaded from a `trycloudflare.com` hostname uses the provided backend tunnel at `https://apnic-iowa-guide-antibody.trycloudflare.com/api`.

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

- `project_updates/UPDATE_cloudflare_tunnel_api_config.md`

# Backend Changes

- Extended CORS regex support to allow `trycloudflare.com` frontend origins.
- Kept existing local and LAN CORS support intact.
- Updated `.env.example` CORS regex to document Cloudflare tunnel support.

# Frontend Changes

- Added automatic `trycloudflare.com` hostname detection.
- Routed Cloudflare-hosted frontend pages to `https://apnic-iowa-guide-antibody.trycloudflare.com/api`.
- Preserved local development API base as `http://127.0.0.1:8000/api`.
- Kept non-local, non-Cloudflare hostnames on the existing dynamic host-plus-port behavior.
- Updated fallback API resolution in auth diagnostics, resilience, API wrapper, and maintenance page.

# API Changes

- No API endpoint contracts changed.
- API base selection now has three modes:
  - Localhost/127.0.0.1: `http://127.0.0.1:8000/api`
  - `trycloudflare.com`: `https://apnic-iowa-guide-antibody.trycloudflare.com/api`
  - Other hosts: current hostname with port `8000`

# Database Changes

No database changes.

# Security Impact

- Backend CORS now permits Cloudflare quick tunnel frontend origins.
- This is intended as a temporary development configuration.
- Authentication behavior and token handling were not changed.

# Responsive Improvements

No responsive UI changes.

# Performance Improvements

No performance-sensitive behavior changed.

# Testing Performed

- Ran JavaScript syntax checks for updated frontend config/API files.
- Ran Python compile checks for updated backend CORS files.
- Searched frontend code for the backend tunnel and Cloudflare detection.
- Searched runtime source for stale `trycloudflare.com:8000` patterns.

# Remaining Issues

- Cloudflare quick tunnel URLs are temporary; update the backend tunnel constant if Cloudflare issues a new backend URL.
- Real tunnel connectivity was not tested from this environment.

# Next Recommended Steps

- Start the backend tunnel pointing to local port `8000`.
- Start the frontend tunnel pointing to local port `5500`.
- Open the frontend tunnel and confirm console diagnostics show `https://apnic-iowa-guide-antibody.trycloudflare.com/api`.
