# Task Summary
- Requested collision-safe storage filenames so repeated uploads with the same original filename do not overwrite existing files.
- Implemented unique internal storage filenames while preserving original filenames for frontend display.

# Files Modified
- `backend/core.py`
- `backend/routes/files.py`
- `project_updates/UPDATE_collision_safe_uploads.md`

# Exact Changes
- Added reusable `generate_unique_storage_filename()` in `backend/core.py`.
- The helper first applies existing `sanitize_filename()` behavior, then appends a short lowercase unique suffix before the extension.
- Example behavior:
  - `report.pdf` -> `report-a1b2c3.pdf`
  - `image.png` -> `image-f8x91d.png`
- Updated `POST /api/files/upload` in `backend/routes/files.py` to use the unique storage filename before calling `get_storage_path()`.
- Preserved `original` / `original_name` as the user-facing filename.
- Kept the existing extension whitelist validation before and after internal filename generation.

# API Changes
- No endpoint paths, request payloads, or response shapes were changed.
- Upload responses still include `filename`, `original`, `preview_url`, and `download_url`.
- `filename` remains the internal storage/database identifier, now collision-safe.

# Frontend Changes
- No frontend files were changed.
- Existing dashboard display remains compatible because original filenames are still stored and returned for UI display.

# Backend Changes
- Uploads now store files under unique sanitized object keys.
- `files.filename` and `files.storage_path` are unique per upload in normal operation.
- Existing preview, download, share, delete, rename, signed URL, and auth flows continue to reference the stored `filename` and `storage_path`.

# Security Impact
- Reduces accidental overwrite/collision risk in Supabase storage.
- Keeps unsafe filename sanitization intact before generating storage paths.
- Does not weaken authentication, signed URLs, access checks, or private storage behavior.

# Database / Supabase Changes
- No schema, policy, bucket, or table changes were made.
- New uploads will create separate `files` rows because internal `filename` values now differ even when the original names match.
- Existing file rows and storage objects are not migrated or renamed.

# Testing Performed
- Ran Python syntax compilation for `backend/core.py` and `backend/routes/files.py`.
- Verified deterministic helper output:
  - `report.pdf` with suffix `a1b2c3` -> `report-a1b2c3.pdf`
  - `[Songs.info] 01 - Ee Raathale.mp3` with suffix `f8x91d` -> `songs-info-01-ee-raathale-f8x91d.mp3`
- Verified duplicate helper calls for `image.png` produce different filenames such as `image-8f704d.png` and `image-15e672.png`.

# Remaining Issues
- Live duplicate upload testing against Supabase was not performed in this environment.
- Very rare random suffix collisions remain theoretically possible, though the risk is low with generated suffixes.

# Next Recommended Steps
- Add an existence check/retry loop against Supabase or the `files` table if strict collision guarantees are required.
- Add unit tests for filename sanitization and unique filename generation.
- Add backend storage quota checks before uploads are accepted.
