# Preview Fix Report

# Root Cause
- The dashboard preview handler opened a blank browser tab first, then used `API.get('/files/preview/{filename}')` to fetch a redirected response and convert it into a blob URL.
- That architecture could leave users on `about:blank` when the authenticated fetch, redirect, blob conversion, popup timing, or Supabase CORS behavior did not complete as expected.
- The existing `GET /api/files` response already includes `file.url`, which is the backend-generated public or signed Supabase URL. Preview should open that URL directly.

# Files Modified
- Edited: `frontend/dashboard.html`
- Created: `project_updates/UPDATE_preview_fix.md`

# Exact Changes
- Replaced the fetch-based `previewFile(file)` implementation with direct signed URL opening:
  - `window.open(file.url, '_blank');`
- Removed dashboard preview calls to `API.get('/files/preview/{filename}')`.
- Removed preview blob URL creation and the blank-tab-first flow.
- Added a small guard that shows `Notify.error(...)` if `file.url` is missing from the loaded file metadata.
- Did not change download, rename, delete, upload, authentication, or backend code.

# Test Results
- Confirmed `frontend/dashboard.html` still parses successfully with a JavaScript syntax check.
- Confirmed the dashboard now contains direct preview opening through `window.open(file.url, '_blank')`.
- Confirmed no `/files/preview` endpoint reference remains in `frontend/dashboard.html`.
- Confirmed no preview `window.open('', '_blank', ...)` blank-tab flow remains.
- Live browser testing against Supabase was not performed in this turn because no running authenticated backend/browser session was available.

# Remaining Issues
- Direct preview depends on `GET /api/files` returning a valid `url` field for each file. The current backend does this in `backend/routes/files.py`.
- Private file signed URLs may expire after the backend-generated lifetime; refreshing the dashboard should regenerate fresh URLs.
- Browser rendering support depends on the file type and Supabase response headers. PDFs, images, videos, and audio should open directly when the browser supports the MIME type.
