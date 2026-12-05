import logging
from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session

from agents.gap import run_gap_detector_agent
from agents.utils import parse_llm_json
from db import crud
from router import LLMRouter

logger = logging.getLogger("lumen.agents.planner")


def _build_fallback_plan(
    concepts: list[dict[str, Any]],
    gaps_report: dict[str, Any],
) -> list[dict[str, Any]]:
    gap_roots = {g["root_gap_concept"]: g for g in gaps_report.get("gaps", [])}
    ordered: list[dict[str, Any]] = []
    seen = set()

    for root_name, g in gap_roots.items():
        if root_name in seen:
            continue
        seen.add(root_name)
        matching = next((c for c in concepts if c["name"] == root_name), None)
        ordered.append(
            {
                "concept": root_name,
                "reason": g["explanation"],
                "priority": "high",
                "estimated_minutes": 30,
                "study_from_doc": (matching or {}).get("source_doc") or "Uploaded Notes",
            }
        )

    weak = [
        c
        for c in concepts
        if c["name"] not in seen and c["correct_rate"] is not None and c["correct_rate"] < 0.5
    ]
    weak.sort(key=lambda c: c["correct_rate"])
    for c in weak:
        seen.add(c["name"])
        ordered.append(
            {
                "concept": c["name"],
                "reason": f"Low quiz accuracy ({round((c['correct_rate'] or 0) * 100)}%).",
                "priority": "high",
                "estimated_minutes": 20,
                "study_from_doc": c.get("source_doc") or "Uploaded Notes",
            }
        )

    untested = [c for c in concepts if c["name"] not in seen and c["attempts"] == 0]
    for c in untested:
        seen.add(c["name"])
        ordered.append(
            {
                "concept": c["name"],
                "reason": "Not tested yet — build baseline familiarity tonight.",
                "priority": "medium",
                "estimated_minutes": 10,
                "study_from_doc": c.get("source_doc") or "Uploaded Notes",
            }
        )

    return ordered[:5]


def run_planner_agent(
    db: Session,
    student_id: int,
    exam_date: Optional[str] = None,
) -> dict[str, Any]:
    """Agent 7: Generate tonight's prioritized study plan (max 5 topics)."""
    gaps_report = run_gap_detector_agent(db, student_id)
    concepts = crud.get_concepts_with_mastery(db, student_id)

    if not concepts:
        return {"plan": [], "generated_at": datetime.now(timezone.utc).isoformat()}

    days_until_exam: Optional[int] = None
    if exam_date:
        try:
            target = date.fromisoformat(exam_date.strip())
            days_until_exam = (target - date.today()).days
        except ValueError:
            days_until_exam = None

    mastery_summary = [
        {
            "concept": c["name"],
            "correct_rate": c["correct_rate"],
            "confidence_score": c["confidence_score"],
            "attempts": c["attempts"],
            "source_doc": c.get("source_doc") or "Uploaded Notes",
        }
        for c in concepts
    ]

    fallback_plan = _build_fallback_plan(concepts, gaps_report)

    prompt = (
        "You are a study planner. Given this student's mastery data and knowledge gaps, "
        "create a study plan for tonight.\n"
        "Rules:\n"
        "- Maximum 5 topics\n"
        "- Order by: prerequisite gaps first, then weakest concepts, then untested concepts\n"
        "- If exam_date given, weight by urgency\n"
        "- For each topic give a time estimate (10, 20, or 30 minutes)\n"
        f"Mastery data: {mastery_summary}\n"
        f"Gaps: {gaps_report.get('gaps', [])}\n"
        f"Exam date: {exam_date or 'not specified'} (days remaining: {days_until_exam})\n"
        "Return JSON:\n"
        '{"plan": [{"concept": "...", "reason": "...", "priority": "high|medium|low", "estimated_minutes": 20, "study_from_doc": "..."}]}'
    )

    router = LLMRouter()
    try:
        raw = router.generate(prompt, json_mode=True)
        parsed = parse_llm_json(raw, {"plan": fallback_plan})
        plan_items = parsed.get("plan", fallback_plan) if isinstance(parsed, dict) else fallback_plan
        if not isinstance(plan_items, list) or not plan_items:
            plan_items = fallback_plan
    except Exception as exc:
        logger.error("PlannerAgent LLM failure, using deterministic fallback: %s", exc)
        plan_items = fallback_plan

    normalized_plan: list[dict[str, Any]] = []
    for item in plan_items[:5]:
        if not isinstance(item, dict):
            continue
        concept_name = str(item.get("concept", "")).strip()
        if not concept_name:
            continue
        normalized_plan.append(
            {
                "concept": concept_name,
                "reason": str(item.get("reason", "Needs focused review.")),
                "priority": str(item.get("priority", "medium")).lower(),
                "estimated_minutes": int(item.get("estimated_minutes", 20)),
                "study_from_doc": str(item.get("study_from_doc", "Uploaded Notes")),
            }
        )

    if not normalized_plan:
        normalized_plan = fallback_plan

    saved = crud.save_study_plan(db, student_id, normalized_plan)
    logger.info("PlannerAgent saved study plan id=%s with %d topics", saved.id, len(normalized_plan))

    return {
        "plan": normalized_plan,
        "generated_at": saved.generated_at.isoformat(),
    }
