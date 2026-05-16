import os
import re
import logging
import smtplib
from email.mime.text import MIMEText
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("nexshare_api")

EMAIL_ADDRESS = os.getenv("EMAIL_ADDRESS")
EMAIL_PASSWORD = os.getenv("EMAIL_PASSWORD")
EMAIL_ENABLED = bool(EMAIL_ADDRESS and EMAIL_PASSWORD)

def send_verification_email(to_email: str, token: str, base_url: str = None):
    """Send verification email"""
    if base_url is None:
        base_url = os.getenv("BASE_URL", "").rstrip("/")
        if not base_url:
            logger.warning("[EMAIL] BASE_URL is not configured; verification links may need manual API confirmation")
            base_url = ""
    
    if not EMAIL_ENABLED:
        logger.warning("[EMAIL] Not configured - skipping verification email")
        return True
    
    try:
        verify_link = f"{base_url}/api/verify?token={token}" if base_url else f"/api/verify?token={token}"
        
        html_content = f"""
        <html>
        <body style="font-family: Arial, sans-serif; background: #0a0a0f; color: #f1f5f9; padding: 20px;">
            <div style="max-width: 500px; margin: 0 auto; background: #12121a; border-radius: 16px; padding: 32px;">
                <h2 style="color: #10b981; text-align: center;">Welcome to NexShare!</h2>
                <p style="color: #94a3b8; line-height: 1.6;">Thank you for registering. Please click the button below to verify your email address.</p>
                <div style="text-align: center; margin: 24px 0;">
                    <a href="{verify_link}" style="display: inline-block; background: linear-gradient(135deg, #10b981, #06b6d4); color: white; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: bold;">Verify Email</a>
                </div>
                <p style="color: #64748b; font-size: 12px;">Or copy this link:<br>{verify_link}</p>
                <hr style="border: none; border-top: 1px solid #27272a; margin: 20px 0;">
                <p style="color: #64748b; font-size: 11px;">If you didn't create an account, ignore this email.</p>
            </div>
        </body>
        </html>
        """
        
        msg = MIMEText(html_content, "html")
        msg["Subject"] = "Verify your NexShare account"
        msg["From"] = EMAIL_ADDRESS
        msg["To"] = to_email
        
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
            server.login(EMAIL_ADDRESS, EMAIL_PASSWORD)
            server.send_message(msg)
        
        logger.info(f"[EMAIL] Verification email sent to {to_email}")
        return True
    
    except Exception as e:
        logger.error(f"[EMAIL] Send failed: {e}")
        return False
