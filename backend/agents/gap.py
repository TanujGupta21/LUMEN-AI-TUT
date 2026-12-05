import logging
from collections import Counter
from typing import Any, Optional

from sqlalchemy.orm import Session

from db import crud

logger = logging.getLogger("lumen.agents.gap")


def run_gap_detector_agent(db: Session, student_id: int) -> dict[str, Any]:
    """Agent 6: Recursively walk prerequisite edges (max 3 levels) to find root gaps."""
    concepts = crud.get_concepts_with_mastery(db, student_id)
    if not concepts:
        return {"gaps": [], "most_critical_gap": None}

    edges = crud.get_prerequisites_for_student(db, student_id)
    recent_illusions = crud.get_recent_illusions(db, student_id)

    concept_by_id = {c["id"]: c for c in concepts}
    prereqs_map: dict[int, list[int]] = {}
    for edge in edges:
        prereqs_map.setdefault(edge["concept_id"], []).append(edge["requires_concept_id"])

    weak_concepts = [
        c
        for c in concepts
        if (c["correct_rate"] is not None and c["correct_rate"] < 0.5)
        or (c["id"] in recent_illusions)
    ]

    def _find_deepest_gap_chains(
        concept_id: int,
        depth: int,
        visited: set[int],
    ) -> list[list[int]]:
        if depth >= 3:
            return []
        parent_ids = prereqs_map.get(concept_id, [])
        chains: list[list[int]] = []
        for pid in parent_ids:
            if pid in visited or pid not in concept_by_id:
                continue
            p_concept = concept_by_id[pid]
            p_rate = p_concept["correct_rate"]
            is_gap = p_rate is None or p_rate < 0.6
            if is_gap:
                deeper = _find_deepest_gap_chains(pid, depth + 1, visited | {pid})
                if deeper:
                    for sub_chain in deeper:
                        chains.append(sub_chain + [concept_id])
                else:
                    chains.append([pid, concept_id])
        return chains

    raw_gaps: list[dict[str, Any]] = []
    root_impact: Counter[str] = Counter()

    for weak in weak_concepts:
        chains = _find_deepest_gap_chains(weak["id"], depth=0, visited={weak["id"]})
        if not chains:
            # Weak concept with no failing prerequisite; treat itself as root gap
            root_name = weak["name"]
            root_impact[root_name] += 1
            raw_gaps.append(
                {
                    "weak_concept": weak["name"],
                    "root_gap_concept": root_name,
                    "explanation": (
                        f"You are struggling with {weak['name']} "
                        f"(accuracy {round((weak['correct_rate'] or 0) * 100)}%), "
                        "so reviewing its core ideas first will help most."
                    ),
                    "chain": [weak["name"]],
                }
            )
            continue

        for id_chain in chains:
            named_chain = [concept_by_id[cid]["name"] for cid in id_chain]
            root_name = named_chain[0]
            root_impact[root_name] += 1
            raw_gaps.append(
                {
                    "weak_concept": weak["name"],
                    "root_gap_concept": root_name,
                    "explanation": (
                        f"You are struggling with {weak['name']} because you have not "
                        f"fully understood {root_name} which comes before it."
                    ),
                    "chain": named_chain,
                }
            )

    # Deduplicate and rank by impact of root_gap_concept
    seen = set()
    unique_gaps: list[dict[str, Any]] = []
    for g in raw_gaps:
        key = (g["weak_concept"], g["root_gap_concept"], tuple(g["chain"]))
        if key in seen:
            continue
        seen.add(key)
        g["impact_score"] = root_impact[g["root_gap_concept"]]
        unique_gaps.append(g)

    unique_gaps.sort(key=lambda item: (-item["impact_score"], -len(item["chain"])))

    most_critical: Optional[str] = (
        root_impact.most_common(1)[0][0] if root_impact else None
    )

    logger.info(
        "GapDetectorAgent student=%s gaps=%d most_critical=%s",
        student_id,
        len(unique_gaps),
        most_critical,
    )
    return {
        "gaps": unique_gaps,
        "most_critical_gap": most_critical,
    }
