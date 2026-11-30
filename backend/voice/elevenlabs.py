"""ElevenLabs: the backend trades the API key for a session signed URL (the key never leaves the backend or enters logs)."""
from __future__ import annotations

import os

import httpx

from backend.config import settings

API = "https://api.elevenlabs.io"


class VoiceConfigError(RuntimeError):
    pass


async def get_signed_url(client: httpx.AsyncClient | None = None) -> str:
    if not settings.elevenlabs_api_key or not settings.elevenlabs_agent_id:
        raise VoiceConfigError("ELEVENLABS_API_KEY / ELEVENLABS_AGENT_ID is not set")
    own = client is None
    client = client or httpx.AsyncClient(timeout=15)
    try:
        r = await client.get(f"{API}/v1/convai/conversation/get-signed-url",
                             params={"agent_id": settings.elevenlabs_agent_id},
                             headers={"xi-api-key": settings.elevenlabs_api_key})
    finally:
        if own:
            await client.aclose()
    if r.status_code != 200:
        # never pass the response body back (it may hold account info), only the status code
        raise VoiceConfigError(f"ElevenLabs returned HTTP {r.status_code}")
    url = (r.json() or {}).get("signed_url")
    if not isinstance(url, str) or not url.startswith("wss://"):
        raise VoiceConfigError("ElevenLabs returned no signed_url")
    return url


async def speak_alert(text: str) -> None:
    """One TTS request. Missing credentials or any error is ignored. Not on the trade path."""
    if not settings.elevenlabs_api_key or not text:
        return
    voice = (os.environ.get("ELEVENLABS_VOICE_ID") or "").strip()
    if not voice:
        return
    try:
        async with httpx.AsyncClient(timeout=8) as c:
            await c.post(
                f"{API}/v1/text-to-speech/{voice}",
                headers={"xi-api-key": settings.elevenlabs_api_key, "accept": "audio/mpeg"},
                json={"text": text[:300], "model_id": "eleven_flash_v2_5"},
            )
    except Exception:
        return
