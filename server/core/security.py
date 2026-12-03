import os
import logging
from cryptography.fernet import Fernet

logger = logging.getLogger(__name__)


def _get_fernet() -> Fernet:
    """Return a Fernet instance using the ENCRYPTION_KEY env var."""
    key = os.getenv("ENCRYPTION_KEY")
    if not key:
        # Auto-generate and warn (NOT for production — set ENCRYPTION_KEY in .env)
        key = Fernet.generate_key().decode()
        os.environ["ENCRYPTION_KEY"] = key
        logger.warning(
            "ENCRYPTION_KEY not set — auto-generated a key for this session. "
            "Set ENCRYPTION_KEY in .env for persistent encryption."
        )
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_api_key(plaintext: str) -> str:
    """Encrypt an API key for storage."""
    return _get_fernet().encrypt(plaintext.encode()).decode()


def decrypt_api_key(ciphertext: str) -> str:
    """Decrypt an API key from storage."""
    try:
        return _get_fernet().decrypt(ciphertext.encode()).decode()
    except Exception:
        logger.error("Failed to decrypt API key — ENCRYPTION_KEY may have changed")
        return ""


def mask_api_key(key: str) -> str:
    """Mask an API key for frontend display: show first 4 and last 4 chars."""
    if not key or len(key) < 10:
        return "••••••••"
    return f"{key[:4]}••••••••{key[-4:]}"
