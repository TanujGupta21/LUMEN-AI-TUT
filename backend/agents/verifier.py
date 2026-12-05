import json
import logging
from typing import Any, Optional, Type

from pydantic import BaseModel, Field, ValidationError

from agents.utils import parse_llm_json
from router import LLMRouter

logger = logging.getLogger("lumen.agents.verifier")

DEFAULT_MAX_ATTEMPTS = 3


class CitationItem(BaseModel):
    doc: str
    page: int = 1
    quote: str = ""


class TutorChatSchema(BaseModel):
    answer: str = Field(..., min_length=1)
    analogy: str = ""
    follow_up_prompts: list[str] = Field(default_factory=list)
    concepts_covered: list[str] = Field(default_factory=list)
    cited_sources: list[CitationItem] = Field(default_factory=list)


class TeachStepSchema(BaseModel):
    overall_topic: str = Field(..., min_length=1)
    analogy: str = Field(..., min_length=1)
    explanation: str = Field(..., min_length=1)
    check_in: str = Field(..., min_length=1)
    cited_sources: list[CitationItem] = Field(default_factory=list)


class QuizItemSchema(BaseModel):
    question: str = Field(..., min_length=1)
    hint: str = Field(..., min_length=1)
    full_answer: str = Field(..., min_length=1)
    concept_tested: str = Field(..., min_length=1)
    cited_sources: list[CitationItem] = Field(default_factory=list)


def resolve_citations_against_chunks(
    raw_cited: Any,
    chunks: list[dict[str, Any]],
    fallback_to_top: bool = True,
) -> list[dict[str, Any]]:
    """Validate citations against actual retrieved chunks and attach supporting excerpts."""
    if not chunks:
        return []

    chunks_by_doc_page: dict[tuple[str, int], dict[str, Any]] = {}
    chunks_by_doc: dict[str, dict[str, Any]] = {}
    for c in chunks:
        doc = str(c.get("filename") or "").strip()
        page = int(c.get("page_number", 1))
        if doc:
            chunks_by_doc_page.setdefault((doc, page), c)
            chunks_by_doc.setdefault(doc, c)

    resolved: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()

    if isinstance(raw_cited, list):
        for item in raw_cited:
            if not isinstance(item, dict):
                continue
            doc = str(item.get("doc") or "").strip()
            if doc not in chunks_by_doc:
                continue
            try:
                page = int(item.get("page", 1))
            except (TypeError, ValueError):
                page = 1
            matched_chunk = chunks_by_doc_page.get((doc, page)) or chunks_by_doc[doc]
            resolved_page = int(matched_chunk.get("page_number", page))
            key = (doc, resolved_page)
            if key in seen:
                continue
            seen.add(key)
            quote = str(item.get("quote") or "").strip()
            if not quote:
                raw_text = str(matched_chunk.get("text") or "").strip()
                quote = (raw_text[:200] + "…") if len(raw_text) > 200 else raw_text
            resolved.append({"doc": doc, "page": resolved_page, "quote": quote})

    if not resolved and fallback_to_top:
        top = chunks[0]
        raw_text = str(top.get("text") or "").strip()
        resolved.append(
            {
                "doc": str(top.get("filename") or "Uploaded Notes"),
                "page": int(top.get("page_number", 1)),
                "quote": (raw_text[:200] + "…") if len(raw_text) > 200 else raw_text,
            }
        )
    return resolved


def run_verified_json_generation(
    router: LLMRouter,
    task_name: str,
    base_prompt: str,
    notes_context: str,
    chunks: list[dict[str, Any]],
    schema_model: Type[BaseModel],
    fallback_data: dict[str, Any],
    judge_criteria: str,
    chat_context: str = "",
    latest_question: str = "",
    max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    suppress_citations_when: Optional[Any] = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """
    Generate structured JSON with Gemini, guard it with a Pydantic schema, cross-check
    faithfulness via an independent peer LLM (Groq), and loop critiques back to Gemini
    until satisfactory or max_attempts is reached.
    """
    available_sources = [
        {
            "doc": str(c.get("filename") or "Uploaded Notes"),
            "page": int(c.get("page_number", 1)),
        }
        for c in chunks
    ]

    current_prompt = base_prompt
    gen_provider = "gemini"
    verifier_provider = "unavailable"
    latest_data: Optional[dict[str, Any]] = None
    all_issues_caught: list[str] = []
    last_problems: list[str] = []
    last_summary = ""
    last_confidence = 0.0
    last_cited: list[dict[str, Any]] = []
    final_verdict = "unverified"
    is_verified = False
    attempts_used = 0

    for attempt in range(1, max_attempts + 1):
        attempts_used = attempt
        preferred_gen = (
            [gen_provider, "gemini", "groq", "ollama"]
            if attempt > 1
            else ["gemini", "groq", "ollama"]
        )

        try:
            raw_gen, gen_provider = router.generate_with_provider(
                current_prompt,
                preferred_order=preferred_gen,
                json_mode=True,
            )
        except Exception as exc:
            logger.error("%s generation failure on attempt %d: %s", task_name, attempt, exc)
            data = latest_data or fallback_data
            return data, {
                "verified": False,
                "verdict": "unverified",
                "confidence": 0.0,
                "attempts": attempt,
                "generator_provider": gen_provider,
                "verifier_provider": "unavailable",
                "issues_found": all_issues_caught,
                "remaining_issues": ["Model request failed."],
                "verification_summary": "Could not reach model for generation.",
                "cited_sources": resolve_citations_against_chunks(data.get("cited_sources"), chunks),
            }

        # Schema guard
        parsed_raw = parse_llm_json(raw_gen, None)
        if isinstance(parsed_raw, list) and parsed_raw and isinstance(parsed_raw[0], dict):
            parsed_raw = parsed_raw[0]
        if not isinstance(parsed_raw, dict):
            logger.warning("%s non-dict JSON on attempt %d: %r", task_name, attempt, raw_gen[:250])
            schema_err = "Response was not a valid JSON object matching the required schema."
            all_issues_caught.append(schema_err)
            last_problems = [schema_err]
            if attempt >= max_attempts:
                break
            current_prompt = (
                f"{base_prompt}\n\n"
                f"Your previous output could not be parsed as valid JSON:\n{raw_gen[:500]}\n\n"
                "Please return ONLY a valid JSON object strictly matching the requested schema."
            )
            continue

        try:
            validated = schema_model.model_validate(parsed_raw)
            latest_data = validated.model_dump()
        except ValidationError as val_exc:
            schema_err = f"Schema validation error: {val_exc.errors()[0].get('msg', 'invalid field')}"
            all_issues_caught.append(schema_err)
            last_problems = [schema_err]
            if attempt >= max_attempts:
                break
            current_prompt = (
                f"{base_prompt}\n\n"
                f"Your previous JSON failed schema validation ({schema_err}):\n"
                f"{json.dumps(parsed_raw)[:700]}\n\n"
                "Fix the JSON fields and return ONLY valid JSON matching the schema."
            )
            continue

        # Peer cross-check (Groq)
        verify_prompt = (
            f"You are a strict academic fact-checker auditing an AI tutor's structured JSON output for '{task_name}'.\n"
            "Verify the candidate JSON against the Uploaded Notes Context and criteria below.\n\n"
            f"Audit Criteria:\n{judge_criteria}\n\n"
            f"{f'Prior Chat Context (for background/pronoun resolution only):\n{chat_context}\n\n' if chat_context else ''}"
            f"{f'Student Latest Question (the candidate MUST answer THIS question):\n{latest_question}\n\n' if latest_question else ''}"
            f"Uploaded Notes Context:\n{notes_context}\n\n"
            f"Available Sources: {json.dumps(available_sources)}\n\n"
            f"Candidate JSON (from {gen_provider}):\n{json.dumps(latest_data, ensure_ascii=False)}\n\n"
            "Return ONLY valid JSON:\n"
            "{\n"
            '  "satisfactory": true or false,\n'
            '  "verdict": "verified" | "needs_revision" | "unsupported",\n'
            '  "confidence": 0.0 to 1.0,\n'
            '  "problems": ["specific problem 1 if any, empty list if satisfactory"],\n'
            '  "fix_instructions": "concrete guidance on what fields/claims to fix if not satisfactory, else empty string",\n'
            '  "summary": "1-sentence verification note",\n'
            '  "cited_sources": [{"doc": "filename", "page": 1, "quote": "short supporting excerpt from notes"}]\n'
            "}"
        )

        fallback_check = {
            "satisfactory": True,
            "verdict": "unverified",
            "confidence": 0.5,
            "problems": [],
            "fix_instructions": "",
            "summary": "Cross-check could not be completed by peer model.",
            "cited_sources": latest_data.get("cited_sources") or available_sources[:1],
        }

        try:
            raw_verify, verifier_provider = router.verify_with_peer(
                verify_prompt, generator_provider=gen_provider, json_mode=True
            )
            check = parse_llm_json(raw_verify, fallback_check)
            if not isinstance(check, dict):
                check = fallback_check
        except Exception as exc:
            logger.warning("%s peer verification failed: %s", task_name, exc)
            check = fallback_check
            verifier_provider = "unavailable"

        verdict_raw = str(check.get("verdict", "verified")).lower().strip()
        problems_raw = check.get("problems")
        problems = (
            [str(p).strip() for p in problems_raw if str(p).strip()]
            if isinstance(problems_raw, list)
            else []
        )
        fix_instructions = str(check.get("fix_instructions") or "").strip()
        satisfactory = (
            bool(check.get("satisfactory", False))
            and not problems
            and verdict_raw == "verified"
        )

        try:
            last_confidence = max(
                0.0,
                min(1.0, float(check.get("confidence", 0.85 if satisfactory else 0.4))),
            )
        except (TypeError, ValueError):
            last_confidence = 0.85 if satisfactory else 0.4

        last_summary = str(check.get("summary") or "").strip()
        last_cited = resolve_citations_against_chunks(
            check.get("cited_sources") or latest_data.get("cited_sources"),
            chunks,
            fallback_to_top=True,
        )

        if verdict_raw == "unverified" or verifier_provider == "unavailable":
            final_verdict = "unverified"
            is_verified = False
            break

        if satisfactory:
            is_verified = True
            final_verdict = "verified"
            last_problems = []
            break

        last_problems = problems or (
            [fix_instructions]
            if fix_instructions
            else ["Draft needed closer alignment with the uploaded notes."]
        )
        for prob in last_problems:
            if prob not in all_issues_caught:
                all_issues_caught.append(prob)

        if attempt >= max_attempts:
            is_verified = False
            final_verdict = "needs_review" if verdict_raw != "unsupported" else "unsupported"
            break

        feedback_bullets = "\n".join(f"- {p}" for p in last_problems)
        current_prompt = (
            f"{base_prompt}\n\n"
            f"Your Previous Draft JSON:\n{json.dumps(latest_data, ensure_ascii=False)}\n\n"
            f"Cross-Check Feedback from Peer Reviewer ({verifier_provider}):\n"
            f"Problems found:\n{feedback_bullets}\n"
            f"{f'Fix instructions: {fix_instructions}' if fix_instructions else ''}\n\n"
            "Revise and resend the JSON now, fixing every problem listed above while keeping the exact JSON schema and staying 100% grounded in the Uploaded Notes Context."
        )
        logger.info(
            "%s verification pass %d flagged issues (%s); requesting revision from %s",
            task_name,
            attempt,
            "; ".join(last_problems),
            gen_provider,
        )

    final_data = latest_data or fallback_data
    suppress = bool(suppress_citations_when and suppress_citations_when(final_data))
    if suppress:
        final_cited: list[dict[str, Any]] = []
    else:
        final_cited = last_cited or resolve_citations_against_chunks(
            final_data.get("cited_sources"), chunks, fallback_to_top=True
        )

    verification = {
        "verified": is_verified,
        "verdict": final_verdict,
        "confidence": round(last_confidence, 2),
        "attempts": attempts_used,
        "generator_provider": gen_provider,
        "verifier_provider": verifier_provider,
        "issues_found": all_issues_caught,
        "remaining_issues": last_problems,
        "verification_summary": last_summary
        or (
            "Verified against your uploaded notes."
            if is_verified
            else "Reviewed with caveats."
        ),
        "cited_sources": final_cited,
    }
    return final_data, verification
