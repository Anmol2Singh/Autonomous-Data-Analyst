from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Primary LLM Gateway (DeepSeek-V3.2 / Gemini / OpenAI-compatible)
    llm_provider_name: str = "google_gemini"
    llm_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    llm_api_key: str = ""
    fast_model: str = "gemini-3.5-flash-lite"
    reasoning_model: str = "gemini-3.5-flash"

    # Optional Fallback LLM Provider
    fallback_base_url: str = ""
    fallback_api_key: str = ""
    fallback_model: str = ""

    # Sandbox & Isolation
    sandbox_mode: str = "auto"  # "auto" | "docker" | "local" | "gvisor" | "microvm"
    sandbox_timeout_seconds: int = 30
    sandbox_memory_limit: str = "2048m"
    sandbox_cpus: float = 2.0
    sandbox_docker_image: str = "ada-sandbox:latest"

    # Loop Engineering Bounds (Paper Section VI-B: K_max in [3, 5], default 5)
    max_repair_iterations: int = 5
    levenshtein_halt_threshold: float = 0.85
    sample_prototype_fraction: float = 0.10


settings = Settings()
