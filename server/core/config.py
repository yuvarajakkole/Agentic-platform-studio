import base64
import hashlib
from pydantic_settings import BaseSettings
from cryptography.fernet import Fernet
from typing import Optional


class Settings(BaseSettings):
    mongo_uri: str
    mongo_db: str = "agenticdb"
    port: int = 8000
    encryption_key: Optional[str] = None
    cors_allow_origins: list[str] = ["*"]

    class Config:
        env_file = ".env"
        extra = "allow"

    @property
    def fernet(self) -> Fernet:
        """Returns the Fernet instance for encryption/decryption."""
        key_material = self.encryption_key or self.mongo_uri
        if not key_material:
            raise RuntimeError(
                """Cannot initialize Fernet:
                missing ENCRYPTION_KEY and MONGO_URI"""
            )

        # Derive a 32-byte base64 key reliably from the material
        digest = hashlib.sha256(key_material.encode()).digest()
        base64_key = base64.urlsafe_b64encode(digest)
        return Fernet(base64_key)


# Global settings instance
settings = Settings()
