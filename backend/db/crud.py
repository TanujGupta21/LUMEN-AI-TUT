import json
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session

from db.models import (
    Concept,
    Document,
    Mastery,
    Prerequisite,
    QuizAnswer,
    QuizSession,
    Student,
    StudyPlan,
    TutorMessage,
    TutorSession,
)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ── Students ──────────────────────────────────────────────────────────────────


def create_or_get_student(db: Session, name: str, email: str) -> Student:
    normalized_email = email.strip().lower()
    existing = db.query(Student).filter(Student.email == normalized_email).first()
    if existing:
        if name.strip() and existing.name != name.strip():
            existing.name = name.strip()
            db.commit()
            db.refresh(existing)
        return existing

    student = Student(name=name.strip(), email=normalized_email)
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


def get_student(db: Session, student_id: int) -> Optional[Student]:
    return db.query(Student).filter(Student.id == student_id).first()


# ── Documents ─────────────────────────────────────────────────────────────────


def create_document(
    db: Session,
    student_id: int,
    filename: str,
    file_type: str,
    status: str = "processing",
    preview_text: str = "",
) -> Document:
    doc = Document(
        student_id=student_id,
        filename=filename,
        file_type=file_type,
        status=status,
        preview_text=preview_text,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


def update_document_status(
    db: Session,
    doc_id: int,
    status: str,
    preview_text: Optional[str] = None,
    error_message: Optional[str] = None,
) -> Optional[Document]:
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        return None
    doc.status = status
    if preview_text is not None:
        doc.preview_text = preview_text
    if error_message is not None:
        doc.error_message = error_message
    db.commit()
    db.refresh(doc)
    return doc


def get_documents_by_student(db: Session, student_id: int) -> list[Document]:
    return (
        db.query(Document)
        .filter(Document.student_id == student_id)
        .order_by(Document.uploaded_at.desc())
        .all()
    )


def get_document(db: Session, doc_id: int) -> Optional[Document]:
    return db.query(Document).filter(Document.id == doc_id).first()


def delete_document(db: Session, student_id: int, doc_id: int) -> bool:
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.student_id == student_id)
        .first()
    )
    if not doc:
        return False

    concept_ids = [
        c.id
        for c in db.query(Concept.id)
        .filter(Concept.student_id == student_id, Concept.source_doc_id == doc_id)
        .all()
    ]
    if concept_ids:
        db.query(Prerequisite).filter(
            (Prerequisite.concept_id.in_(concept_ids))
            | (Prerequisite.requires_concept_id.in_(concept_ids))
        ).delete(synchronize_session=False)
        db.query(Mastery).filter(Mastery.concept_id.in_(concept_ids)).delete(
            synchronize_session=False
        )
        db.query(QuizAnswer).filter(QuizAnswer.concept_id.in_(concept_ids)).delete(
            synchronize_session=False
        )
        db.query(Concept).filter(Concept.id.in_(concept_ids)).delete(
            synchronize_session=False
        )

    db.query(StudyPlan).filter(StudyPlan.student_id == student_id).delete(
        synchronize_session=False
    )
    db.delete(doc)
    db.commit()
    return True


def delete_all_documents(db: Session, student_id: int) -> int:
    docs = db.query(Document).filter(Document.student_id == student_id).all()
    count = len(docs)

    concept_ids = [
        c.id for c in db.query(Concept.id).filter(Concept.student_id == student_id).all()
    ]
    session_ids = [
        s.id
        for s in db.query(QuizSession.id).filter(QuizSession.student_id == student_id).all()
    ]

    if session_ids:
        db.query(QuizAnswer).filter(QuizAnswer.session_id.in_(session_ids)).delete(
            synchronize_session=False
        )
        db.query(QuizSession).filter(QuizSession.id.in_(session_ids)).delete(
            synchronize_session=False
        )

    if concept_ids:
        db.query(Prerequisite).filter(
            (Prerequisite.concept_id.in_(concept_ids))
            | (Prerequisite.requires_concept_id.in_(concept_ids))
        ).delete(synchronize_session=False)
        db.query(Mastery).filter(Mastery.concept_id.in_(concept_ids)).delete(
            synchronize_session=False
        )
        db.query(Concept).filter(Concept.id.in_(concept_ids)).delete(
            synchronize_session=False
        )

    db.query(StudyPlan).filter(StudyPlan.student_id == student_id).delete(
        synchronize_session=False
    )
    db.query(TutorMessage).filter(TutorMessage.student_id == student_id).delete(
        synchronize_session=False
    )
    db.query(TutorSession).filter(TutorSession.student_id == student_id).delete(
        synchronize_session=False
    )
    db.query(Document).filter(Document.student_id == student_id).delete(
        synchronize_session=False
    )
    db.commit()
    return count


# ── Concepts & Prerequisites ──────────────────────────────────────────────────


def upsert_concept(
    db: Session,
    student_id: int,
    name: str,
    description: str = "",
    source_doc_id: Optional[int] = None,
) -> tuple[Concept, bool]:
    clean_name = name.strip()
    existing = (
        db.query(Concept)
        .filter(Concept.student_id == student_id, Concept.name.ilike(clean_name))
        .first()
    )
    if existing:
        if description and not existing.description:
            existing.description = description
            db.commit()
            db.refresh(existing)
        return existing, False

    concept = Concept(
        student_id=student_id,
        name=clean_name,
        description=description.strip(),
        source_doc_id=source_doc_id,
    )
    db.add(concept)
    db.flush()

    mastery = Mastery(
        student_id=student_id,
        concept_id=concept.id,
        confidence_score=None,
        correct_rate=None,
        attempts=0,
        last_tested=None,
    )
    db.add(mastery)
    db.commit()
    db.refresh(concept)
    return concept, True


def add_prerequisite(db: Session, concept_id: int, requires_concept_id: int) -> bool:
    if concept_id == requires_concept_id:
        return False
    existing = (
        db.query(Prerequisite)
        .filter(
            Prerequisite.concept_id == concept_id,
            Prerequisite.requires_concept_id == requires_concept_id,
        )
        .first()
    )
    if existing:
        return False
    edge = Prerequisite(concept_id=concept_id, requires_concept_id=requires_concept_id)
    db.add(edge)
    db.commit()
    return True


def get_concepts_with_mastery(db: Session, student_id: int) -> list[dict[str, Any]]:
    rows = (
        db.query(Concept, Mastery, Document)
        .outerjoin(Mastery, (Mastery.concept_id == Concept.id) & (Mastery.student_id == student_id))
        .outerjoin(Document, Document.id == Concept.source_doc_id)
        .filter(Concept.student_id == student_id)
        .order_by(Concept.id.asc())
        .all()
    )
    results: list[dict[str, Any]] = []
    for concept, mastery, doc in rows:
        correct_rate = mastery.correct_rate if mastery else None
        attempts = mastery.attempts if mastery else 0
        if correct_rate is None or attempts == 0:
            status = "not_tested"
        elif correct_rate > 0.8:
            status = "mastered"
        elif correct_rate >= 0.4:
            status = "improving"
        else:
            status = "weak"

        results.append(
            {
                "id": concept.id,
                "student_id": concept.student_id,
                "name": concept.name,
                "description": concept.description,
                "source_doc_id": concept.source_doc_id,
                "source_doc": doc.filename if doc else None,
                "confidence_score": mastery.confidence_score if mastery else None,
                "correct_rate": correct_rate,
                "attempts": attempts,
                "last_tested": mastery.last_tested.isoformat() if mastery and mastery.last_tested else None,
                "status": status,
            }
        )
    return results


def get_concept_by_name_or_id(
    db: Session,
    student_id: int,
    concept_id: Optional[int] = None,
    concept_name: Optional[str] = None,
) -> Optional[Concept]:
    if concept_id is not None:
        return (
            db.query(Concept)
            .filter(Concept.id == concept_id, Concept.student_id == student_id)
            .first()
        )
    if concept_name:
        return (
            db.query(Concept)
            .filter(Concept.student_id == student_id, Concept.name.ilike(concept_name.strip()))
            .first()
        )
    return None


def get_prerequisites_for_student(db: Session, student_id: int) -> list[dict[str, int]]:
    concept_ids = [
        c.id for c in db.query(Concept.id).filter(Concept.student_id == student_id).all()
    ]
    if not concept_ids:
        return []
    edges = (
        db.query(Prerequisite)
        .filter(Prerequisite.concept_id.in_(concept_ids))
        .all()
    )
    return [
        {"id": e.id, "concept_id": e.concept_id, "requires_concept_id": e.requires_concept_id}
        for e in edges
    ]


# ── Mastery & Quiz ────────────────────────────────────────────────────────────


def update_mastery(
    db: Session,
    student_id: int,
    concept_id: int,
    score: float,
    confidence_given: int,
) -> Mastery:
    mastery = (
        db.query(Mastery)
        .filter(Mastery.student_id == student_id, Mastery.concept_id == concept_id)
        .first()
    )
    normalized_conf = max(1, min(5, int(confidence_given))) / 5.0
    if not mastery:
        mastery = Mastery(
            student_id=student_id,
            concept_id=concept_id,
            confidence_score=normalized_conf,
            correct_rate=float(score),
            attempts=1,
            last_tested=utcnow(),
        )
        db.add(mastery)
    else:
        prev_attempts = mastery.attempts or 0
        prev_rate = mastery.correct_rate if mastery.correct_rate is not None else 0.0
        prev_conf = mastery.confidence_score if mastery.confidence_score is not None else normalized_conf

        new_attempts = prev_attempts + 1
        mastery.correct_rate = ((prev_rate * prev_attempts) + float(score)) / new_attempts
        mastery.confidence_score = ((prev_conf * prev_attempts) + normalized_conf) / new_attempts
        mastery.attempts = new_attempts
        mastery.last_tested = utcnow()

    db.commit()
    db.refresh(mastery)
    return mastery


def create_quiz_session(db: Session, student_id: int) -> QuizSession:
    session = QuizSession(student_id=student_id)
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_quiz_session(db: Session, session_id: int) -> Optional[QuizSession]:
    return db.query(QuizSession).filter(QuizSession.id == session_id).first()


def save_quiz_answer(
    db: Session,
    session_id: int,
    concept_id: int,
    question_text: str,
    student_answer: str,
    is_correct: bool,
    confidence_given: int,
    illusion_of_knowing: bool,
    feedback: str,
    correct_answer: str = "",
) -> QuizAnswer:
    answer = QuizAnswer(
        session_id=session_id,
        concept_id=concept_id,
        question_text=question_text,
        student_answer=student_answer,
        correct_answer=correct_answer,
        is_correct=is_correct,
        confidence_given=max(1, min(5, int(confidence_given))),
        illusion_of_knowing=illusion_of_knowing,
        feedback=feedback,
    )
    db.add(answer)
    session = db.query(QuizSession).filter(QuizSession.id == session_id).first()
    if session:
        session.ended_at = utcnow()
    db.commit()
    db.refresh(answer)
    return answer


def get_quiz_session_summary(db: Session, session_id: int) -> Optional[dict[str, Any]]:
    session = get_quiz_session(db, session_id)
    if not session:
        return None
    rows = (
        db.query(QuizAnswer, Concept)
        .join(Concept, Concept.id == QuizAnswer.concept_id)
        .filter(QuizAnswer.session_id == session_id)
        .order_by(QuizAnswer.evaluated_at.asc())
        .all()
    )
    answers_list = []
    strong_concepts = set()
    weak_concepts = set()
    illusions = []

    for ans, concept in rows:
        item = {
            "id": ans.id,
            "concept_id": ans.concept_id,
            "concept_name": concept.name,
            "question_text": ans.question_text,
            "student_answer": ans.student_answer,
            "correct_answer": ans.correct_answer,
            "is_correct": ans.is_correct,
            "confidence_given": ans.confidence_given,
            "illusion_of_knowing": ans.illusion_of_knowing,
            "feedback": ans.feedback,
            "evaluated_at": ans.evaluated_at.isoformat(),
        }
        answers_list.append(item)
        if ans.is_correct:
            strong_concepts.add(concept.name)
        else:
            weak_concepts.add(concept.name)
        if ans.illusion_of_knowing:
            illusions.append(concept.name)

    total = len(answers_list)
    correct_count = sum(1 for a in answers_list if a["is_correct"])
    return {
        "session_id": session.id,
        "student_id": session.student_id,
        "started_at": session.started_at.isoformat(),
        "ended_at": session.ended_at.isoformat() if session.ended_at else None,
        "total_answered": total,
        "correct_count": correct_count,
        "accuracy": round(correct_count / total, 2) if total else 0.0,
        "strong_concepts": sorted(strong_concepts - weak_concepts),
        "weak_concepts": sorted(weak_concepts),
        "illusion_of_knowing_concepts": sorted(set(illusions)),
        "answers": answers_list,
    }


def get_recent_illusions(db: Session, student_id: int) -> set[int]:
    rows = (
        db.query(QuizAnswer.concept_id)
        .join(QuizSession, QuizSession.id == QuizAnswer.session_id)
        .filter(
            QuizSession.student_id == student_id,
            QuizAnswer.illusion_of_knowing.is_(True),
        )
        .all()
    )
    return {r[0] for r in rows}


# ── Study Plans ───────────────────────────────────────────────────────────────


def save_study_plan(db: Session, student_id: int, plan_items: list[dict[str, Any]]) -> StudyPlan:
    plan = StudyPlan(student_id=student_id, plan_json=json.dumps(plan_items))
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def invalidate_study_plans(db: Session, student_id: int) -> None:
    db.query(StudyPlan).filter(StudyPlan.student_id == student_id).delete(
        synchronize_session=False
    )
    db.commit()


def get_latest_study_plan(db: Session, student_id: int) -> Optional[dict[str, Any]]:
    plan = (
        db.query(StudyPlan)
        .filter(StudyPlan.student_id == student_id)
        .order_by(StudyPlan.generated_at.desc())
        .first()
    )
    if not plan:
        return None
    try:
        items = json.loads(plan.plan_json)
    except json.JSONDecodeError:
        items = []

    # Ensure cached plan doesn't reference deleted concepts or deleted documents
    active_concepts = {
        c.name.strip().lower()
        for c in db.query(Concept.name).filter(Concept.student_id == student_id).all()
    }
    if not active_concepts:
        return None
    active_docs = {
        d.filename.strip().lower()
        for d in db.query(Document.filename).filter(Document.student_id == student_id).all()
    }
    for item in items:
        c_name = str(item.get("concept", "")).strip().lower()
        doc_name = str(item.get("study_from_doc", "")).strip().lower()
        if c_name and c_name not in active_concepts:
            return None
        if doc_name and doc_name != "uploaded notes" and doc_name not in active_docs:
            return None

    return {
        "id": plan.id,
        "student_id": plan.student_id,
        "generated_at": plan.generated_at.isoformat(),
        "plan": items,
    }


# ── Tutor History & Sessions ──────────────────────────────────────────────────


def _parse_json_safe(raw: Optional[str], fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return fallback


def serialize_tutor_session(db: Session, session: TutorSession) -> dict[str, Any]:
    msg_count = (
        db.query(TutorMessage)
        .filter(TutorMessage.session_id == session.id)
        .count()
    )
    last_msg = (
        db.query(TutorMessage)
        .filter(TutorMessage.session_id == session.id)
        .order_by(TutorMessage.created_at.desc(), TutorMessage.id.desc())
        .first()
    )
    return {
        "id": session.id,
        "student_id": session.student_id,
        "title": session.title,
        "summary": session.summary or "",
        "active_concepts": _parse_json_safe(session.active_concepts_json, []),
        "message_count": msg_count,
        "last_message_preview": (last_msg.content[:90] if last_msg else ""),
        "created_at": session.created_at.isoformat(),
        "updated_at": session.updated_at.isoformat(),
    }


def _adopt_legacy_tutor_messages(db: Session, student_id: int) -> Optional[TutorSession]:
    """Attach any pre-migration tutor messages (session_id IS NULL) to a default session."""
    orphans = (
        db.query(TutorMessage)
        .filter(TutorMessage.student_id == student_id, TutorMessage.session_id.is_(None))
        .order_by(TutorMessage.created_at.asc(), TutorMessage.id.asc())
        .all()
    )
    if not orphans:
        return None
    first_user = next((m.content for m in orphans if m.role == "user"), "Previous Chat")
    title = (first_user[:48] + "…") if len(first_user) > 48 else first_user
    session = TutorSession(
        student_id=student_id,
        title=title or "Previous Chat",
        created_at=orphans[0].created_at,
        updated_at=orphans[-1].created_at,
    )
    db.add(session)
    db.flush()
    for m in orphans:
        m.session_id = session.id
    db.commit()
    db.refresh(session)
    return session


def create_tutor_session(
    db: Session,
    student_id: int,
    title: str = "New Chat",
) -> TutorSession:
    session = TutorSession(student_id=student_id, title=(title or "New Chat").strip()[:255])
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_tutor_session(
    db: Session,
    student_id: int,
    session_id: int,
) -> Optional[TutorSession]:
    return (
        db.query(TutorSession)
        .filter(TutorSession.id == session_id, TutorSession.student_id == student_id)
        .first()
    )


def list_tutor_sessions(db: Session, student_id: int) -> list[dict[str, Any]]:
    _adopt_legacy_tutor_messages(db, student_id)
    sessions = (
        db.query(TutorSession)
        .filter(TutorSession.student_id == student_id)
        .order_by(TutorSession.updated_at.desc(), TutorSession.id.desc())
        .all()
    )
    return [serialize_tutor_session(db, s) for s in sessions]


def get_or_create_active_tutor_session(
    db: Session,
    student_id: int,
    session_id: Optional[int] = None,
) -> TutorSession:
    _adopt_legacy_tutor_messages(db, student_id)
    if session_id is not None:
        existing = get_tutor_session(db, student_id, session_id)
        if existing:
            return existing
    latest = (
        db.query(TutorSession)
        .filter(TutorSession.student_id == student_id)
        .order_by(TutorSession.updated_at.desc(), TutorSession.id.desc())
        .first()
    )
    if latest:
        return latest
    return create_tutor_session(db, student_id, title="New Chat")


def update_tutor_session_context(
    db: Session,
    session_id: int,
    title: Optional[str] = None,
    summary: Optional[str] = None,
    active_concepts: Optional[list[str]] = None,
) -> Optional[TutorSession]:
    session = db.query(TutorSession).filter(TutorSession.id == session_id).first()
    if not session:
        return None
    if title is not None and title.strip():
        session.title = title.strip()[:255]
    if summary is not None:
        session.summary = summary.strip()
    if active_concepts is not None:
        deduped = list(dict.fromkeys(c.strip() for c in active_concepts if c and c.strip()))[:12]
        session.active_concepts_json = json.dumps(deduped)
    session.updated_at = utcnow()
    db.commit()
    db.refresh(session)
    return session


def delete_tutor_session(db: Session, student_id: int, session_id: int) -> bool:
    session = get_tutor_session(db, student_id, session_id)
    if not session:
        return False
    db.query(TutorMessage).filter(
        TutorMessage.student_id == student_id,
        TutorMessage.session_id == session_id,
    ).delete(synchronize_session=False)
    db.delete(session)
    db.commit()
    return True


def add_tutor_message(
    db: Session,
    student_id: int,
    role: str,
    content: str,
    source_doc: Optional[str] = None,
    source_page: Optional[int] = None,
    turn: int = 1,
    session_id: Optional[int] = None,
    verification: Optional[dict[str, Any]] = None,
) -> TutorMessage:
    msg = TutorMessage(
        student_id=student_id,
        session_id=session_id,
        role=role,
        content=content,
        source_doc=source_doc,
        source_page=source_page,
        verification_json=json.dumps(verification) if verification is not None else None,
        turn=turn,
    )
    db.add(msg)
    if session_id is not None:
        session = db.query(TutorSession).filter(TutorSession.id == session_id).first()
        if session:
            session.updated_at = utcnow()
    db.commit()
    db.refresh(msg)
    return msg


def get_tutor_history(
    db: Session,
    student_id: int,
    limit: int = 50,
    session_id: Optional[int] = None,
) -> list[dict[str, Any]]:
    query = db.query(TutorMessage).filter(TutorMessage.student_id == student_id)
    if session_id is not None:
        query = query.filter(TutorMessage.session_id == session_id)

    # Fetch the newest `limit` messages, then return in chronological order
    rows = (
        query.order_by(TutorMessage.created_at.desc(), TutorMessage.id.desc())
        .limit(limit)
        .all()
    )
    rows.reverse()
    return [
        {
            "id": r.id,
            "session_id": r.session_id,
            "role": r.role,
            "content": r.content,
            "source_doc": r.source_doc,
            "source_page": r.source_page,
            "verification": _parse_json_safe(r.verification_json, None),
            "turn": r.turn,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
