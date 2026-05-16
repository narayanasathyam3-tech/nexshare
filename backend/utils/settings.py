# NexShare Backend Configuration

# Storage Mode: "supabase" (100% Supabase-only)
STORAGE_MODE = "supabase"
BUCKET_NAME = "nexshare-files"

# File Limits
MAX_FILE_SIZE = 100 * 1024 * 1024  # 100MB
MAX_USER_STORAGE = 1024 * 1024 * 1024  # 1GB

# Session
SESSION_MAX_AGE = 86400  # 24 hours
SESSION_INACTIVITY = 1800  # 30 minutes

# Server
HOST = "0.0.0.0"
PORT = 8000

# Allowed Extensions
ALLOWED_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "pdf", "txt", "mp4", "mp3", "zip", "docx", "doc", "xlsx", "xls", "ppt", "pptx"]

# Backup Settings
BACKUP_ENABLED = True
BACKUP_INTERVAL = 3600  # 1 hour
BACKUP_MAX_RETRIES = 3

# Maintenance Mode
MAINTENANCE_MODE = False

# Rate Limiting
LOGIN_MAX_ATTEMPTS = 5
LOGIN_LOCKOUT_TIME = 60  # seconds