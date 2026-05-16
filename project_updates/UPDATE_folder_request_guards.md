# Task Summary
- Requested improved NexShare folder recovery so stale folder IDs are validated before file requests, pending requests are cancelled on folder changes, rapid navigation is debounced, duplicate folder loads are prevented, and auto-recovery remains intact without stale `/api/files` 404s.
- Implemented guarded folder-loading coordination in the dashboard and added a non-breaking backend folder status endpoint that validates folder access with HTTP 200 instead of relying on a 404-producing breadcrumb request.

# Files Modified
- `frontend/dashboard.html`
- `frontend/main.js`
- `backend/routes/folders.py`
- `project_updates/UPDATE_folder_request_guards.md`

# Exact Changes
- Added dashboard folder load state for `AbortController`, debounce timer, request sequence IDs, active request keys, and active request promises.
- Reworked `loadFiles()` into a guarded load coordinator plus `runFolderLoad()` so folder status is checked before requesting `/api/files`.
- Added `validateFolderBeforeLoad()` using `/api/folders/status/{folder_id}` before any folder-specific file or child-folder request.
- Added stale response guards so older folder requests cannot repaint the dashboard after the user navigates elsewhere.
- Added request cancellation for pending debounced loads and active fetches when the folder changes.
- Added `scheduleFolderLoad()` to debounce rapid folder navigation by 140ms.
- Added duplicate request prevention by reusing an in-flight folder load for the same folder and notification mode.
- Updated `openFolder()` to use the debounced guarded folder loader.
- Extended the shared `API.get()` helper to accept fetch options such as `signal` while preserving the existing API module behavior.
- Added backend `GET /api/folders/status/{folder_id}` to return folder availability, folder metadata, and breadcrumbs without returning a 404 for deleted/inaccessible folders.

# API Changes
- Added `GET /api/folders/status/{folder_id}`.
- Successful accessible response returns:
  - `exists: true`
  - `access_state: "accessible"`
  - `folder`
  - `breadcrumbs`
- Missing or inaccessible folder response returns HTTP 200 with:
  - `exists: false`
  - `access_state: "missing"`
  - `folder: null`
  - root `breadcrumbs`
- Existing folder, file, upload, preview, download, rename, delete, move, and share APIs were not removed or renamed.

# Frontend Changes
- Dashboard now validates the selected folder before requesting files.
- Dashboard no longer calls `/api/files?folder_id={stale_id}` after the status endpoint reports that a folder no longer exists.
- Folder navigation now cancels older pending requests and ignores stale responses.
- Rapid folder clicks are debounced to prevent duplicate folder/file loading.
- Existing auto-recovery behavior remains: the dashboard resets to root and shows `Folder no longer exists. Returned to root.`
- The NexShare UI theme was unchanged.

# Backend Changes
- Added a folder status route in `backend/routes/folders.py`.
- The route uses existing folder ownership/admin access checks.
- Missing or inaccessible folders are logged and returned as a safe non-404 state for frontend preflight validation.
- Existing breadcrumb behavior is preserved for older clients.

# Security Impact
- Folder status validation preserves current ownership and admin checks.
- The new endpoint does not expose inaccessible folder metadata; it only returns `exists: false` for missing or unauthorized folders.
- No authentication behavior was changed.

# Database / Supabase Changes
- No schema, storage bucket, policy, or table changes were made.
- The new status endpoint reads existing `folders` data only.

# Testing Performed
- Ran Python compile checks for `backend/server.py`, `backend/routes/files.py`, and `backend/routes/folders.py`.
- Parsed dashboard inline scripts with Node to confirm JavaScript syntax remains valid.
- Ran `node --check frontend/main.js` to confirm the shared API module remains valid.
- Verified dashboard `getElementById()` references resolve after the JavaScript changes.
- Reviewed the updated folder load sequence to verify validation occurs before `/api/files` requests.
- Attempted backend app import/route registration checks; the local `backend/venv` Python launcher failed to start and the bundled Python runtime does not have FastAPI installed, so full startup verification could not run in this environment.

# Remaining Issues
- If a folder is deleted by another session after a successful status check but before the following file/folder list requests complete, the backend can still report the folder as missing. The dashboard will recover, but that server-side race cannot be fully eliminated without transactional folder-list APIs.
- This workspace is not currently a Git repository, so `git diff`/`git status` could not be used for review.

# Next Recommended Steps
- Add an integration test around `/api/folders/status/{folder_id}` for accessible, missing, and unauthorized folders.
- Consider a combined backend endpoint that returns folder status, breadcrumbs, folders, files, and all folder destinations in one request to eliminate the remaining cross-request deletion race.
