from concurrent.futures import ThreadPoolExecutor
import logging
import re
from typing import Any, Optional

from sqlalchemy.orm import Session

from agents.utils import parse_llm_json
from agents.verifier import QuizItemSchema, run_verified_json_generation
from db import crud
from router import EmbeddingRouter, LLMRouter
from vector.store import ChromaVectorStore

logger = logging.getLogger("lumen.agents.quiz")

_DOUBT_MARKERS = (
    "?",
    "why",
    "how",
    "confused",
    "confusing",
    "doubt",
    "explain again",
    "don't understand",
    "dont understand",
    "not sure",
    "struggling",
    "what is the difference",
    "difference between",
    "clarify",
    "example",
)


def _analyze_chat_doubts(
    db: Session,
    student_id: int,
    concepts: list[dict[str, Any]],
    router: LLMRouter,
    session_id: Optional[int] = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, str]]:
    """
    Inspect the student's AI tutor conversation to detect:
    1) Concepts where the student had doubts or asked follow-up/clarifying questions
    2) Concepts covered/learned in the chat
    3) Per-concept doubt summary strings to focus generated questions on those doubts.
    """
    target_session_id = session_id
    history = crud.get_tutor_history(db, student_id, limit=40, session_id=target_session_id)
    if not history and target_session_id is None:
        sessions = crud.list_tutor_sessions(db, student_id)
        for s in sessions:
            if s.get("message_count", 0) > 0:
                target_session_id = s["id"]
                history = crud.get_tutor_history(db, student_id, limit=40, session_id=target_session_id)
                break

    user_msgs = [m for m in history if m.get("role") == "user" and str(m.get("content", "")).strip()]
    if not user_msgs or not concepts:
        return [], [], {}

    concept_by_lower = {c["name"].lower(): c for c in concepts}
    transcript_lines = []
    for m in history[-24:]:
        role = "Student" if m.get("role") == "user" else "Tutor"
        content = str(m.get("content") or "").strip()
        if content:
            transcript_lines.append(f"{role}: {content[:320]}")
    transcript_text = "\n".join(transcript_lines)
    concept_names_list = [c["name"] for c in concepts]

    concept_doubts: dict[str, str] = {}
    doubt_names: list[str] = []
    discussed_names: list[str] = []

    prompt = (
        "Analyze this student-tutor learning conversation against the student's Concepts List.\n"
        "Identify which concepts the student had DOUBTS about (asked clarifying questions, expressed confusion, "
        "requested re-explanations/examples, or asked multiple follow-ups), and which concepts were discussed.\n\n"
        f"Concepts List:\n{', '.join(concept_names_list)}\n\n"
        f"Conversation:\n{transcript_text}\n\n"
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "doubt_concepts": ["exact concept names from Concepts List where student had doubts/confusion"],\n'
        '  "discussed_concepts": ["exact concept names covered in the chat"],\n'
        '  "concept_doubts": {"Exact Concept Name": "1-sentence summary of the specific doubt or question the student raised"}\n'
        "}"
    )

    fallback = {"doubt_concepts": [], "discussed_concepts": [], "concept_doubts": {}}
    try:
        raw, _ = router.generate_with_provider(
            prompt,
            preferred_order=["groq", "gemini", "ollama"],
            json_mode=True,
        )
        parsed = parse_llm_json(raw, fallback)
        if isinstance(parsed, dict):
            for name in parsed.get("doubt_concepts") or []:
                clean = str(name).strip()
                if clean and clean.lower() in concept_by_lower and clean not in doubt_names:
                    doubt_names.append(concept_by_lower[clean.lower()]["name"])
            for name in parsed.get("discussed_concepts") or []:
                clean = str(name).strip()
                if clean and clean.lower() in concept_by_lower and clean not in discussed_names:
                    discussed_names.append(concept_by_lower[clean.lower()]["name"])
            raw_map = parsed.get("concept_doubts") or {}
            if isinstance(raw_map, dict):
                for k, v in raw_map.items():
                    matched = concept_by_lower.get(str(k).strip().lower())
                    if matched and str(v).strip():
                        concept_doubts[matched["name"]] = str(v).strip()
    except Exception as exc:
        logger.warning("Chat doubt analysis LLM step failed; falling back to heuristic matching: %s", exc)

    # Heuristic safety net: catch explicit keyword mentions in student doubt messages
    for c in concepts:
        cname = c["name"]
        tokens = [t for t in re.split(r"[^a-z0-9]+", cname.lower()) if len(t) >= 4]
        matching_user_notes = []
        has_doubt_cue = False
        for m in user_msgs:
            txt = str(m.get("content") or "")
            low = txt.lower()
            if cname.lower() in low or (tokens and any(tok in low for tok in tokens)):
                matching_user_notes.append(txt.strip())
                if any(marker in low for marker in _DOUBT_MARKERS):
                    has_doubt_cue = True
        if matching_user_notes:
            if cname not in discussed_names:
                discussed_names.append(cname)
            if (has_doubt_cue or len(matching_user_notes) >= 2) and cname not in doubt_names:
                doubt_names.append(cname)
            if cname not in concept_doubts:
                concept_doubts[cname] = " | ".join(matching_user_notes[-2:])[:240]

    doubt_concepts = [concept_by_lower[n.lower()] for n in doubt_names if n.lower() in concept_by_lower]
    discussed_concepts = [
        concept_by_lower[n.lower()]
        for n in discussed_names
        if n.lower() in concept_by_lower and concept_by_lower[n.lower()] not in doubt_concepts
    ]
    return doubt_concepts, discussed_concepts, concept_doubts


def run_quiz_generator_agent(
    db: Session,
    student_id: int,
    num_questions: int = 5,
    concept_id: Optional[int] = None,
    session_id: Optional[int] = None,
    focus_chat_doubts: bool = True,
    out_meta: Optional[dict[str, Any]] = None,
) -> list[dict[str, Any]]:
    """Agent 3: Generate understanding-based quiz questions focused on chat doubts & weak areas."""
    concepts = crud.get_concepts_with_mastery(db, student_id)
    if not concepts:
        return []

    embedder = EmbeddingRouter()
    store = ChromaVectorStore()
    router = LLMRouter()

    concept_doubts: dict[str, str] = {}
    doubt_topics: list[str] = []

    if concept_id is not None:
        target = next((c for c in concepts if c["id"] == concept_id), None)
        if not target:
            return []
        selected = [target] * min(num_questions, 5)
    else:
        doubt_concepts: list[dict[str, Any]] = []
        discussed_concepts: list[dict[str, Any]] = []
        if focus_chat_doubts:
            doubt_concepts, discussed_concepts, concept_doubts = _analyze_chat_doubts(
                db=db,
                student_id=student_id,
                concepts=concepts,
                router=router,
                session_id=session_id,
            )
            doubt_topics = [c["name"] for c in doubt_concepts]

        weak = [
            c for c in concepts
            if c not in doubt_concepts
            and c["attempts"] > 0
            and c["correct_rate"] is not None
            and c["correct_rate"] < 0.5
        ]
        weak.sort(key=lambda c: c["correct_rate"])

        discussed_rest = [c for c in discussed_concepts if c not in weak]
        untested = [
            c for c in concepts
            if c not in doubt_concepts and c not in weak and c not in discussed_rest
            and (c["attempts"] == 0 or c["correct_rate"] is None)
        ]
        other = [
            c for c in concepts
            if c not in doubt_concepts and c not in weak and c not in discussed_rest and c not in untested
        ]
        other.sort(key=lambda c: c["correct_rate"] if c["correct_rate"] is not None else 1.0)

        if doubt_concepts:
            # Give ~60-70% of quiz slots to the concepts where the student had doubts,
            # while rounding out the quiz with learned/weak/remaining concepts from their notes.
            doubt_slots = min(num_questions, max(len(doubt_concepts), round(num_questions * 0.65)))
            selected = []
            for i in range(doubt_slots):
                selected.append(doubt_concepts[i % len(doubt_concepts)])
            rest_pool = weak + discussed_rest + untested + other
            for c in rest_pool:
                if len(selected) >= num_questions:
                    break
                selected.append(c)
            # If still fewer than num_questions (few total concepts), cycle doubt concepts first
            pool = doubt_concepts + rest_pool
            idx = 0
            while len(selected) < num_questions and pool:
                selected.append(pool[idx % len(pool)])
                idx += 1
        else:
            pool = weak + discussed_rest + untested + other
            selected = pool[:num_questions]

    if out_meta is not None:
        out_meta["focused_on_doubts"] = bool(doubt_topics)
        out_meta["doubt_topics"] = doubt_topics

    _ANGLE_HINTS = (
        "Focus on conceptual mechanism and cause-and-effect reasoning.",
        "Focus on applying the idea to a concrete scenario or edge case.",
        "Focus on spotting and correcting a subtle misconception.",
        "Focus on comparing two related aspects or trade-offs in the notes.",
    )

    # Track per-concept slot counts so parallel workers ask distinct angles
    seen_concept_slots: dict[int, int] = {}
    slot_specs: list[tuple[int, dict[str, Any], str]] = []
    for slot_idx, concept in enumerate(selected):
        cid = int(concept["id"])
        repeat_idx = seen_concept_slots.get(cid, 0)
        seen_concept_slots[cid] = repeat_idx + 1
        angle_hint = _ANGLE_HINTS[repeat_idx % len(_ANGLE_HINTS)]
        slot_specs.append((slot_idx, concept, angle_hint))

    def _build_question_for_slot(spec: tuple[int, dict[str, Any], str]) -> dict[str, Any]:
        slot_idx, concept, angle_hint = spec
        concept_name = concept["name"]
        worker_router = LLMRouter()
        try:
            q_vec = embedder.embed(f"{concept_name}: {concept.get('description', '')}")
            chunks = store.query(student_id=student_id, query_embedding=q_vec, top_k=3)
        except Exception as exc:
            logger.warning("Chunk retrieval failed for concept=%s: %s", concept_name, exc)
            chunks = store.get_student_chunks(student_id=student_id, limit=3)

        chunks_text = (
            "\n\n".join(
                f"[Document: {c['filename']}, Page: {c['page_number']}]\n{c['text']}"
                for c in chunks
            )
            if chunks
            else concept.get("description", concept_name)
        )
        source_doc = chunks[0]["filename"] if chunks else (concept.get("source_doc") or "Uploaded Notes")

        doubt_note = concept_doubts.get(concept_name, "")
        doubt_clause = (
            f"\nStudent's Doubt / Question During Learning Chat:\n{doubt_note}\n"
            "- IMPORTANT: Focus this question specifically on clearing up and testing the student's doubt above.\n"
            if doubt_note
            else ""
        )
        prompt = (
            f"Generate one quiz question (Question #{slot_idx + 1}) about: {concept_name}\n"
            f"Based on this content:\n{chunks_text}\n"
            f"{doubt_clause}\n"
            "Rules:\n"
            "- Ask about understanding, not memorisation\n"
            "- Do not ask for a definition\n"
            "- The question should require explanation\n"
            f"- Angle: {angle_hint}\n"
            '- Return ONLY valid JSON: {"question": "...", "hint": "...", "full_answer": "...", "concept_tested": "...", "cited_sources": [{"doc": "filename", "page": 1, "quote": "short excerpt"}]}'
        )

        fallback = {
            "question": f"Explain how {concept_name} works in practice and why it matters in your notes.",
            "hint": f"Think about the core mechanism and conditions described for {concept_name}.",
            "full_answer": concept.get("description") or f"{concept_name} is a key concept from {source_doc}.",
            "concept_tested": concept_name,
            "cited_sources": [{"doc": source_doc, "page": 1, "quote": ""}],
        }

        judge_criteria = (
            "1. Groundedness: The question and 'full_answer' MUST be directly answerable from and faithful to the Uploaded Notes Context.\n"
            "2. Understanding Focus: Must require explanation/reasoning rather than trivial memorization.\n"
            "3. Clarity: Unambiguous question and accurate, concise reference answer."
        )

        parsed, verification = run_verified_json_generation(
            router=worker_router,
            task_name="quiz_question",
            base_prompt=prompt,
            notes_context=chunks_text,
            chunks=chunks,
            schema_model=QuizItemSchema,
            fallback_data=fallback,
            judge_criteria=judge_criteria,
            max_attempts=2,
        )

        q_text = str(parsed.get("question") or fallback["question"])
        cited = verification.get("cited_sources") or []
        return {
            "concept_id": concept["id"],
            "question": q_text,
            "hint": str(parsed.get("hint") or fallback["hint"]),
            "full_answer": str(parsed.get("full_answer") or fallback["full_answer"]),
            "concept_tested": str(parsed.get("concept_tested") or concept_name),
            "source_doc": cited[0]["doc"] if cited else source_doc,
            "verification": verification,
        }

    if len(slot_specs) <= 1:
        questions = [_build_question_for_slot(s) for s in slot_specs]
    else:
        with ThreadPoolExecutor(max_workers=min(5, len(slot_specs))) as pool:
            questions = list(pool.map(_build_question_for_slot, slot_specs))

    logger.info(
        "QuizGeneratorAgent generated %d questions in parallel for student=%s",
        len(questions),
        student_id,
    )
    return questions


def generate_concept_summary(
    db: Session,
    student_id: int,
    concept_id: int,
) -> Optional[dict[str, Any]]:
    """Generate a concise idea & key-points summary for a single concept from the student's notes."""
    concepts = crud.get_concepts_with_mastery(db, student_id)
    concept = next((c for c in concepts if c["id"] == concept_id), None)
    if not concept:
        return None

    concept_name = concept["name"]
    embedder = EmbeddingRouter()
    store = ChromaVectorStore()
    router = LLMRouter()

    try:
        q_vec = embedder.embed(f"{concept_name}: {concept.get('description', '')}")
        chunks = store.query(student_id=student_id, query_embedding=q_vec, top_k=4)
    except Exception as exc:
        logger.warning("Summary chunk retrieval failed for concept=%s: %s", concept_name, exc)
        chunks = store.get_student_chunks(student_id=student_id, limit=4)

    chunks_text = "\n\n".join(c["text"] for c in chunks) if chunks else concept.get("description", concept_name)
    source_doc = chunks[0]["filename"] if chunks else (concept.get("source_doc") or "Uploaded Notes")

    fallback = {
        "summary": concept.get("description") or f"{concept_name} is covered in {source_doc}.",
        "key_points": [
            concept.get("description") or f"Review {concept_name} in {source_doc}.",
        ],
    }

    prompt = (
        f"Summarize the core idea of the topic '{concept_name}' using ONLY the student's notes below.\n"
        f"Notes:\n{chunks_text}\n\n"
        "Return JSON:\n"
        '{"summary": "2-3 sentence clear intuitive explanation", "key_points": ["3 to 4 concise bullet takeaways"]}'
    )

    try:
        raw = router.generate(prompt, json_mode=True)
        parsed = parse_llm_json(raw, fallback)
        if not isinstance(parsed, dict):
            parsed = fallback
    except Exception as exc:
        logger.error("Concept summary failed for concept=%s: %s", concept_name, exc)
        parsed = fallback

    key_points = parsed.get("key_points") or fallback["key_points"]
    if not isinstance(key_points, list):
        key_points = [str(key_points)]

    return {
        "concept_id": concept["id"],
        "name": concept_name,
        "summary": str(parsed.get("summary") or fallback["summary"]),
        "key_points": [str(p) for p in key_points[:5]],
        "source_doc": source_doc,
    }
