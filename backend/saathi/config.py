"""Settings, read from the environment and .env files (backend/.env, then repo-root .env)."""
from __future__ import annotations

from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_BACKEND.parent / ".env"), str(_BACKEND / ".env.db"), str(_BACKEND / ".env")),
        extra="ignore",
    )

    # secrets
    openai_api_key: str = ""
    jev_api_key: str = ""
    admin_token: str = "dev-admin"

    # models
    openai_base_url: str = "https://api.openai.com/v1"
    openai_chat_model: str = "gpt-4o-mini"
    openai_asr_model: str = "gpt-4o-transcribe"
    openai_asr_fallback_model: str = "whisper-1"
    openai_tts_model: str = "gpt-4o-mini-tts"
    openai_tts_voice: str = "alloy"
    jev_model: str = "jev-latest"
    jev_base_url: str = "https://api.typesafe.ai"

    # infra
    database_url: str = "postgresql+asyncpg://dukaan:dukaan@127.0.0.1:5432/dukaan"
    cors_origins: str = "http://localhost:5173"
    # Amplify preview/branch URLs change per app and branch; allow them by pattern.
    cors_origin_regex: str = r"https://([a-z0-9-]+\.)*amplifyapp\.com"
    app_env: str = "dev"
    log_level: str = "INFO"
    demo_as_of: Optional[date] = None  # overrides app_settings.demo_as_of

    # thresholds
    jev_intent_min_conf: float = 0.60
    jev_accept_min_noul: float = 0.90
    jev_policy_block_noul: float = 0.50
    jev_frustration_handoff: float = 1.5
    jev_comprehension_min_noul: float = 0.80
    repay_cap_pct: float = 0.18
    timeout_asr_s: float = 6.0
    timeout_jev_s: float = 3.0
    timeout_llm_s: float = 6.0
    timeout_tts_s: float = 6.0

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
