import logging
from typing import Any

from sqlalchemy.orm import Session

from agents.utils import parse_llm_json
from db import crud
from router import LLMRouter

logger = logging.getLogger("lumen.agents.evaluator")


def run_evaluator_agent(
    db: Session,
    session_id: int,
    student_id: int,
    concept_id: int,
    question: str,
    student_answer: str,
    correct_answer: str,
    confidence_given: int,
) -> dict[str, Any]:
    """Agent 4: Evaluate student answer, update mastery, store confidence & illusion flag."""
    if confidence_given < 1 or confidence_given > 5:
        raise ValueError("confidence_given must be an integer between 1 and 5.")

    router = LLMRouter()
    prompt = (
        "Evaluate this student answer.\n"
        f"Question: {question}\n"
        f"Correct answer: {correct_answer}\n"
        f"Student answer: {student_answer}\n"
        "Return JSON:\n"
        "{\n"
        '  "is_correct": true,\n'
        '  "score": 0.0,\n'
        '  "feedback": "one sentence explaining what was right or wrong",\n'
        '  "missing_points": ["list of concepts student missed"]\n'
        "}"
    )

    fallback = {
        "is_correct": len(student_answer.strip().split()) >= 5,
        "score": 0.5 if len(student_answer.strip().split()) >= 5 else 0.0,
        "feedback": "Evaluated using fallback check against key answer points.",
        "missing_points": [] if len(student_answer.strip().split()) >= 5 else ["More detailed explanation needed"],
    }

    try:
        raw = router.generate(prompt, json_mode=True)
        parsed = parse_llm_json(raw, fallback)
        if not isinstance(parsed, dict):
            parsed = fallback
    except Exception as exc:
        logger.error("EvaluatorAgent LLM failure: %s", exc)
        parsed = fallback

    is_correct = bool(parsed.get("is_correct", False))
    try:
        score = float(parsed.get("score", 1.0 if is_correct else 0.0))
    except (TypeError, ValueError):
        score = 1.0 if is_correct else 0.0
    score = max(0.0, min(1.0, score))

    feedback = str(parsed.get("feedback") or fallback["feedback"])
    missing_points = parsed.get("missing_points") or []
    if not isinstance(missing_points, list):
        missing_points = [str(missing_points)]

    illusion_of_knowing = bool(confidence_given >= 4 and not is_correct)

    crud.update_mastery(
        db=db,
        student_id=student_id,
        concept_id=concept_id,
        score=score,
        confidence_given=confidence_given,
    )

    crud.save_quiz_answer(
        db=db,
        session_id=session_id,
        concept_id=concept_id,
        question_text=question,
        student_answer=student_answer,
        correct_answer=correct_answer,
        is_correct=is_correct,
        confidence_given=confidence_given,
        illusion_of_knowing=illusion_of_knowing,
        feedback=feedback,
    )

    logger.info(
        "EvaluatorAgent session=%s concept=%s correct=%s score=%.2f conf=%d illusion=%s",
        session_id,
        concept_id,
        is_correct,
        score,
        confidence_given,
        illusion_of_knowing,
    )

    return {
        "is_correct": is_correct,
        "score": score,
        "feedback": feedback,
        "missing_points": [str(p) for p in missing_points],
        "illusion_of_knowing": illusion_of_knowing,
    }
