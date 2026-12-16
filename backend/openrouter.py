import logging
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv


logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free"


class OpenRouterConfigurationError(RuntimeError):
    pass


class OpenRouterUpstreamError(RuntimeError):
    pass


class OpenRouterTimeoutError(OpenRouterUpstreamError):
    pass


def load_openrouter_api_key() -> str | None:
    project_root = Path(__file__).resolve().parent.parent
    load_dotenv(project_root / ".env")
    api_key = os.environ.get("OPENROUTER_API_KEY")
    return api_key.strip() if api_key and api_key.strip() else None


class OpenRouterClient:
    def __init__(
        self,
        api_key: str | None = None,
        *,
        timeout: float = 30.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.api_key = api_key if api_key is not None else load_openrouter_api_key()
        self.timeout = timeout
        self.transport = transport

    def chat(
        self,
        prompt: str | list[dict[str, str]],
        *,
        response_format: dict | None = None,
    ) -> str:
        if not self.api_key:
            raise OpenRouterConfigurationError(
                "OPENROUTER_API_KEY is not configured."
            )

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        messages = (
            [{"role": "user", "content": prompt}]
            if isinstance(prompt, str)
            else prompt
        )
        payload: dict = {
            "model": OPENROUTER_MODEL,
            "messages": messages,
        }
        if response_format is not None:
            payload["response_format"] = response_format

        try:
            with httpx.Client(
                timeout=self.timeout,
                transport=self.transport,
            ) as client:
                response = client.post(
                    OPENROUTER_URL,
                    headers=headers,
                    json=payload,
                )
        except httpx.TimeoutException as error:
            raise OpenRouterTimeoutError(
                "OpenRouter did not respond before the timeout."
            ) from error
        except httpx.HTTPError as error:
            raise OpenRouterUpstreamError(
                "OpenRouter could not be reached."
            ) from error

        if response.is_error:
            message = f"OpenRouter returned HTTP {response.status_code}."
            try:
                upstream_message = response.json()["error"]["message"]
            except (KeyError, TypeError, ValueError):
                upstream_message = None
            if isinstance(upstream_message, str) and upstream_message:
                message = f"{message} {upstream_message}"
            logger.warning(message)
            raise OpenRouterUpstreamError(message)

        try:
            content = response.json()["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError, ValueError) as error:
            raise OpenRouterUpstreamError(
                "OpenRouter returned an invalid response."
            ) from error

        if not isinstance(content, str) or not content.strip():
            raise OpenRouterUpstreamError(
                "OpenRouter returned an empty response."
            )
        return content.strip()
