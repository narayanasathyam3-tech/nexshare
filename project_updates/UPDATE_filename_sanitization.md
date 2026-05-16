# Task Summary
- Requested a reusable filename sanitization helper to stop Supabase storage upload failures caused by unsafe characters in filenames.
- Implemented storage-key sanitization for uploads while preserving the original filename for UI display and metadata.

# Files Modified
- `backend/core.py`
- `backend/routes/files.py`
- `project_updates/UPDATE_filename_sanitization.md`

# Exact Changes
- Added `sanitize_filename()` in `backend/core.py`.
- The helper removes path segments, trims control characters, normalizes Unicode to ASCII, converts names to lowercase, replaces unsafe stem characters with dashes, collapses repeated dashes, preserves the extension, and allows only `a-z`, `0-9`, dash, underscore, and the extension dot in the final storage filename.
- Updated the upload route in `backend/routes/files.py` to keep `original = safe_filename(file.filename)` for display and validation, then generate `filename = sanitize_filename(original)` for Supabase storage.
- Added a second extension validation after sanitization so malformed names cannot lose or corrupt their extension before upload.
- Ensured `storage_path` is generated only from the sanitized storage filename.

# API Changes
- No endpoint paths, request shapes, or response contracts were changed.
- `POST /api/files/upload` still returns `filename`, `original`, `preview_url`, and `download_url`; `filename` is now the safe storage key while `original` remains the display name.

# Frontend Changes
- No frontend files were changed.
- Existing dashboard display behavior remains compatible because the UI already prefers `original_name` / `original` for user-facing filenames.

# Backend Changes
- Added reusable backend storage filename sanitization in `core.py`.
- Applied sanitization to all uploads handled by `POST /api/files/upload` before `get_storage_path()` and `upload_to_storage()`.
- Preserved existing preview, download, share, rename, delete, signed URL, authentication, and metadata flows.

# Security Impact
- Reduces storage-key injection and invalid object-key risk by preventing unsafe characters from reaching Supabase storage paths.
- Keeps path traversal protections intact through existing `safe_filename()` and route validations.
- Does not expose permanent public URLs or alter signed URL behavior.

# Database / Supabase Changes
- No schema, policy, bucket, storage, or table changes were made.
- New uploads store sanitized storage filenames in `files.filename` and `files.storage_path`.
- Original filenames continue to be stored in `files.original_name` for UI display.

# Testing Performed
- Ran Python syntax compilation for `backend/core.py` and `backend/routes/files.py`.
- Verified sanitizer output for:
  - `[Songs.info] 01 - Ee Raathale.mp3` -> `songs-info-01-ee-raathale.mp3`
  - `Report   Final (v2)#%.PDF` -> `report-final-v2.pdf`
  - Unicode filename with unsafe punctuation -> `file.txt`

# Remaining Issues
- Duplicate sanitized filenames can still collide because the existing upload flow does not use `generate_unique_filename()` or another collision-avoidance strategy.
- Full live upload testing against Supabase was not performed in this environment.

# Next Recommended Steps
- Add collision-safe storage names by appending a short unique suffix when a sanitized filename already exists.
- Add unit tests for `sanitize_filename()` and upload metadata behavior.
- Consider migrating older unsafe storage keys only if existing files exhibit access problems.
