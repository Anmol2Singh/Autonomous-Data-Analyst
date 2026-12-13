"""Centralized AI Provider Abstraction (DeepSeek-V3.2 / Gemini / OpenAI-compatible)."""

from __future__ import annotations

import asyncio
import json
import re
import time
from dataclasses import dataclass
from typing import Any, AsyncIterator, Literal

import httpx
from openai import AsyncOpenAI

from app.config import settings

ModelTier = Literal["fast", "reasoning"]


@dataclass
class LLMResponse:
    content: str
    model: str
    tier: ModelTier
    latency_ms: float
    provider: str = "openai_compatible"
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    used_fallback: bool = False


def mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 4:
        return "••••"
    return "••••" + key[-4:]


class LLMClient:
    """Server-side AI provider abstraction with fallback, token tracking & streaming."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
    ) -> None:
        self._explicit_api_key = api_key
        self._explicit_base_url = base_url
        self._client: AsyncOpenAI | None = None
        self._client_key_sig: tuple[str, str] | None = None
        self._fallback_client: AsyncOpenAI | None = None

    @property
    def _api_key(self) -> str:
        return self._explicit_api_key or settings.llm_api_key

    @property
    def _base_url(self) -> str:
        return self._explicit_base_url or settings.llm_base_url

    def _get_client(self) -> AsyncOpenAI:
        key = self._api_key
        url = self._base_url
        if not key:
            raise RuntimeError("LLM_API_KEY is not configured in backend/.env or Settings")
        sig = (key, url)
        if self._client is None or self._client_key_sig != sig:
            self._client = AsyncOpenAI(
                api_key=key,
                base_url=url,
                timeout=20.0,
                max_retries=0,
            )
            self._client_key_sig = sig
        return self._client

    def _get_fallback_client(self) -> AsyncOpenAI | None:
        if not settings.fallback_api_key or not settings.fallback_base_url or not settings.fallback_model:
            return None
        if self._fallback_client is None:
            self._fallback_client = AsyncOpenAI(
                api_key=settings.fallback_api_key,
                base_url=settings.fallback_base_url,
                timeout=45.0,
                max_retries=1,
            )
        return self._fallback_client

    def resolve_model(self, tier: ModelTier) -> str:
        return settings.fast_model if tier == "fast" else settings.reasoning_model

    def get_provider_status(self) -> dict[str, Any]:
        return {
            "provider_name": settings.llm_provider_name,
            "base_url": self._base_url,
            "configured": bool(self._api_key),
            "key_masked": mask_api_key(self._api_key),
            "fast_model": settings.fast_model,
            "reasoning_model": settings.reasoning_model,
            "fallback_configured": bool(settings.fallback_api_key and settings.fallback_model),
            "fallback_model": settings.fallback_model or None,
        }

    async def validate_and_fetch_models(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
    ) -> dict[str, Any]:
        key = (api_key if api_key is not None else self._api_key).strip()
        url = (base_url or self._base_url).strip().rstrip("/")
        if not key:
            return {"valid": False, "error": "API key cannot be empty.", "models": []}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.get(
                    f"{url}/models",
                    headers={"Authorization": f"Bearer {key}"},
                )
            if r.status_code in (400, 401, 403):
                return {
                    "valid": False,
                    "error": f"Invalid API key (HTTP {r.status_code}). Please check your key and provider URL.",
                    "models": [],
                }
            if r.status_code >= 400:
                return {
                    "valid": False,
                    "error": f"Provider returned HTTP {r.status_code} while validating key.",
                    "models": [],
                }
            payload = r.json()
            raw_models = payload.get("data", []) if isinstance(payload, dict) else []
            cleaned: list[str] = []
            seen: set[str] = set()
            for item in raw_models:
                mid = str(item.get("id", "")).strip()
                if mid.startswith("models/"):
                    mid = mid[len("models/"):]
                lower = mid.lower()
                if not mid or any(skip in lower for skip in ("embedding", "imagen", "veo", "tts", "audio", "robotics", "aqa")):
                    continue
                if mid not in seen:
                    seen.add(mid)
                    cleaned.append(mid)
            if not cleaned:
                return {
                    "valid": False,
                    "error": "No compatible chat/generative models were returned for this API key.",
                    "models": [],
                }
            return {"valid": True, "error": None, "models": cleaned}
        except Exception as exc:
            return {
                "valid": False,
                "error": f"Failed to reach provider ({exc}). Check your network or Base URL.",
                "models": [],
            }

    async def check_availability(self) -> dict[str, Any]:
        if not self._api_key:
            return {"available": False, "reason": "LLM_API_KEY not configured"}
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                r = await client.get(
                    f"{self._base_url.rstrip('/')}/models",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                )
                return {"available": r.status_code < 400, "status_code": r.status_code, "provider": settings.llm_provider_name}
        except Exception as exc:
            return {"available": False, "reason": str(exc)}

    async def _call_with_retry(
        self,
        client: AsyncOpenAI,
        model: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float,
        max_tokens: int,
        retries: int = 2,
    ):
        last_exc: Exception | None = None
        for attempt in range(retries + 1):
            try:
                return await client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=temperature,
                    max_tokens=max_tokens,
                )
            except Exception as exc:
                last_exc = exc
                msg = str(exc).lower()
                is_transient = any(k in msg for k in ("503", "429", "500", "502", "504", "timeout", "overloaded", "unavailable"))
                if not is_transient or attempt >= retries:
                    raise
                await asyncio.sleep(0.8 * (attempt + 1))
        assert last_exc is not None
        raise last_exc

    async def complete(
        self,
        system_prompt: str,
        user_prompt: str,
        tier: ModelTier = "fast",
        temperature: float = 0.1,
        max_tokens: int = 4096,
    ) -> LLMResponse:
        model = self.resolve_model(tier)
        client = self._get_client()
        start = time.perf_counter()

        try:
            response = await self._call_with_retry(
                client, model, system_prompt, user_prompt, temperature, max_tokens, retries=1
            )
            used_fallback = False
            used_provider = settings.llm_provider_name
        except Exception as primary_exc:
            response = None
            used_fallback = False
            used_provider = settings.llm_provider_name

            # Same-provider stable Gemini fallback if primary model returns 503/429/404
            if "generativelanguage.googleapis.com" in self._base_url:
                gemini_fallbacks = (
                    ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3-flash-preview"]
                    if tier == "fast"
                    else ["gemini-3.5-flash", "gemini-3-flash-preview", "gemini-3.5-flash-lite"]
                )
                for candidate in gemini_fallbacks:
                    if candidate == model:
                        continue
                    try:
                        response = await self._call_with_retry(
                            client, candidate, system_prompt, user_prompt, temperature, max_tokens, retries=1
                        )
                        model = candidate
                        used_fallback = True
                        break
                    except Exception:
                        continue

            if response is None:
                fb_client = self._get_fallback_client()
                if fb_client is None:
                    raise primary_exc
                model = settings.fallback_model
                response = await self._call_with_retry(
                    fb_client, model, system_prompt, user_prompt, temperature, max_tokens, retries=1
                )
                used_fallback = True
                used_provider = "fallback"

        elapsed_ms = (time.perf_counter() - start) * 1000
        content = response.choices[0].message.content or ""
        usage = response.usage

        return LLMResponse(
            content=content,
            model=model,
            provider=used_provider,
            tier=tier,
            latency_ms=round(elapsed_ms, 2),
            prompt_tokens=usage.prompt_tokens if usage else 0,
            completion_tokens=usage.completion_tokens if usage else 0,
            total_tokens=usage.total_tokens if usage else 0,
            used_fallback=used_fallback,
        )

    async def complete_json(
        self,
        system_prompt: str,
        user_prompt: str,
        tier: ModelTier = "fast",
        max_tokens: int = 4096,
    ) -> tuple[dict[str, Any], LLMResponse]:
        resp = await self.complete(
            system_prompt=system_prompt + "\nRespond strictly with valid JSON only.",
            user_prompt=user_prompt,
            tier=tier,
            temperature=0.05,
            max_tokens=max_tokens,
        )
        match = re.search(r"```(?:json)?\s*\n(.*?)```", resp.content, re.DOTALL | re.IGNORECASE)
        raw = match.group(1).strip() if match else resp.content.strip()
        return json.loads(raw), resp

    async def stream_complete(
        self,
        system_prompt: str,
        user_prompt: str,
        tier: ModelTier = "fast",
        temperature: float = 0.1,
        max_tokens: int = 4096,
    ) -> AsyncIterator[str]:
        model = self.resolve_model(tier)
        client = self._get_client()
        stream = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                yield delta


llm_client = LLMClient()
