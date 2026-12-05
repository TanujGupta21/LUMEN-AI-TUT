from collections import OrderedDict
import logging
import os
from pathlib import Path
import threading
from typing import Any, Optional

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT / ".env")

logger = logging.getLogger("lumen.router")

_CLIENT_LOCK = threading.Lock()
_GROQ_CLIENTS: dict[str, Any] = {}
_GEMINI_CONFIGURED_KEY: Optional[str] = None
_EMBED_CACHE_LOCK = threading.Lock()
_EMBED_CACHE: OrderedDict[tuple[str, str], list[float]] = OrderedDict()
_SHARED_LOCAL_EMBED_MODEL: Any = None


def _ensure_gemini_configured(api_key: str) -> None:
    global _GEMINI_CONFIGURED_KEY
    if _GEMINI_CONFIGURED_KEY == api_key:
        return
    with _CLIENT_LOCK:
        if _GEMINI_CONFIGURED_KEY != api_key:
            import google.generativeai as genai

            genai.configure(api_key=api_key, transport="rest")
            _GEMINI_CONFIGURED_KEY = api_key


def _get_groq_client(api_key: str):
    with _CLIENT_LOCK:
        client = _GROQ_CLIENTS.get(api_key)
        if client is None:
            from groq import Groq

            client = Groq(api_key=api_key, timeout=25.0)
            _GROQ_CLIENTS[api_key] = client
        return client


class RateLimitError(Exception):
    """Normalized rate-limit / upstream transient error."""


def _is_rate_limit_or_server_error(exc: Exception) -> bool:
    name = type(exc).__name__.lower()
    msg = str(exc).lower()
    return (
        "ratelimit" in name
        or "resourceexhausted" in name
        or "429" in msg
        or "500" in msg
        or "502" in msg
        or "503" in msg
        or "504" in msg
        or "quota" in msg
    )


class LLMRouter:
    """
    Priority: Gemini Pro -> Groq -> Ollama
    Vision tasks: Gemini only
    Logs which provider handled each request
    """

    def __init__(self) -> None:
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        self.groq_api_key = os.getenv("GROQ_API_KEY", "").strip()
        self.groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip() or "openai/gpt-oss-120b"
        self.ollama_host = os.getenv("OLLAMA_HOST", "http://localhost:11434").strip()

    def generate(self, prompt: str, image: Any = None, json_mode: bool = False) -> str:
        text, _ = self.generate_with_provider(prompt, image=image, json_mode=json_mode)
        return text

    def generate_with_provider(
        self,
        prompt: str,
        image: Any = None,
        preferred_order: Optional[list[str]] = None,
        json_mode: bool = False,
    ) -> tuple[str, str]:
        if image is not None:
            logger.info("LLMRouter: routing vision request to Gemini")
            return self._gemini(prompt, image=image, json_mode=json_mode), "gemini"

        provider_map = {
            "gemini": self._gemini,
            "groq": self._groq,
            "ollama": self._ollama,
        }
        order = preferred_order or ["gemini", "groq", "ollama"]
        errors: list[str] = []
        for name in order:
            provider = provider_map.get(name)
            if not provider:
                continue
            try:
                result = provider(prompt, json_mode=json_mode)
                logger.info("LLMRouter: request handled by provider=%s", name)
                return result, name
            except RateLimitError as exc:
                logger.warning("LLMRouter: provider=%s rate-limited/unavailable: %s", name, exc)
                errors.append(f"{name}: {exc}")
                continue
            except Exception as exc:
                logger.warning("LLMRouter: provider=%s failed: %s", name, exc)
                errors.append(f"{name}: {exc}")
                continue

        raise RuntimeError(f"All LLM providers failed: {'; '.join(errors)}")

    def verify_with_peer(
        self,
        prompt: str,
        generator_provider: str,
        json_mode: bool = True,
    ) -> tuple[str, str]:
        """Route verification to an independent peer model when available."""
        if generator_provider == "gemini":
            order = ["groq", "ollama", "gemini"]
        elif generator_provider == "groq":
            order = ["gemini", "ollama", "groq"]
        else:
            order = ["groq", "gemini", "ollama"]
        return self.generate_with_provider(prompt, preferred_order=order, json_mode=json_mode)

    def _gemini(self, prompt: str, image: Any = None, json_mode: bool = False) -> str:
        if not self.gemini_api_key or self.gemini_api_key == "your_gemini_key_here":
            raise RuntimeError("GEMINI_API_KEY is not configured")

        try:
            import google.generativeai as genai

            _ensure_gemini_configured(self.gemini_api_key)
            model = genai.GenerativeModel(self.gemini_model)
            content: Any = [prompt, image] if image is not None else prompt
            kwargs: dict[str, Any] = {"request_options": {"timeout": 25}}
            if json_mode and image is None:
                kwargs["generation_config"] = {"response_mime_type": "application/json"}
            response = model.generate_content(content, **kwargs)
            text = getattr(response, "text", None)
            if not text:
                raise RuntimeError("Gemini returned an empty response")
            return text.strip()
        except Exception as exc:
            if image is None and _is_rate_limit_or_server_error(exc):
                raise RateLimitError(str(exc)) from exc
            raise

    def _groq(self, prompt: str, json_mode: bool = False) -> str:
        if not self.groq_api_key or self.groq_api_key == "your_groq_key_here":
            raise RuntimeError("GROQ_API_KEY is not configured")

        try:
            client = _get_groq_client(self.groq_api_key)
            req_kwargs: dict[str, Any] = {
                "model": self.groq_model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.3,
            }
            if json_mode:
                req_kwargs["response_format"] = {"type": "json_object"}
            try:
                completion = client.chat.completions.create(**req_kwargs)
            except Exception as inner_exc:
                if json_mode and "response_format" in str(inner_exc).lower():
                    req_kwargs.pop("response_format", None)
                    completion = client.chat.completions.create(**req_kwargs)
                else:
                    raise
            text = completion.choices[0].message.content if completion.choices else ""
            if not text:
                raise RuntimeError("Groq returned an empty response")
            return text.strip()
        except Exception as exc:
            if _is_rate_limit_or_server_error(exc):
                raise RateLimitError(str(exc)) from exc
            raise

    def _ollama(self, prompt: str, json_mode: bool = False) -> str:
        try:
            import ollama

            client = ollama.Client(host=self.ollama_host)
            client.list()
            kwargs: dict[str, Any] = {
                "model": "llama3",
                "messages": [{"role": "user", "content": prompt}],
            }
            if json_mode:
                kwargs["format"] = "json"
            response = client.chat(**kwargs)
            text = response.get("message", {}).get("content", "")
            if not text:
                raise RuntimeError("Ollama returned an empty response")
            return text.strip()
        except Exception as exc:
            raise RuntimeError(f"Ollama error: {exc}") from exc


class EmbeddingRouter:
    """
    Priority: Gemini text-embedding-004 -> sentence-transformers
    """

    def __init__(self) -> None:
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_embed_model = (
            os.getenv("GEMINI_EMBED_MODEL", "models/gemini-embedding-001").strip()
            or "models/gemini-embedding-001"
        )
        self._local_model: Any = None

    def embed(self, text: str) -> list[float]:
        normalized = " ".join(text.split())
        cache_key = (self.gemini_embed_model, normalized)
        with _EMBED_CACHE_LOCK:
            cached = _EMBED_CACHE.get(cache_key)
            if cached is not None:
                _EMBED_CACHE.move_to_end(cache_key)
                return cached

        try:
            vec = self._gemini_embed(text)
        except Exception as exc:
            logger.debug("EmbeddingRouter: falling back to local embeddings (%s)", exc)
            vec = self._local_embed(text)

        with _EMBED_CACHE_LOCK:
            _EMBED_CACHE[cache_key] = vec
            if len(_EMBED_CACHE) > 256:
                _EMBED_CACHE.popitem(last=False)
        return vec

    def _gemini_embed(self, text: str) -> list[float]:
        if not self.gemini_api_key or self.gemini_api_key == "your_gemini_key_here":
            raise RuntimeError("GEMINI_API_KEY is not configured")

        import google.generativeai as genai

        _ensure_gemini_configured(self.gemini_api_key)
        result = genai.embed_content(
            model=self.gemini_embed_model,
            content=text,
            request_options={"timeout": 15},
        )
        embedding = result.get("embedding")
        if not embedding:
            raise RuntimeError("Gemini embedding returned empty vector")
        return [float(x) for x in embedding]

    def _local_embed(self, text: str) -> list[float]:
        global _SHARED_LOCAL_EMBED_MODEL
        if self._local_model is None:
            with _CLIENT_LOCK:
                if _SHARED_LOCAL_EMBED_MODEL is None:
                    from sentence_transformers import SentenceTransformer

                    _SHARED_LOCAL_EMBED_MODEL = SentenceTransformer("all-MiniLM-L6-v2")
                self._local_model = _SHARED_LOCAL_EMBED_MODEL
        vector = self._local_model.encode(text, normalize_embeddings=True)
        return [float(x) for x in vector.tolist()]
