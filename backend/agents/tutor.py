from concurrent.futures import ThreadPoolExecutor
import json
import logging
import re
import threading
from typing import Any, Optional

from sqlalchemy.orm import Session

from agents.utils import parse_llm_json
from agents.verifier import (
    TeachStepSchema,
    TutorChatSchema,
    run_verified_json_generation,
)
from db import crud
from db.models import SessionLocal
from router import EmbeddingRouter, LLMRouter
from vector.store import ChromaVectorStore

logger = logging.getLogger("lumen.agents.tutor")

MAX_VERIFY_ATTEMPTS = 3

_CASUAL_GREETINGS = {
    "hi",
    "hii",
    "hey",
    "hello",
    "helo",
    "yo",
    "sup",
    "good morning",
    "good afternoon",
    "good evening",
    "howdy",
}

_CASUAL_CLOSINGS = {
    "thanks",
    "thank you",
    "thx",
    "ok",
    "okay",
    "cool",
    "got it",
    "bye",
    "goodbye",
    "nice",
}


def _classify_casual_chat(text: str) -> Optional[str]:
    cleaned = re.sub(r"[!.,?]+$", "", text.lower().strip())
    if cleaned in _CASUAL_GREETINGS or cleaned in {"how are you", "whats up", "what's up"}:
        return (
            "Hi! How may I help you today? Ask me anything about your uploaded notes, "
            "tell me where you have doubts, or ask me to walk you through them step by step."
        )
    if cleaned in _CASUAL_CLOSINGS:
        return "You're welcome! Whenever you feel ready, we can test your doubts with a quick revision quiz."
    return None


def _wants_teaching_mode(text: str) -> bool:
    lowered = text.lower().strip()
    triggers = (
        "teach me my notes",
        "teach me",
        "explain this chapter",
        "explain my notes",
        "start teaching",
        "teach this",
        "walk me through",
        "lesson mode",
    )
    return any(t in lowered for t in triggers)


def _wants_direct_teaching(text: str) -> bool:
    lowered = text.lower().strip()
    phrases = (
        "don't know",
        "dont know",
        "do not know",
        "no idea",
        "nothing",
        "not sure",
        "idk",
        "explain",
        "tell me",
        "show me",
        "help me understand",
        "start from scratch",
        "from basics",
    )
    return any(p in lowered for p in phrases)


def _parse_active_concepts(raw_json: Optional[str]) -> list[str]:
    if not raw_json:
        return []
    try:
        data = json.loads(raw_json)
        return [str(x).strip() for x in data if str(x).strip()] if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _format_session_context(
    session_summary: str,
    active_concepts: list[str],
    history_rows: list[dict[str, Any]],
) -> str:
    parts: list[str] = []
    if session_summary:
        parts.append(f"Chat Summary So Far:\n{session_summary}")
    if active_concepts:
        parts.append(f"Topics Discussed in This Chat: {', '.join(active_concepts)}")
    recent_turns = history_rows[-10:]
    if recent_turns:
        convo = "\n".join(
            f"{m['role'].capitalize()}: {m['content']}" for m in recent_turns
        )
        parts.append(f"Recent Messages:\n{convo}")
    return "\n\n".join(parts) if parts else "No prior messages in this chat."


_FOLLOWUP_TOKENS = {
    "it",
    "its",
    "it's",
    "that",
    "this",
    "they",
    "them",
    "their",
    "those",
    "these",
    "former",
    "latter",
    "above",
    "previous",
    "more",
    "again",
    "why",
    "how",
    "clarify",
    "elaborate",
    "example",
}


def _needs_query_rewrite(question: str, history_rows: list[dict[str, Any]]) -> bool:
    if not history_rows:
        return False
    words = re.findall(r"[a-z0-9']+", question.lower())
    if len(words) < 7:
        return True
    return any(w in _FOLLOWUP_TOKENS for w in words)


def _rewrite_retrieval_query(
    router: LLMRouter,
    question: str,
    session_summary: str,
    active_concepts: list[str],
    history_rows: list[dict[str, Any]],
) -> str:
    """Resolve follow-ups and pronouns against the current chat before vector search."""
    if not _needs_query_rewrite(question, history_rows):
        return question

    recent = "\n".join(
        f"{m['role'].capitalize()}: {m['content']}" for m in history_rows[-6:]
    )
    prompt = (
        "Rewrite the student's latest message into a standalone, keyword-rich search query "
        "for looking up their study notes. Resolve any pronouns ('it', 'that', 'this', 'they') "
        "or follow-up references using the chat context below. "
        "Return ONLY the rewritten search query (one short line, no quotes or commentary).\n\n"
        f"Chat Summary: {session_summary or 'None'}\n"
        f"Active Topics: {', '.join(active_concepts) if active_concepts else 'None'}\n"
        f"Recent Chat:\n{recent}\n\n"
        f"Latest Student Message: {question}"
    )
    try:
        raw, _ = router.generate_with_provider(
            prompt,
            preferred_order=["groq", "gemini", "ollama"],
        )
        rewritten = raw.strip().strip('"').strip("'")
        if rewritten and len(rewritten) <= 300:
            return rewritten
    except Exception as exc:
        logger.debug("Query rewrite skipped (%s)", exc)

    if _wants_direct_teaching(question):
        prev_user = [m for m in history_rows if m["role"] == "user"]
        if prev_user:
            return f"{prev_user[-1]['content']} {question}"
    return question


def _retrieve_relevant_chunks(
    embedder: EmbeddingRouter,
    store: ChromaVectorStore,
    student_id: int,
    question: str,
    rewritten_query: str,
) -> list[dict[str, Any]]:
    """Query Chroma with the context-resolved query (and literal query in parallel if different) and merge."""
    merged: dict[tuple[Any, Any], dict[str, Any]] = {}

    queries = [(rewritten_query, 5)]
    if rewritten_query.strip().lower() != question.strip().lower():
        queries.append((question, 3))

    def _run_lookup(q_text: str, k: int) -> list[dict[str, Any]]:
        vec = embedder.embed(q_text)
        return store.query(student_id=student_id, query_embedding=vec, top_k=k)

    if len(queries) == 1:
        batches = [_run_lookup(queries[0][0], queries[0][1])]
    else:
        with ThreadPoolExecutor(max_workers=2) as pool:
            batches = list(pool.map(lambda qk: _run_lookup(qk[0], qk[1]), queries))

    for batch in batches:
        for chunk in batch:
            key = (chunk.get("doc_id"), chunk.get("chunk_index"))
            existing = merged.get(key)
            if existing is None:
                merged[key] = chunk
            else:
                new_dist = chunk.get("distance")
                old_dist = existing.get("distance")
                if new_dist is not None and (old_dist is None or new_dist < old_dist):
                    merged[key] = chunk

    ranked = sorted(
        merged.values(),
        key=lambda c: c.get("distance") if c.get("distance") is not None else 999.0,
    )
    return ranked[:6]


def _build_mastery_scaffolding_note(db: Session, student_id: int) -> str:
    """Summarize student's mastery profile so the tutor adapts analogies and difficulty."""
    concepts = crud.get_concepts_with_mastery(db, student_id)
    if not concepts:
        return "No mastery data yet."
    weak = [c["name"] for c in concepts if c["status"] == "weak"][:5]
    improving = [c["name"] for c in concepts if c["status"] == "improving"][:5]
    mastered = [c["name"] for c in concepts if c["status"] == "mastered"][:5]
    untested = [c["name"] for c in concepts if c["status"] == "not_tested"][:5]
    lines: list[str] = []
    if weak:
        lines.append(f"Weak concepts (use simpler scaffolding & everyday analogies): {', '.join(weak)}")
    if improving:
        lines.append(f"Improving concepts: {', '.join(improving)}")
    if mastered:
        lines.append(f"Already mastered (you can build on these): {', '.join(mastered)}")
    if untested:
        lines.append(f"Not tested yet: {', '.join(untested)}")
    return "\n".join(lines) if lines else "No mastery data yet."


def _generate_and_verify_chat_response(
    router: LLMRouter,
    question: str,
    session_context: str,
    mastery_note: str,
    context_str: str,
    chunks: list[dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any]]:
    """
    Generate a structured, pedagogically scaffolded JSON answer with Gemini, guard with
    TutorChatSchema, and automatically cross-check + refine in a loop via Groq.
    """
    base_prompt = (
        "You are Lumen, a warm, conversational AI tutor (like Gemini) helping a student learn from their notes in chat.\n"
        "RULES:\n"
        "- Answer ONLY using the Uploaded Notes Context below. Never invent facts or formulas outside the notes.\n"
        "- If the answer is not in the notes context, set answer to 'I cannot find this in your uploaded notes.' and leave analogy empty.\n"
        "- Study the Current Chat Context carefully so you understand follow-up references, prior turns, and the student's doubts.\n"
        "- Write 'answer' like a clean, natural conversational chat message (clear paragraphs or concise bullets, with any helpful everyday analogy woven right into the explanation). Do NOT dump dense textbook walls.\n"
        "- Adapt to the Student Mastery Profile (use simpler intuition for weak concepts) and suggest 2-3 natural follow-up prompts.\n"
        "- Cite the exact document, page number, and a short supporting quote from the Uploaded Notes Context.\n\n"
        f"Student Mastery Profile:\n{mastery_note}\n\n"
        f"Current Chat Context:\n{session_context}\n\n"
        f"Uploaded Notes Context:\n{context_str}\n\n"
        f"Student Message: {question}\n\n"
        "Return ONLY valid JSON matching this schema:\n"
        "{\n"
        '  "answer": "clear, natural Gemini-style conversational response grounded in notes",\n'
        '  "analogy": "",\n'
        '  "follow_up_prompts": ["2-3 short next questions the student can ask next"],\n'
        '  "concepts_covered": ["1-3 concept names covered in this reply"],\n'
        '  "cited_sources": [{"doc": "exact filename", "page": 1, "quote": "short exact excerpt from notes"}]\n'
        "}"
    )

    fallback_data = {
        "answer": "I'm having trouble reaching the AI model right now. Please try again in a moment.",
        "analogy": "",
        "follow_up_prompts": [],
        "concepts_covered": [],
        "cited_sources": [],
    }

    judge_criteria = (
        "1. Groundedness: Every fact, definition, and formula in 'answer' and 'analogy' MUST be supported by Uploaded Notes Context.\n"
        "2. Completeness & Context Fit: Must directly and accurately answer Student Latest Question (not an older question from Prior Chat Context) without omitting key caveats from the notes.\n"
        "3. False Refusal Check: If 'answer' says it cannot find the info in the notes, verify the notes actually lack it; if the answer IS in the notes, mark satisfactory=false.\n"
        "4. Citations: When answering from the notes, 'cited_sources' must reference actual documents/pages from Available Sources. When 'answer' states the info cannot be found in the notes, 'cited_sources' MUST be empty [] (do NOT require citations on a valid refusal)."
    )

    return run_verified_json_generation(
        router=router,
        task_name="chat_tutor",
        base_prompt=base_prompt,
        notes_context=context_str,
        chunks=chunks,
        schema_model=TutorChatSchema,
        fallback_data=fallback_data,
        judge_criteria=judge_criteria,
        chat_context=session_context,
        latest_question=question,
        suppress_citations_when=lambda d: "cannot find this in your uploaded notes" in str(d.get("answer", "")).lower(),
    )


def _refresh_session_summary_bg(
    session_id: int,
    current_title: str,
    needs_title: bool,
    current_summary: str,
    current_concepts: list[str],
    question: str,
    answer: str,
) -> None:
    prompt = (
        "Update the running study-context memory for an ongoing tutoring chat.\n"
        f"Existing Chat Title: {current_title}\n"
        f"Existing Summary: {current_summary or 'None yet'}\n"
        f"Existing Topics: {', '.join(current_concepts) if current_concepts else 'None yet'}\n\n"
        f"Latest Student Question: {question}\n"
        f"Latest Tutor Answer: {answer[:900]}\n\n"
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "title": "short 3-6 word topic title for this chat",\n'
        '  "summary": "2-3 sentence summary of what has been covered and what the student is focusing on in this chat",\n'
        '  "active_concepts": ["Concept 1", "Concept 2"]\n'
        "}"
    )

    bg_db = SessionLocal()
    try:
        router = LLMRouter()
        raw, _ = router.generate_with_provider(
            prompt,
            preferred_order=["groq", "gemini", "ollama"],
            json_mode=True,
        )
        parsed = parse_llm_json(raw, {})
        if not isinstance(parsed, dict):
            return
        new_title = (
            str(parsed["title"]).strip()[:80]
            if needs_title and parsed.get("title")
            else None
        )
        new_summary = str(parsed.get("summary") or current_summary).strip()
        concepts_raw = parsed.get("active_concepts")
        if isinstance(concepts_raw, list):
            merged_concepts = list(
                dict.fromkeys(
                    [*current_concepts, *(str(c).strip() for c in concepts_raw if str(c).strip())]
                )
            )[:10]
        else:
            merged_concepts = current_concepts

        crud.update_tutor_session_context(
            db=bg_db,
            session_id=session_id,
            title=new_title,
            summary=new_summary,
            active_concepts=merged_concepts,
        )
    except Exception as exc:
        logger.debug("Background session context update skipped (%s)", exc)
    finally:
        bg_db.close()


def _update_session_context(
    db: Session,
    router: LLMRouter,
    session_id: int,
    current_title: str,
    current_summary: str,
    current_concepts: list[str],
    question: str,
    answer: str,
) -> tuple[str, str, list[str]]:
    """
    Persist instant title & active concepts synchronously (<2ms), and refresh the rolling
    LLM summary in a background thread so the student doesn't wait an extra 1-2s per turn.
    """
    needs_title = not current_title or current_title.strip().lower() in {"new chat", "previous chat"}
    fallback_title = (
        current_concepts[0][:60]
        if needs_title and current_concepts
        else ((question[:46] + "…") if len(question) > 46 else question)
    )
    new_title = fallback_title if needs_title else current_title
    merged_concepts = list(dict.fromkeys(current_concepts))[:10]

    crud.update_tutor_session_context(
        db=db,
        session_id=session_id,
        title=new_title if needs_title else None,
        active_concepts=merged_concepts,
    )

    t = threading.Thread(
        target=_refresh_session_summary_bg,
        args=(
            session_id,
            new_title,
            needs_title,
            current_summary,
            merged_concepts,
            question,
            answer,
        ),
        daemon=True,
    )
    t.start()
    return new_title, current_summary, merged_concepts


def run_tutor_agent(
    db: Session,
    student_id: int,
    question: str,
    session_id: Optional[int] = None,
) -> dict[str, Any]:
    """
    Agent 2 (Chat Mode):
    - Maintains persistent multi-session chat history
    - Studies current chat summary + turns to resolve follow-up context
    - Grounded Q&A via Chroma + Gemini, automatically cross-checked in a loop by Groq
    """
    session = crud.get_or_create_active_tutor_session(db, student_id, session_id=session_id)
    history_rows = crud.get_tutor_history(db, student_id, limit=24, session_id=session.id)
    user_messages = [m for m in history_rows if m["role"] == "user"]
    user_turns = len(user_messages) + 1
    active_concepts = _parse_active_concepts(session.active_concepts_json)
    session_summary = session.summary or ""

    crud.add_tutor_message(
        db=db,
        student_id=student_id,
        session_id=session.id,
        role="user",
        content=question,
        turn=user_turns,
    )

    # 1. Normal casual chat behavior (no unrequested teaching or verification overhead)
    casual_reply = _classify_casual_chat(question)
    if casual_reply:
        crud.add_tutor_message(
            db=db,
            student_id=student_id,
            session_id=session.id,
            role="assistant",
            content=casual_reply,
            source_doc=None,
            source_page=None,
            turn=user_turns,
        )
        return {
            "session_id": session.id,
            "session_title": session.title,
            "session_summary": session_summary,
            "active_concepts": active_concepts,
            "answer": casual_reply,
            "source_doc": None,
            "source_page": None,
            "turn": user_turns,
            "mode_switch": None,
            "verification": None,
        }

    # 2. If user asks to be taught step by step ("teach me my notes", etc.),
    # answer naturally inside the conversational chat using their extracted topics & notes.
    effective_question = question
    if _wants_teaching_mode(question):
        concepts = crud.get_concepts_with_mastery(db, student_id)
        if concepts:
            topic_names = ", ".join(c["name"] for c in concepts[:8])
            effective_question = (
                f"{question}\n"
                f"(Student wants to learn conversationally from their notes. Key topics in their material: {topic_names}. "
                "Start by giving a clear overview and walking through the first key concept naturally, then invite their questions or ask if they are ready for the next concept.)"
            )

    # 3. Study current chat context & retrieve relevant Chroma chunks
    router = LLMRouter()
    embedder = EmbeddingRouter()
    store = ChromaVectorStore()

    session_context = _format_session_context(session_summary, active_concepts, history_rows)
    rewritten_query = _rewrite_retrieval_query(
        router=router,
        question=effective_question,
        session_summary=session_summary,
        active_concepts=active_concepts,
        history_rows=history_rows,
    )
    chunks = _retrieve_relevant_chunks(
        embedder=embedder,
        store=store,
        student_id=student_id,
        question=effective_question,
        rewritten_query=rewritten_query,
    )

    if not chunks:
        answer = "I cannot find this in your uploaded notes."
        verification = {
            "verified": True,
            "verdict": "verified",
            "confidence": 1.0,
            "attempts": 1,
            "generator_provider": "system",
            "verifier_provider": "system",
            "issues_found": [],
            "remaining_issues": [],
            "verification_summary": "No matching study material chunks were found.",
            "cited_sources": [],
        }
        crud.add_tutor_message(
            db=db,
            student_id=student_id,
            session_id=session.id,
            role="assistant",
            content=answer,
            source_doc=None,
            source_page=None,
            verification=verification,
            turn=user_turns,
        )
        return {
            "session_id": session.id,
            "session_title": session.title,
            "session_summary": session_summary,
            "active_concepts": active_concepts,
            "answer": answer,
            "source_doc": None,
            "source_page": None,
            "turn": user_turns,
            "mode_switch": None,
            "verification": verification,
        }

    context_parts = [
        f"[Document: {c['filename']}, Page: {c['page_number']}]\n{c['text']}"
        for c in chunks
    ]
    context_str = "\n\n---\n\n".join(context_parts)

    # 4. Generate structured JSON answer with pedagogical scaffolding + Groq verification loop
    mastery_note = _build_mastery_scaffolding_note(db, student_id)
    chat_payload, verification = _generate_and_verify_chat_response(
        router=router,
        question=effective_question,
        session_context=session_context,
        mastery_note=mastery_note,
        context_str=context_str,
        chunks=chunks,
    )

    raw_answer = str(chat_payload.get("answer") or "").strip()
    analogy = str(chat_payload.get("analogy") or "").strip()
    if analogy and analogy.lower() not in raw_answer.lower() and "cannot find this" not in raw_answer.lower():
        answer = f"{raw_answer}\n\n{analogy}"
    else:
        answer = raw_answer
    follow_up_prompts = [
        str(p).strip()
        for p in (chat_payload.get("follow_up_prompts") or [])
        if str(p).strip()
    ][:3]
    concepts_covered = [
        str(c).strip()
        for c in (chat_payload.get("concepts_covered") or [])
        if str(c).strip()
    ][:4]

    verification["analogy"] = analogy
    verification["follow_up_prompts"] = follow_up_prompts
    verification["concepts_covered"] = concepts_covered

    not_found = "cannot find this in your uploaded notes" in answer.lower()
    cited_sources = verification.get("cited_sources") or []
    if not_found:
        source_doc = None
        source_page = None
    elif cited_sources:
        source_doc = cited_sources[0].get("doc")
        source_page = cited_sources[0].get("page")
    else:
        source_doc = chunks[0].get("filename")
        source_page = chunks[0].get("page_number")

    crud.add_tutor_message(
        db=db,
        student_id=student_id,
        session_id=session.id,
        role="assistant",
        content=answer,
        source_doc=source_doc,
        source_page=source_page,
        verification=verification,
        turn=user_turns,
    )

    new_title, new_summary, new_concepts = _update_session_context(
        db=db,
        router=router,
        session_id=session.id,
        current_title=session.title,
        current_summary=session_summary,
        current_concepts=list(dict.fromkeys([*active_concepts, *concepts_covered])),
        question=question,
        answer=answer,
    )

    return {
        "session_id": session.id,
        "session_title": new_title,
        "session_summary": new_summary,
        "active_concepts": new_concepts,
        "answer": answer,
        "analogy": analogy,
        "follow_up_prompts": follow_up_prompts,
        "source_doc": source_doc,
        "source_page": source_page,
        "turn": user_turns,
        "mode_switch": None,
        "verification": verification,
    }


def run_teach_step(
    db: Session,
    student_id: int,
    concept_index: int = 0,
    action: str = "start",
    user_note: str = "",
) -> dict[str, Any]:
    """Teaching Mode: Teach one concept at a time starting with a real-life analogy."""
    concepts = crud.get_concepts_with_mastery(db, student_id)
    docs = crud.get_documents_by_student(db, student_id)

    if not concepts:
        raise ValueError("No study material found. Please upload notes first before starting Teaching Mode.")

    safe_idx = max(0, min(concept_index, len(concepts) - 1))
    concept = concepts[safe_idx]
    concept_name = concept["name"]

    embedder = EmbeddingRouter()
    store = ChromaVectorStore()
    router = LLMRouter()

    try:
        q_vec = embedder.embed(f"{concept_name}: {concept.get('description', '')}")
        chunks = store.query(student_id=student_id, query_embedding=q_vec, top_k=4)
    except Exception as exc:
        logger.warning("Teach step chunk retrieval failed for %s: %s", concept_name, exc)
        chunks = store.get_student_chunks(student_id=student_id, limit=4)

    context_str = (
        "\n\n---\n\n".join(
            f"[Document: {c['filename']}, Page: {c['page_number']}]\n{c['text']}"
            for c in chunks
        )
        if chunks
        else concept.get("description", concept_name)
    )
    source_doc = chunks[0]["filename"] if chunks else (concept.get("source_doc") or (docs[0].filename if docs else "Uploaded Notes"))
    source_page = chunks[0]["page_number"] if chunks else 1

    all_concept_names = ", ".join(c["name"] for c in concepts[:10])
    doc_names = ", ".join(d.filename for d in docs[:3])

    if action == "explain_again":
        mode_prompt = (
            f"The student didn't fully follow the previous explanation of '{concept_name}'. "
            f"{f'Student comment: {user_note}' if user_note else ''}\n"
            "Re-explain this SAME concept in a simpler, completely different way with a fresh everyday analogy "
            "and shorter sentences, grounded ONLY in the notes below."
        )
    elif action == "give_example":
        mode_prompt = (
            f"Give a concrete, easy-to-follow example (or worked scenario) for '{concept_name}' "
            "grounded strictly in the student's notes below, showing how the concept works in practice."
        )
    else:
        mode_prompt = (
            f"Teach the concept '{concept_name}' as a real classroom teacher.\n"
            "First identify the broader subject/chapter topic from the notes (e.g., 'This is Newton's Laws of Motion').\n"
            "Then teach ONLY this one concept in a small, digestible chunk:\n"
            "1. Start with a relatable real-life analogy BEFORE giving any theory.\n"
            "2. Connect the analogy directly to a short, simple explanation strictly from the notes.\n"
            "3. End with a short friendly check-in question like 'Clear so far?' or 'Want an example?'."
        )

    fallback = {
        "overall_topic": f"Study Material ({doc_names or concept_name})",
        "analogy": f"Think of {concept_name} like a familiar everyday process where clear rules guide each step.",
        "explanation": concept.get("description") or f"{concept_name} is one of the core topics in {source_doc}.",
        "check_in": "Clear so far, or would you like an example?",
        "cited_sources": [{"doc": source_doc, "page": source_page, "quote": ""}],
    }

    prompt = (
        f"{mode_prompt}\n\n"
        "STRICT RULES:\n"
        "- Stay 100% grounded in the uploaded notes context below.\n"
        "- Do NOT invent facts or formulas that are not in the notes.\n"
        "- Keep explanation concise (3-5 short sentences max — one chunk at a time).\n"
        f"Uploaded documents: {doc_names}\n"
        f"All extracted concepts: {all_concept_names}\n\n"
        f"Notes Context:\n{context_str}\n\n"
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "overall_topic": "short name of the chapter/subject",\n'
        '  "analogy": "2-3 sentence real-life analogy before theory",\n'
        '  "explanation": "short, clear classroom explanation connecting the analogy to the notes",\n'
        '  "check_in": "brief check-in question (e.g. Clear so far?)",\n'
        '  "cited_sources": [{"doc": "filename", "page": 1, "quote": "short supporting excerpt"}]\n'
        "}"
    )

    judge_criteria = (
        "1. Groundedness: The 'explanation' MUST stay 100% faithful to the Notes Context with no invented facts or formulas.\n"
        "2. Analogy Fit: The 'analogy' must intuitively match the concept without introducing false technical claims.\n"
        "3. Conciseness: Explanation should be digestible (one chunk at a time)."
    )

    parsed, verification = run_verified_json_generation(
        router=router,
        task_name="teach_step",
        base_prompt=prompt,
        notes_context=context_str,
        chunks=chunks,
        schema_model=TeachStepSchema,
        fallback_data=fallback,
        judge_criteria=judge_criteria,
    )

    cited = verification.get("cited_sources") or []
    resolved_doc = cited[0]["doc"] if cited else source_doc
    resolved_page = cited[0]["page"] if cited else source_page

    return {
        "overall_topic": str(parsed.get("overall_topic") or fallback["overall_topic"]),
        "concept_id": concept["id"],
        "concept_name": concept_name,
        "concept_index": safe_idx,
        "total_concepts": len(concepts),
        "action": action,
        "analogy": str(parsed.get("analogy") or fallback["analogy"]),
        "explanation": str(parsed.get("explanation") or fallback["explanation"]),
        "check_in": str(parsed.get("check_in") or fallback["check_in"]),
        "source_doc": resolved_doc,
        "source_page": resolved_page,
        "has_more": safe_idx + 1 < len(concepts),
        "verification": verification,
    }


def generate_teach_check(
    db: Session,
    student_id: int,
    concept_id: int,
    taught_content: str,
    difficulty: str = "normal",
) -> dict[str, Any]:
    """Generate an intelligent check-understanding question (MCQ or open-ended) from what was just taught."""
    concept = crud.get_concept_by_name_or_id(db, student_id, concept_id=concept_id)
    if not concept:
        raise ValueError("Concept not found")

    router = LLMRouter()
    difficulty_note = (
        "Make this a slightly deeper application question."
        if difficulty == "harder"
        else "Keep this focused directly on what was just taught."
    )

    fallback = {
        "format": "open",
        "question": f"In your own words, explain the main idea behind {concept.name} and why it works that way.",
        "options": [],
        "correct_index": 0,
        "correct_answer": concept.description or taught_content,
        "hint": f"Think back to the real-life analogy for {concept.name}.",
    }

    prompt = (
        "You just taught a student the following lesson chunk:\n"
        f"Topic: {concept.name}\n"
        f"Lesson content:\n{taught_content}\n\n"
        f"{difficulty_note}\n"
        "Create ONE check-understanding question based ONLY on what was just taught.\n"
        "Choose the format intelligently:\n"
        '- Use "mcq" if the chunk involves facts, definitions, formulas, or quick recall (provide 4 distinct options).\n'
        '- Use "open" if the chunk involves reasoning, concepts, or "why/how" understanding ("Explain in your own words...").\n'
        "Return JSON:\n"
        "{\n"
        '  "format": "mcq" | "open",\n'
        '  "question": "...",\n'
        '  "options": ["option A", "option B", "option C", "option D"] (empty list [] if format is open),\n'
        '  "correct_index": 0 (0-3 if mcq, else 0),\n'
        '  "correct_answer": "concise correct answer / explanation",\n'
        '  "hint": "one helpful nudge if stuck"\n'
        "}"
    )

    try:
        raw = router.generate(prompt)
        parsed = parse_llm_json(raw, fallback)
        if not isinstance(parsed, dict):
            parsed = fallback
    except Exception as exc:
        logger.error("Check generation failed for concept=%s: %s", concept.name, exc)
        parsed = fallback

    fmt = str(parsed.get("format", "open")).lower().strip()
    options = parsed.get("options") if isinstance(parsed.get("options"), list) else []
    if fmt == "mcq" and len(options) < 2:
        fmt = "open"
        options = []

    try:
        correct_idx = int(parsed.get("correct_index", 0))
    except (TypeError, ValueError):
        correct_idx = 0
    if options:
        correct_idx = max(0, min(correct_idx, len(options) - 1))

    correct_answer = str(
        parsed.get("correct_answer")
        or (options[correct_idx] if fmt == "mcq" and options else fallback["correct_answer"])
    )

    return {
        "concept_id": concept.id,
        "concept_name": concept.name,
        "format": fmt,
        "question": str(parsed.get("question") or fallback["question"]),
        "options": [str(o) for o in options[:4]],
        "correct_index": correct_idx,
        "correct_answer": correct_answer,
        "hint": str(parsed.get("hint") or fallback["hint"]),
    }


def evaluate_teach_check(
    db: Session,
    student_id: int,
    concept_id: int,
    fmt: str,
    question: str,
    student_answer: str,
    correct_answer: str,
    taught_content: str = "",
    selected_index: Optional[int] = None,
    correct_index: Optional[int] = None,
) -> dict[str, Any]:
    """Evaluate MCQ or open-ended check answer, update mastery, and re-explain if weak."""
    concept = crud.get_concept_by_name_or_id(db, student_id, concept_id=concept_id)
    concept_name = concept.name if concept else "this topic"
    router = LLMRouter()

    if fmt == "mcq" and selected_index is not None and correct_index is not None:
        is_correct = int(selected_index) == int(correct_index)
        score = 1.0 if is_correct else 0.0
        if is_correct:
            crud.update_mastery(db, student_id, concept_id, score=1.0, confidence_given=4)
            return {
                "is_correct": True,
                "score": 1.0,
                "praise": "Spot on! You got that right.",
                "correction": "",
                "re_explanation": "",
                "correct_answer": correct_answer,
            }

        # Wrong MCQ -> gently correct and re-explain in a different way
        prompt = (
            f"A student answered an MCQ on '{concept_name}' incorrectly.\n"
            f"Question: {question}\n"
            f"Student picked: {student_answer}\n"
            f"Correct answer: {correct_answer}\n"
            f"Lesson context: {taught_content}\n\n"
            "Respond as a supportive teacher:\n"
            "- Gently explain why their choice is off\n"
            "- Re-explain the core idea in a fresh, simpler way.\n"
            'Return JSON: {"correction": "...", "re_explanation": "..."}'
        )
        fallback = {
            "correction": f"Not quite — the right answer is: {correct_answer}.",
            "re_explanation": f"Let's look at {concept_name} from another angle: focus on how the core rule works in your notes.",
        }
        try:
            raw = router.generate(prompt)
            parsed = parse_llm_json(raw, fallback)
            if not isinstance(parsed, dict):
                parsed = fallback
        except Exception:
            parsed = fallback

        crud.update_mastery(db, student_id, concept_id, score=0.0, confidence_given=3)
        return {
            "is_correct": False,
            "score": 0.0,
            "praise": "",
            "correction": str(parsed.get("correction") or fallback["correction"]),
            "re_explanation": str(parsed.get("re_explanation") or fallback["re_explanation"]),
            "correct_answer": correct_answer,
        }

    # Open-ended evaluation
    prompt = (
        f"You are a warm teacher evaluating a student's open-ended answer on '{concept_name}'.\n"
        f"Question: {question}\n"
        f"Expected key idea: {correct_answer}\n"
        f"Lesson taught: {taught_content}\n"
        f"Student answer: {student_answer}\n\n"
        "Return JSON:\n"
        "{\n"
        '  "is_correct": true/false,\n'
        '  "score": 0.0 to 1.0,\n'
        '  "praise": "what the student got right (1 sentence)",\n'
        '  "correction": "gentle correction of what was missing/wrong (empty string if fully correct)",\n'
        '  "re_explanation": "if wrong/partial, re-explain the weak part in a different, simpler way (empty string if fully correct)"\n'
        "}"
    )
    fallback = {
        "is_correct": len(student_answer.strip().split()) >= 5,
        "score": 0.7 if len(student_answer.strip().split()) >= 5 else 0.2,
        "praise": "Good effort putting the idea into your own words.",
        "correction": "" if len(student_answer.strip().split()) >= 5 else f"Key idea to include: {correct_answer}",
        "re_explanation": "" if len(student_answer.strip().split()) >= 5 else f"Think of {concept_name} step by step using the analogy from earlier.",
    }

    try:
        raw = router.generate(prompt)
        parsed = parse_llm_json(raw, fallback)
        if not isinstance(parsed, dict):
            parsed = fallback
    except Exception as exc:
        logger.error("Open check eval failed: %s", exc)
        parsed = fallback

    is_correct = bool(parsed.get("is_correct", False))
    try:
        score = max(0.0, min(1.0, float(parsed.get("score", 1.0 if is_correct else 0.0))))
    except (TypeError, ValueError):
        score = 1.0 if is_correct else 0.0

    crud.update_mastery(db, student_id, concept_id, score=score, confidence_given=3)

    return {
        "is_correct": is_correct,
        "score": score,
        "praise": str(parsed.get("praise") or ""),
        "correction": str(parsed.get("correction") or ""),
        "re_explanation": str(parsed.get("re_explanation") or ""),
        "correct_answer": correct_answer,
    }
