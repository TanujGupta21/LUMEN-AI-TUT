import logging
import re
from typing import Any, Optional

from sqlalchemy.orm import Session

from agents.utils import parse_llm_json
from db import crud
from router import LLMRouter

logger = logging.getLogger("lumen.agents.graph")


def _split_into_sections(text: str, max_words_per_section: int = 1000) -> list[str]:
    """Split study text by headings, or into ~1000-word sections if no headings exist."""
    heading_pattern = re.compile(r"(?m)^(?:#{1,4}\s+.+|(?:Chapter|Unit|Module|Section)\s+\d+.*)$")
    matches = list(heading_pattern.finditer(text))
    if len(matches) >= 2:
        sections: list[str] = []
        for idx, match in enumerate(matches):
            start = match.start()
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)
            chunk = text[start:end].strip()
            if chunk:
                sections.append(chunk)
        return sections[:4]

    words = text.split()
    if not words:
        return []
    sections = []
    for i in range(0, len(words), max_words_per_section):
        sections.append(" ".join(words[i : i + max_words_per_section]))
    return sections[:4]


def run_concept_graph_agent(
    db: Session,
    student_id: int,
    cleaned_text: str,
    doc_id: Optional[int] = None,
) -> dict[str, Any]:
    """Agent 5: Extract concepts & prerequisite edges from study text and save to SQLite."""
    router = LLMRouter()
    sections = _split_into_sections(cleaned_text)
    if not sections:
        return {"concepts_added": 0, "prerequisites_added": 0, "concepts": []}

    combined_excerpt = "\n\n---\n\n".join(sections)[:12000]
    prompt = (
        "Read this study material and extract:\n"
        "1. All main concepts/topics covered (max 15)\n"
        "2. Which concepts must be understood BEFORE others (prerequisite relationships)\n"
        "Return JSON:\n"
        "{\n"
        '  "concepts": [{"name": "string", "description": "string"}],\n'
        '  "prerequisites": [{"concept": "string", "requires": "string"}]\n'
        "}\n"
        f"Material:\n{combined_excerpt}"
    )

    try:
        raw = router.generate(prompt, json_mode=True)
        parsed = parse_llm_json(raw, {"concepts": [], "prerequisites": []})
    except Exception as exc:
        logger.error("Concept graph extraction failed: %s", exc)
        parsed = {"concepts": [], "prerequisites": []}

    raw_concepts = parsed.get("concepts", []) if isinstance(parsed, dict) else []
    raw_prereqs = parsed.get("prerequisites", []) if isinstance(parsed, dict) else []

    name_to_concept = {}
    concepts_added = 0
    concepts_list: list[dict[str, Any]] = []

    for item in raw_concepts[:15]:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip()
        if not name:
            continue
        desc = str(item.get("description", "")).strip()
        concept, created = crud.upsert_concept(
            db=db,
            student_id=student_id,
            name=name,
            description=desc,
            source_doc_id=doc_id,
        )
        name_to_concept[name.lower()] = concept
        concepts_list.append({"id": concept.id, "name": concept.name, "description": concept.description})
        if created:
            concepts_added += 1

    prereqs_added = 0
    for edge in raw_prereqs:
        if not isinstance(edge, dict):
            continue
        concept_name = str(edge.get("concept", "")).strip()
        requires_name = str(edge.get("requires", "")).strip()
        if not concept_name or not requires_name:
            continue

        c_obj = name_to_concept.get(concept_name.lower()) or crud.get_concept_by_name_or_id(
            db, student_id, concept_name=concept_name
        )
        r_obj = name_to_concept.get(requires_name.lower()) or crud.get_concept_by_name_or_id(
            db, student_id, concept_name=requires_name
        )
        if c_obj and r_obj:
            if crud.add_prerequisite(db, c_obj.id, r_obj.id):
                prereqs_added += 1

    logger.info(
        "ConceptGraphAgent finished for student=%s doc=%s: concepts_added=%d prereqs_added=%d",
        student_id,
        doc_id,
        concepts_added,
        prereqs_added,
    )
    return {
        "concepts_added": concepts_added,
        "prerequisites_added": prereqs_added,
        "concepts": concepts_list,
    }
