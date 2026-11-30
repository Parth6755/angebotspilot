from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore", str_strip_whitespace=True)

    database_url: str = ""  # postgresql://... ; empty means local SQLite
    data_dir: Path = ROOT / "data"

    # Any OpenAI compatible endpoint (OpenAI, Gemini, Mistral, Groq, OpenRouter).
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = ""
    llm_daily_calls: int = 200

    inquiries_per_ip_per_day: int = 40
    retention_hours: int = 24
    max_upload_mb: int = 8
    static_dir: Path = ROOT.parent / "frontend" / "dist"
    secure_cookie: bool = False

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key and self.llm_model)


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
