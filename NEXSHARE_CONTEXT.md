# NEXSHARE CONTEXT

> Generated: 2026-05-05 | API Version: 4.0 | Storage Mode: Supabase-only

---

## Project Overview

**NexShare** is a full-stack file sharing and management platform that allows authenticated users to upload, download, delete, and manage files with public/private visibility controls. It features an admin panel for user management, system monitoring, and maintenance operations.

### Main Purpose
Provide a secure, self-hosted file sharing solution with role-based access control, email-verified registration, and centralized storage backed by Supabase.

### Core Features
- User registration with email verification (SMTP via Gmail)
- Bearer token + cookie-based session authentication
- File upload/download/delete with visibility controls (public/private)
- File rename (display name only, extension locked)
- Admin panel: user management, role promotion/demotion, activity history, online users, system stats
- Maintenance mode toggle (blocks all non-admin API routes)
- Automatic database backup scheduler (hourly JSON backups to Supabase storage)
- Login rate limiting (5 attempts per 60 seconds per IP)
- Activity history tracking for all file and auth operations
- Drag-and-drop file upload with visibility toggle
- Dark-themed UI with toast notifications

---

## Tech Stack

### Frontend
- Vanilla HTML5, CSS3, JavaScript (ES6+)
- No framework or build tool — static files served directly
- Shared utility module: `frontend/main.js` (Auth, API, Notify helpers)
- CSS custom properties (design tokens) for consistent theming
- Fetch API for all HTTP communication

### Backend
- **Python 3.11+**
- **FastAPI** — async web framework
- **Uvicorn** — ASGI server
- **Supabase Python SDK** — database and storage client
- **bcrypt** — password hashing
- **python-multipart** — file upload parsing
- **pydantic** — request body validation
- **python-dotenv** — environment configuration
- **smtplib** — email sending (Gmail SMTP)

### Database / Storage
- **Supabase PostgreSQL** — tables: `users`, `files`, `history`
- **Supabase Storage** — bucket: `nexshare-files`
- Dual Supabase clients: anon key (read) + service role key (admin writes)

### Authentication System
- Custom in-memory session store (`sessions` dict in `core.py`)
- Session tokens: 64-char hex strings (`secrets.token_hex(32)`)
- Session max age: 24 hours (`SESSION_MAX_AGE = 86400`)
- Session inactivity timeout: 30 minutes (only in `utils/session.py`, NOT used in `core.py`)
- Bearer token auth via `HTTPBearer` security scheme
- Session cookie set on login (`httponly=True, samesite="lax"`)
- Passwords hashed with bcrypt (salt rounds auto)

### Deployment Assumptions
- Local dev: `uvicorn` on `0.0.0.0:8000`
- Frontend served as static files (opened directly in browser or via any static server)
- API base URL hardcoded in frontend: `http://127.0.0.1:8000/api`
- CORS allows all origins (`allow_origins=["*"]`)
- Two virtual environments exist: root `venv/` and `backend/venv/`

---

## Project Structure

```
nexshare_new/
├── .vscode/
│   └── easycode.ignore
├── venv/                          # Root Python virtual env (unused, legacy)
├── backend/
│   ├── .env                       # Environment variables (secrets)
│   ├── .env.example               # Template for env vars
│   ├── requirements.txt           # Python dependencies
│   ├── core.py                    # Core module: auth, DB, storage, backup, sessions
│   ├── server.py                  # FastAPI app entry point (active server)
│   ├── routes/
│   │   ├── auth.py                # /api/login, /register, /logout, /verify, /me
│   │   ├── files.py               # /api/files (CRUD + upload + rename + preview)
│   │   └── admin.py               # /api/admin (stats, users, promote/demote, maintenance)
│   ├── services/
│   │   ├── storage.py             # Email verification service (SMTP)
│   │   └── supabase.py            # Supabase client setup + user CRUD (partially unused)
│   ├── utils/
│   │   ├── config.py              # Legacy config (upload_progress dict, old bucket name)
│   │   ├── security.py            # Standalone security helpers (bcrypt, validation)
│   │   ├── session.py             # Standalone session manager (with TTL, NOT used by core.py)
│   │   └── settings.py            # Central configuration constants
│   ├── uploads/                   # Legacy local upload directory (superseded by Supabase)
│   │   ├── public/20260429213429_60e6aa24.pdf
│   │   └── ITPD Ex 1.pdf
│   └── venv/                      # Backend Python virtual env (active)
├── frontend/
│   ├── main.js                    # Shared utilities: Auth, API, Notify, file helpers
│   ├── index.html                 # Legacy file manager page (simple, uses inline JS)
│   ├── dashboard.html             # Main user dashboard (full-featured, uses main.js)
│   ├── login.html                 # Login page
│   ├── register.html              # Registration page
│   ├── verify.html                # Email verification result page
│   └── admin.html                 # Admin panel (stats, users, activity)
```

### Key File Roles

| File | Purpose |
|------|---------|
| `backend/core.py` | Single source of truth: Supabase clients, session store, all DB operations, storage wrappers, backup scheduler, maintenance flag |
| `backend/server.py` | Active FastAPI app: mounts routers, CORS, health/mode endpoints, OpenAPI schema customization |
| `backend/utils/main.py` | Alternate server entry with maintenance middleware — NOT currently used (server.py is active) |
| `backend/routes/auth.py` | Authentication endpoints with Bearer token dependency injection |
| `backend/routes/files.py` | File CRUD with access control, visibility checks, storage integration |
| `backend/routes/admin.py` | Admin-only endpoints with `require_admin` middleware |
| `backend/services/storage.py` | Gmail SMTP email verification sending |
| `backend/services/supabase.py` | Alternative Supabase wrapper — defined but largely unused (core.py duplicates its functions) |
| `backend/utils/settings.py` | All configuration constants imported by core.py and server.py |
| `backend/utils/session.py` | More robust session implementation with TTL — NOT wired into core.py (core.py uses a simpler dict) |
| `backend/utils/security.py` | Standalone security functions — NOT imported by core.py (core.py defines its own copies) |
| `frontend/main.js` | Client-side modules: Auth (localStorage token mgmt), API (fetch wrapper), Notify (toast system), file utilities |
| `frontend/dashboard.html` | Primary user interface after login — upload, file grid, visibility toggle |
| `frontend/index.html` | Older/simpler file manager — uses inline JS, not main.js modules |
| `frontend/admin.html` | Admin dashboard with stats cards, user table, activity log |

---

## Backend Architecture

### API Structure
- FastAPI app with three router modules mounted under prefixes
- All protected routes use `HTTPBearer` dependency injection
- `get_current_user()` dependency resolves Bearer token to username via `core.get_session_user()`
- `require_admin()` wraps `get_current_user()` and checks `core.is_admin()`

### Authentication Flow
1. **Registration** → POST `/api/register` → validates input → hashes password → inserts into `users` table with `email_verified=false` and `verify_token` → sends SMTP verification email
2. **Verification** → GET `/api/verify?token=...` → finds user by token → sets `email_verified=true`, clears token
3. **Login** → POST `/api/login` → checks rate limit → verifies bcrypt password → checks `email_verified` → creates session token → sets cookie + returns `access_token` in JSON
4. **Authenticated Request** → Bearer token in `Authorization` header → `get_current_user()` looks up token in `sessions` dict → returns username or 401
5. **Logout** → POST `/api/logout` → reads session cookie → records history → deletes cookie

### Session Handling
- **Active implementation** (`core.py`): Simple flat dict `sessions = {token: username}`. No TTL, no inactivity tracking. Sessions persist until server restart or explicit destroy.
- **Unused implementation** (`utils/session.py`): Rich session with `SESSION_MAX_AGE` (24h), inactivity timeout (30min), and cleanup of expired sessions on creation. Not wired in.
- Token format: 64-character hex string from `secrets.token_hex(32)`
- Sessions are stored in process memory — lost on server restart
- Login attempts tracked per IP in `login_attempts` dict (sliding 60-second window)
- Online users tracked in `online_users` dict with timestamps (5-minute activity window)

### Maintenance Mode System
- Global boolean `maintenance_mode` in `core.py` (default: `False`)
- Toggle via POST `/api/admin/maintenance?mode=true|false` (admin only)
- **Note**: The maintenance middleware exists in `utils/main.py` but `server.py` does NOT include it. Maintenance mode is stored but not actively enforced in the active server.
- When active, would block all routes except `/api/admin/*` with 503 response

### Admin System
- Admin role stored in `users.role` column (values: `"admin"` or `"user"`)
- `is_admin(username)` checks DB for `role == "admin"`
- Admin capabilities:
  - View all files (including private files of all users)
  - Delete any file
  - Rename any file
  - List all users with file counts
  - Promote/demote users
  - View system stats (user count, file count, total storage)
  - View activity history
  - View online users
  - Toggle maintenance mode

### Upload Flow
1. Client sends multipart form with `file` and optional `visibility` (default: "public")
2. `safe_filename()` sanitizes the original filename
3. `allowed_extension()` validates against `ALLOWED_EXTENSIONS` whitelist
4. File content read into memory (`await file.read()`)
5. Size checked against `MAX_FILE_SIZE` (100MB)
6. Storage path generated: `{user}/{visibility}/{filename}`
7. File uploaded to Supabase storage bucket
8. Metadata saved to `files` table via upsert (conflict on `filename`)
9. History record inserted
10. Download URL generated and returned

### File Visibility System
- **Public files**: Visible to all authenticated users. Download URLs are public URLs.
- **Private files**: Visible only to owner and admins. Download URLs are signed URLs (1-hour expiry).
- Access enforced at API level: `list_files`, `download_file`, `delete_file`, `rename_file` all check `visibility`, `owner`, and `is_admin()`.
- List endpoint: always returns all public files; private files only returned if `owner == user` or `is_admin(user)`.

### Supabase Integration
- **Anon client** (`supabase`): Initialized with `SUPABASE_KEY`. Used for reads.
- **Admin client** (`supabase_admin`): Initialized with `SUPABASE_SERVICE_KEY` or `SUPABASE_SERVICE_ROLE_KEY`. Used for writes/overrides. Fallback pattern: `(supabase_admin or supabase)` for all operations.
- Two clients initialized at module load in `core.py`
- `services/supabase.py` also initializes clients but is largely unused

### Storage Path Format
```
{username}/public/{unique_filename}
{username}/private/{unique_filename}
backups/backup_{YYYYMMDD_HHMMSS}.json
```

Where `unique_filename` = `{YYYYMMDDHHMMSS}_{uuid8}.{ext}` (generated by `generate_unique_filename()`)

**Note**: The `generate_unique_filename()` function exists but is NOT used in the upload flow. The upload flow uses `safe_filename(original)` directly, which means duplicate original filenames from the same user will collide. The metadata upsert will overwrite existing records.

### File Metadata Handling
- `files` table stores: `filename`, `original_name`, `size`, `owner`, `visibility`, `storage_path`, `created_at`
- Upsert on conflict with `filename` as primary key
- `storage_path` is pre-computed and stored (avoids re-computation)
- `original_name` is the display name shown to users (can be renamed without affecting storage)
- `created_at` stored as ISO format datetime string

### History System
- `history` table stores: `user_name`, `action`, `file`, `size`, `created_at` (auto)
- Tracked actions: `login`, `logout`, `upload`, `download`, `delete`, `rename`, `preview`, `promoted_to_admin`, `demoted_to_user`
- Admin panel displays last 50 entries; `/api/admin/history` supports configurable `limit`
- Ordered by `created_at DESC`

### Backup System
- Automated via daemon thread in `start_backup_scheduler()`
- Interval: `BACKUP_INTERVAL = 3600` (1 hour)
- Can be disabled with `BACKUP_ENABLED=false` env var
- Backup contains: timestamp, all users, all files, last 1000 history entries
- Stored as JSON in Supabase storage at `backups/backup_{YYYYMMDD_HHMMSS}.json`
- No cleanup of old backups (accumulates indefinitely)

---

## Frontend Architecture

### Page Structure
| Page | Purpose | Auth Required |
|------|---------|---------------|
| `login.html` | User login form | No (redirects to dashboard if logged in) |
| `register.html` | User registration form | No (redirects to dashboard if logged in) |
| `verify.html` | Email verification result | No |
| `dashboard.html` | Main file management UI | Yes |
| `admin.html` | Admin panel | Yes + admin role |
| `index.html` | Legacy file manager | Yes (uses inline JS, not main.js) |

### Auth Flow (Frontend)
1. User visits `login.html` → if `Auth.isLoggedIn()`, redirects to `dashboard.html`
2. On successful login, `Auth.login(token, username, role)` stores three keys in localStorage
3. `dashboard.html` calls `Auth.requireAuth()` on load → redirects to `login.html` if no token
4. All API calls include `Authorization: Bearer <token>` header via `API.getHeaders()`
5. On 401 response, `API.request()` auto-logs out and redirects to login
6. Logout clears all three localStorage keys

### localStorage Usage
| Key | Value | Purpose |
|-----|-------|---------|
| `nexshare_token` | Session token string | Authentication |
| `nexshare_username` | Username string | Display name |
| `nexshare_role` | `"user"` or `"admin"` | Role-based UI (admin link visibility) |

**Note**: `index.html` uses different keys: `token`, `username` (not the `nexshare_` prefix). This is an inconsistency — `index.html` uses its own inline auth logic instead of the `Auth` module.

### API Wrapper System (`main.js`)
- `API_BASE = 'http://127.0.0.1:8000/api'` — hardcoded, needs to be configurable for production
- `API.request(endpoint, options)` — central fetch wrapper:
  - Automatically adds Bearer auth header
  - Strips `Content-Type` for FormData
  - Handles 401 → auto logout + redirect
  - Handles 403 → throws error
  - Catches `Failed to fetch` → "Cannot connect to server"
- `API.get(endpoint)`, `API.post(endpoint, body)`, `API.delete(endpoint)`, `API.put(endpoint, body)` — HTTP method shortcuts
- `API.post()` handles both JSON and FormData bodies intelligently

### Notification System (`main.js`)
- `Notify` module creates a fixed-position toast container at bottom-right
- Three types: `success` (green `#10b981`), `error` (red `#ef4444`), `warning` (amber `#f59e0b`)
- Animates in with slide-from-right, auto-removes after 3 seconds
- `index.html` and `login.html` use their own inline toast implementations (duplicate code)

### Dashboard Flow
1. Page load → `Auth.requireAuth()` → shows admin link if admin
2. `loadFiles()` fetches `/api/files` → renders file cards in grid
3. Upload: select file via click or drag-drop → preview shows file info → toggle visibility → upload
4. Progress bar shows simulated progress (no real progress events from Fetch API)
5. File cards show: icon, original name, visibility badge, size, owner, download/delete buttons
6. Download: fetches via API → creates blob URL → triggers download
7. Delete: confirms → calls DELETE endpoint → reloads file list

### Current UI Design System
- **Theme**: Dark mode only
- **CSS Custom Properties**:
  ```
  --bg-primary: #0a0a0f
  --bg-secondary: #12121a
  --bg-card: #16161e
  --accent: #10b981 (emerald green)
  --accent-hover: #059669
  --text-primary: #f1f5f9
  --text-secondary: #94a3b8
  --text-muted: #64748b
  --danger: #ef4444
  --warning: #f59e0b
  --border: #27272a
  ```
- **Font**: Inter (system fallback: -apple-system, BlinkMacSystemFont, sans-serif)
- **Border radius**: 8-16px (rounded, modern)
- **Layout**: Max-width containers, CSS Grid for file cards
- **Components**: Cards with hover effects, badges, toggle switches, progress bars, tables, stat cards

---

## API Endpoints

### Health / Info (No Auth)
| Method | Route | Purpose | Auth |
|--------|-------|---------|------|
| GET | `/` | API info, version, storage mode | None |
| GET | `/api/health` | Health check with DB status | None |
| GET | `/api/mode` | Storage mode and bucket info | None |

### Authentication (No Auth for login/register/verify)
| Method | Route | Purpose | Auth |
|--------|-------|---------|------|
| POST | `/api/login` | Authenticate user, create session, set cookie | None |
| POST | `/api/register` | Create new account, send verification email | None |
| GET | `/api/verify` | Verify email via token from link | None |
| POST | `/api/logout` | Logout user, clear cookie | Cookie session |
| GET | `/api/me` | Get current user info | Bearer token |
| GET | `/api/debug-auth` | Debug endpoint (echoes token info) | Bearer token |

### Files (Auth Required)
| Method | Route | Purpose | Auth |
|--------|-------|---------|------|
| GET | `/api/files` | List files (public + own private; all if admin) | Bearer token |
| GET | `/api/files/{filename}` | Download file (redirect to storage URL) | Bearer token |
| GET | `/api/files/preview/{filename}` | Preview file (redirect to storage URL) | Bearer token |
| POST | `/api/files/upload` | Upload file with visibility setting | Bearer token |
| DELETE | `/api/files/{filename}` | Delete file (owner or admin only) | Bearer token |
| PUT | `/api/files/{filename}/rename` | Rename file display name (extension locked) | Bearer token |

### Admin (Auth + Admin Required)
| Method | Route | Purpose | Auth |
|--------|-------|---------|------|
| GET | `/api/admin` | Admin dashboard: stats, activity, online users | Admin |
| GET | `/api/admin/users` | List all users with file counts | Admin |
| POST | `/api/admin/promote` | Promote user to admin | Admin |
| POST | `/api/admin/demote` | Demote admin to user | Admin |
| GET | `/api/admin/history` | Get activity history (configurable limit) | Admin |
| GET | `/api/admin/stats` | Get system stats and online users | Admin |
| GET | `/api/admin/online` | Get list of online users | Admin |
| POST | `/api/admin/maintenance` | Toggle maintenance mode on/off | Admin |

---

## Security Features

### Extension Validation
- Whitelist-based: only extensions in `ALLOWED_EXTENSIONS` are accepted
- Checked via `allowed_extension()` which extracts extension with `rsplit(".", 1)[-1].lower()`
- Extensions: `png, jpg, jpeg, gif, pdf, txt, mp4, mp3, zip, docx, doc, xlsx, xls, ppt, pptx`
- MIME type detected via `mimetypes.guess_type()` for storage upload (falls back to `application/octet-stream`)

### Filename Sanitization
- `safe_filename()`:
  - Replaces backslashes with forward slashes, takes last path segment
  - Removes: `<>:"/\|?*` and control characters (`\x00-\x1f`)
  - Prefixes with `_` if starts with `.`
  - Strips trailing dots and spaces
  - Truncates to 255 characters
- Path traversal protection: `..` and leading `/` checked in download/delete/rename routes
- Username sanitization: only `a-zA-Z0-9_@.` allowed, max 32 chars

### Access Control
- **Authentication**: Bearer token required for all file and admin endpoints
- **Authorization**:
  - File download/delete/rename: owner or admin only for private files
  - File listing: public files visible to all; private files only to owner or admin
  - Admin endpoints: `require_admin()` dependency checks role in DB
- **Email verification**: Must verify email before first login

### Admin Protection
- `require_admin()` dependency: resolves current user, then checks `is_admin()` against DB
- Returns 403 if not admin
- Admin link in dashboard UI only shown if `Auth.isAdmin()` returns true
- Admin panel redirects to dashboard on 403

### Maintenance Middleware
- Defined in `utils/main.py` but NOT active in `server.py`
- When active, would intercept all requests, return 503 for non-admin routes
- Admin routes (`/api/admin/*`) bypass the check
- Current status: **stored in core.py but not enforced** (gap)

### Private/Public File Rules
- Public files: anyone with a valid session can see and download
- Private files: only owner and admins can see and download
- Public files get public URLs; private files get signed URLs (1-hour expiry)
- Visibility is set at upload time, cannot be changed after upload
- Rename only changes `original_name`, not the actual storage filename or visibility

### Rename Restrictions
- File extension cannot be changed (validated: `old_ext != new_ext` → 400)
- Both old and new names passed through `safe_filename()`
- Only updates `original_name` in DB — storage file is NOT moved/renamed
- Owner or admin only

---

## Current Completed Features

### Authentication
- [x] User registration with validation (username, email, password strength, phone)
- [x] Email verification via SMTP (Gmail)
- [x] Login with bcrypt password verification
- [x] Session management (in-memory token store)
- [x] Logout with history tracking
- [x] Login rate limiting (5 attempts/60s per IP)
- [x] "Remember me" via cookie + localStorage token
- [x] Auto-redirect if already logged in (login/register pages)

### File Management
- [x] File upload (multipart form, drag-and-drop support)
- [x] File download (redirect to storage URL)
- [x] File preview (redirect to storage URL)
- [x] File delete (owner/admin only)
- [x] File rename (display name, extension locked)
- [x] Public/private visibility at upload
- [x] File listing with visibility filtering
- [x] File size limit enforcement (100MB)
- [x] Extension whitelist validation
- [x] Filename sanitization

### Admin Panel
- [x] System stats (users, files, storage)
- [x] User list with file counts
- [x] Promote/demote users
- [x] Activity history viewer
- [x] Online users display
- [x] Maintenance mode toggle endpoint

### Infrastructure
- [x] Supabase storage integration
- [x] Supabase database integration (3 tables)
- [x] Auto backup scheduler (hourly)
- [x] CORS middleware
- [x] Health check endpoint
- [x] OpenAPI schema with Bearer auth
- [x] Activity history logging

### Frontend
- [x] Login page with form validation
- [x] Registration page with validation
- [x] Email verification page
- [x] Dashboard with upload, file grid, visibility toggle
- [x] Admin panel with stats, user management, activity log
- [x] Toast notification system
- [x] File type icons
- [x] Drag-and-drop upload
- [x] Progress bar (simulated)
- [x] Dark theme UI

---

## Pending Features

### Partially Implemented
- [ ] **Maintenance mode enforcement** — toggle exists but middleware not wired into active server (`server.py`)
- [ ] **Session TTL / inactivity timeout** — robust implementation exists in `utils/session.py` but `core.py` uses a simpler version without expiry
- [ ] **Duplicate filename handling** — `generate_unique_filename()` exists but is not used; uploads use original sanitized name which can collide
- [ ] **User storage quota enforcement** — `MAX_USER_STORAGE` defined but never checked
- [ ] **Upload progress** — frontend shows a bar but Fetch API doesn't support real upload progress (needs XMLHttpRequest)
- [ ] **Password change / forgot password** — not implemented
- [ ] **Visibility change after upload** — not implemented
- [ ] **File search / filtering / sorting** — not implemented
- [ ] **Pagination** — not implemented (all files loaded at once)
- [ ] **File sharing via link** — not implemented (public files visible to all authenticated users, not shareable with unauthenticated users)
- [ ] **Bulk operations** (multi-select delete, download) — not implemented
- [ ] **File thumbnails / image previews** — not implemented
- [ ] **User profile / settings page** — not implemented
- [ ] **Admin: user deletion** — `delete_user` exists in `services/supabase.py` but not exposed in admin routes
- [ ] **Admin: force password reset** — `force_pw_change` and `clear_force_pw_change` exist in `services/supabase.py` but not wired
- [ ] **Backup rotation / cleanup** — old backups accumulate indefinitely
- [ ] **Email: resend verification** — not implemented
- [ ] **Two-factor authentication** — not implemented

### Completely Missing
- [ ] Production-grade session storage (Redis, DB-backed)
- [ ] Real-time notifications / WebSocket support
- [ ] File versioning
- [ ] Audit log export
- [ ] API rate limiting (beyond login)
- [ ] Input sanitization on all endpoints (some fields lack validation)
- [ ] Mobile-responsive design optimization
- [ ] Accessibility (ARIA labels, keyboard navigation)
- [ ] Error boundary / retry mechanisms in frontend
- [ ] API base URL configuration (hardcoded `127.0.0.1:8000`)
- [ ] HTTPS enforcement
- [ ] File virus scanning
- [ ] Analytics / usage metrics

---

## Known Issues / TODO

### Duplicate Filename Collision
- **Issue**: `generate_unique_filename()` generates `YYYYMMDDHHMMSS_uuid8.ext` but is NOT called in the upload flow. Upload uses `safe_filename(original)` directly.
- **Impact**: If user A uploads `report.pdf` twice, the second upload overwrites the first in storage AND metadata (upsert on `filename`). The original file is lost.
- **Fix**: Call `generate_unique_filename()` before upload, store original name separately (already done), or use a different collision strategy.

### Frontend Dashboard Improvements
- `index.html` is a duplicate/simpler version of `dashboard.html` with inline JS instead of using `main.js` modules. Should be removed or consolidated.
- `index.html` uses different localStorage keys (`token` vs `nexshare_token`) — inconsistent with Auth module.
- File cards in `index.html` show only the raw `filename` (UUID-style), not `original_name`.
- No file search, filter by visibility, or sort by date/size.
- No pagination — all files loaded at once.
- Rename functionality exists in API but is NOT exposed in any frontend page.
- No download progress indication.
- Cancel upload button exists but doesn't actually cancel the fetch request.

### Mobile Responsiveness
- CSS uses `grid-template-columns: repeat(auto-fill, minmax(280px, 1fr))` which is somewhat responsive but not optimized.
- Navbar does not collapse on small screens.
- Admin table overflows horizontally on mobile.
- No viewport-optimized touch targets.
- No `<meta name="viewport">` issues (it is set), but layout needs media queries.

### Upload Progress UI
- Progress bar shows instant 0% → 100% jump because Fetch API doesn't support upload progress events.
- Needs `XMLHttpRequest` or a custom progress tracking approach for real progress.
- No byte-level speed/ETA display.

### Session Persistence
- Sessions are in-memory — all users logged out on server restart.
- No session persistence across deployments.
- `core.py` session implementation lacks TTL/inactivity timeout that `utils/session.py` provides.
- Cookie `max_age=86400` but in-memory session has no corresponding expiry.

### Code Duplication
- `get_current_user()` is defined identically in all three route files (`auth.py`, `files.py`, `admin.py`) — should be a shared dependency.
- `core.py` and `utils/security.py` both define `hash_password`, `verify_password`, `sanitize_username`, `is_strong_password`.
- `core.py` and `services/supabase.py` both define Supabase client initialization and user CRUD functions.
- Toast/notification code duplicated in `index.html` and `login.html` vs `main.js` Notify module.
- CSS design tokens duplicated across all HTML files instead of shared stylesheet.

### Security Concerns
- CORS allows all origins (`*`) — should be restricted in production.
- No CSRF protection (cookie-based sessions vulnerable if CORS is opened).
- Bearer tokens logged in console: `print(f"[AUTH] TOKEN RECEIVED: {token[:30]}...")` — token leakage in logs.
- No input length limits on all form fields (only username has length check).
- `services/supabase.py` logs warning about missing service role key but `core.py` silently fails.
- Phone numbers hardcoded to `+91` prefix (India-specific).
- No password reset or account recovery flow.

### Other Issues
- `utils/config.py` has `BUCKET_NAME = "nexshare"` (old name) while `settings.py` has `BUCKET_NAME = "nexshare-files"` (current). `core.py` imports from `settings.py` so the config.py value is stale.
- `utils/main.py` is an alternate server entry point with maintenance middleware but is unused. Dead code.
- `uploads/` directory contains legacy local files — no longer used in Supabase-only mode.
- No logging configuration beyond basic `logging.basicConfig(level=logging.INFO)`.
- No error handling for Supabase connection failures (graceful degradation).
- Backup thread is daemon — backups stop on server exit without final backup.

---

## Coding Standards

### Backend Conventions
- **Imports**: Standard library → third-party → local modules, separated by blank lines
- **Error handling**: `try/except` returning `None` or `False` on failure, with `print()` for debugging
- **Logging**: `print()` statements used extensively for debugging; `logging.getLogger()` used in route files
- **Naming**: `snake_case` for functions and variables, `UPPER_CASE` for constants
- **Docstrings**: Not used consistently
- **Type hints**: Partial — used in some functions (`core.py` session functions) but not everywhere
- **Pydantic models**: Used for request bodies (`LoginRequest`, `RegisterRequest`)
- **Response format**: `JSONResponse(content={...})` or plain dict (auto-serialized by FastAPI)
- **HTTP errors**: `HTTPException(status_code=..., detail="...")` for error responses

### Frontend Conventions
- **Modules**: `Auth`, `API`, `Notify` as global objects with methods
- **Event handling**: `addEventListener` preferred over inline handlers (except in `index.html`)
- **Async/await**: Used consistently for API calls
- **Error handling**: `try/catch` with `Notify.error()` or inline `showError()`
- **CSS**: Inline `<style>` blocks in each HTML file, not external stylesheets
- **Design tokens**: CSS custom properties defined in `:root` of each file
- **Variable naming**: `camelCase` for JS variables and functions
- **DOM manipulation**: `document.getElementById`, `element.classList`, `innerHTML` for rendering

### File Organization
- Backend: routes/ for endpoints, services/ for external integrations, utils/ for helpers/config
- Frontend: flat structure — all HTML files in root of `frontend/`, single `main.js` shared module
- No build step, no bundler, no package.json for frontend

---

## Environment Variables

| Variable | Required | Purpose | Example |
|----------|----------|---------|---------|
| `SUPABASE_URL` | Yes | Supabase project URL | `https://xxxxx.supabase.co` |
| `SUPABASE_KEY` | Yes | Supabase anon/public key | `eyJhbG...` |
| `SUPABASE_SERVICE_KEY` | Yes | Supabase service role key (overrides `SUPABASE_SERVICE_ROLE_KEY`) | `eyJhbG...` |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Alternative service role key name | `eyJhbG...` |
| `EMAIL_ADDRESS` | No | Gmail address for sending verification emails | `user@gmail.com` |
| `EMAIL_PASSWORD` | No | Gmail app password (not account password) | `abcd efgh ijkl mnop` |
| `BASE_URL` | No | Base URL for verification email links | `http://127.0.0.1:8000` |
| `PORT` | No | Server port (default: 8000 from settings.py) | `8000` |
| `BACKUP_ENABLED` | No | Enable/disable backup scheduler (default: "true") | `false` |

### Hardcoded Constants (in `utils/settings.py`)
| Constant | Value | Purpose |
|----------|-------|---------|
| `STORAGE_MODE` | `"supabase"` | Storage backend mode |
| `BUCKET_NAME` | `"nexshare-files"` | Supabase storage bucket |
| `MAX_FILE_SIZE` | `104857600` (100MB) | Max upload size |
| `MAX_USER_STORAGE` | `1073741824` (1GB) | Per-user storage quota (unenforced) |
| `SESSION_MAX_AGE` | `86400` (24h) | Session max lifetime |
| `SESSION_INACTIVITY` | `1800` (30min) | Session inactivity timeout |
| `HOST` | `"0.0.0.0"` | Server bind address |
| `PORT` | `8000` | Server port |
| `BACKUP_INTERVAL` | `3600` (1h) | Backup frequency |
| `BACKUP_MAX_RETRIES` | `3` | Backup retry count (defined but unused) |
| `ALLOWED_EXTENSIONS` | 15 extensions | File type whitelist |
| `LOGIN_MAX_ATTEMPTS` | `5` | Rate limit threshold (defined but unused in core.py) |
| `LOGIN_LOCKOUT_TIME` | `60` (seconds) | Rate lockout window |

---

## Supabase Setup

### Storage Bucket
- **Name**: `nexshare-files`
- **Path structure**:
  ```
  {username}/public/{filename}    — Public files
  {username}/private/{filename}   — Private files
  backups/backup_{YYYYMMDD_HHMMSS}.json  — Automated backups
  ```

### Database Tables

#### `users`
| Column | Type | Notes |
|--------|------|-------|
| `username` | text | Primary identifier, unique |
| `password` | text | bcrypt hash |
| `email` | text | Unique, used for verification |
| `phone` | text | Stored as `+91{10digits}` |
| `role` | text | `"user"` or `"admin"` |
| `email_verified` | boolean | Must be true to login |
| `verify_token` | text | One-time token, cleared after verification |
| `created_at` | timestamp | Auto-inserted by Supabase |
| `force_pw_change` | boolean | (defined in services/supabase.py but not used in core.py) |

#### `files`
| Column | Type | Notes |
|--------|------|-------|
| `filename` | text | Unique identifier (storage filename) |
| `original_name` | text | Display name shown to users |
| `size` | integer | File size in bytes |
| `owner` | text | Username of uploader |
| `visibility` | text | `"public"` or `"private"` |
| `storage_path` | text | Full path in Supabase storage |
| `created_at` | text | ISO format datetime string |

#### `history`
| Column | Type | Notes |
|--------|------|-------|
| `user_name` | text | Username who performed action |
| `action` | text | Action type (login, upload, download, etc.) |
| `file` | text | Filename involved (empty for auth actions) |
| `size` | integer | File size in bytes (0 for non-file actions) |
| `created_at` | timestamp | Auto-inserted by Supabase |

### Expected Row Level Security (RLS) Policies
Since the backend uses the service role key for all operations (bypassing RLS), the following policies are recommended but may not be configured:

- **users table**: Users can only read their own row; admins can read all
- **files table**: Public files readable by all authenticated users; private files readable only by owner; owners can insert/update/delete their own files; admins can do all operations
- **history table**: Read-only for admins; users can only read their own history
- **Storage bucket**: Public files readable by anyone; private files readable only by authenticated owner; all authenticated users can upload to their own path

**Note**: Current backend bypasses RLS entirely by using the service role key. If RLS is enabled, the backend would need to be updated to use row-level policies correctly or continue using the service key.

---

## Recommended Next Steps

### Priority 1 — Critical Fixes
1. **Fix duplicate filename collisions** — Use `generate_unique_filename()` in upload flow or implement a collision-avoidance strategy (append counter, or always use unique IDs)
2. **Wire maintenance middleware into `server.py`** — The toggle exists but has no effect
3. **Consolidate `get_current_user()` dependency** — Extract to a shared module, remove triple duplication across route files
4. **Merge session implementations** — Replace simple dict in `core.py` with TTL-based version from `utils/session.py`
5. **Remove or consolidate `index.html`** — Either delete it or make it redirect to `dashboard.html`
6. **Remove token logging** — Stop printing bearer tokens in console output (security risk)

### Priority 2 — Important Improvements
7. **Add rename UI to dashboard** — API exists but no frontend button/form for renaming
8. **Enforce storage quotas** — Check `MAX_USER_STORAGE` before allowing uploads
9. **Add pagination to file listing** — Prevent loading all files at once
10. **Implement real upload progress** — Replace Fetch with XMLHttpRequest for progress events
11. **Add user deletion to admin panel** — `delete_user` exists but not exposed
12. **Add password change flow** — Allow users to change password from dashboard
13. **Make API base URL configurable** — Move from hardcoded `127.0.0.1:8000` to a config variable
14. **Restrict CORS origins** — Replace `*` with specific allowed origins for production

### Priority 3 — Feature Additions
15. **Add file search and filtering** — Search by name, filter by visibility/owner/type
16. **Add visibility change** — Allow changing public ↔ private after upload
17. **Implement backup rotation** — Delete backups older than N days
18. **Add file sharing via public link** — Generate shareable links for unauthenticated access
19. **Add user profile/settings page** — Email change, phone change, avatar
20. **Add forgot password / password reset** — Email-based reset flow
21. **Add bulk operations** — Multi-select for delete/download
22. **Add image thumbnails** — Generate and display thumbnails for images

### Priority 4 — Architecture & DevEx
23. **Extract shared CSS** — Create a single `styles.css` file used by all pages
24. **Add proper logging configuration** — Replace `print()` with structured logging
25. **Add database migrations** — Track schema changes
26. **Add tests** — Unit tests for core functions, integration tests for API endpoints
27. **Add Docker support** — Dockerfile and docker-compose for easy deployment
28. **Add CI/CD pipeline** — Automated testing and deployment
29. **Move to persistent session storage** — Redis or database-backed sessions
30. **Add input validation middleware** — Validate and sanitize all inputs at the route level
