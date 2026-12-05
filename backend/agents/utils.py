import json
import logging
import re
from typing import Any

logger = logging.getLogger("lumen.agents")


def parse_llm_json(raw_text: str, fallback: Any) -> Any:
    """Safely parse JSON from an LLM response, stripping markdown fences if present."""
    if not raw_text:
        return fallback

    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    try:
        return json.loads(cleaned, strict=False)
    except json.JSONDecodeError:
        pass

    # Try extracting the first JSON object or array if surrounded by prose
    obj_match = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])", cleaned)
    if obj_match:
        try:
            return json.loads(obj_match.group(1), strict=False)
        except json.JSONDecodeError as exc:
            logger.warning("Failed to parse extracted JSON from LLM output: %s", exc)

    logger.warning("Returning fallback after JSON parse failure")
    return fallback
