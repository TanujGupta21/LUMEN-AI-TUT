import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from agents.evaluator import run_evaluator_agent
from agents.gap import run_gap_detector_agent
from agents.ingestion import extract_and_create_document, process_document_pipeline
from agents.planner import run_planner_agent
from agents.quiz import generate_concept_summary, run_quiz_generator_agent
from agents.tutor import (
    evaluate_teach_check,
    generate_teach_check,
    run_teach_step,
    run_tutor_agent,
)
from db import crud
from db.models import SessionLocal, get_db, init_db
from vector.store import ChromaVectorStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("lumen.api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("Lumen database initialized")
    yield


app = FastAPI(
    title="Lumen AI Tutor API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request Schemas ───────────────────────────────────────────────────────────


class StudentCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    email: str = Field(..., min_length=3, max_length=255)


class QuizStartRequest(BaseModel):
    student_id: int
    num_questions: int = Field(default=5, ge=1, le=15)
    concept_id: Optional[int] = None
    session_id: Optional[int] = None
    focus_chat_doubts: bool = True


class QuizAnswerRequest(BaseModel):
    session_id: int
    student_id: int
    concept_id: int
    question: str
    student_answer: str
    correct_answer: str
    confidence_given: int = Field(..., ge=1, le=5)


class TutorAskRequest(BaseModel):
    student_id: int
    question: str = Field(..., min_length=1)
    session_id: Optional[int] = None


class TutorSessionCreateRequest(BaseModel):
    student_id: int
    title: str = Field(default="New Chat", max_length=255)


class TutorTeachRequest(BaseModel):
    student_id: int
    concept_index: int = Field(default=0, ge=0)
    action: str = Field(default="start")  # start | next | explain_again | give_example
    user_note: str = Field(default="")


class TutorCheckRequest(BaseModel):
    student_id: int
    concept_id: int
    taught_content: str
    difficulty: str = Field(default="normal")  # normal | harder


class TutorEvaluateRequest(BaseModel):
    student_id: int
    concept_id: int
    format: str = Field(default="open")  # mcq | open
    question: str
    student_answer: str
    correct_answer: str
    taught_content: str = Field(default="")
    selected_index: Optional[int] = None
    correct_index: Optional[int] = None


# ── Background Task Helper ────────────────────────────────────────────────────


def _run_ingestion_bg(
    student_id: int,
    doc_id: int,
    filename: str,
    full_text: str,
    pages: list[tuple[int, str]],
) -> None:
    db = SessionLocal()
    try:
        process_document_pipeline(
            db=db,
            student_id=student_id,
            doc_id=doc_id,
            filename=filename,
            full_text=full_text,
            pages=pages,
        )
    except Exception as exc:
        logger.error("Background ingestion failed for doc_id=%s: %s", doc_id, exc)
    finally:
        db.close()


# ── Routes ────────────────────────────────────────────────────────────────────


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/student")
def create_student(payload: StudentCreateRequest, db: Session = Depends(get_db)):
    student = crud.create_or_get_student(db, payload.name, payload.email)
    return {
        "id": student.id,
        "name": student.name,
        "email": student.email,
        "created_at": student.created_at.isoformat(),
    }


@app.get("/api/student/{student_id}")
def get_student(student_id: int, db: Session = Depends(get_db)):
    student = crud.get_student(db, student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return {
        "id": student.id,
        "name": student.name,
        "email": student.email,
        "created_at": student.created_at.isoformat(),
    }


@app.post("/api/upload")
async def upload_document(
    background_tasks: BackgroundTasks,
    student_id: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    student = crud.get_student(db, student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    try:
        doc_id, full_text, pages = extract_and_create_document(
            db=db,
            student_id=student_id,
            filename=file.filename,
            file_bytes=file_bytes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("File extraction error for %s: %s", file.filename, exc)
        raise HTTPException(status_code=500, detail=f"Failed to extract text: {exc}") from exc

    background_tasks.add_task(
        _run_ingestion_bg,
        student_id,
        doc_id,
        file.filename,
        full_text,
        pages,
    )

    doc = crud.get_document(db, doc_id)
    return {
        "doc_id": doc_id,
        "filename": file.filename,
        "file_type": doc.file_type if doc else "txt",
        "status": doc.status if doc else "processing",
        "preview_text": doc.preview_text if doc else full_text[:300],
    }


@app.get("/api/documents/{student_id}")
def list_documents(student_id: int, db: Session = Depends(get_db)):
    docs = crud.get_documents_by_student(db, student_id)
    return {
        "documents": [
            {
                "id": d.id,
                "student_id": d.student_id,
                "filename": d.filename,
                "file_type": d.file_type,
                "uploaded_at": d.uploaded_at.isoformat(),
                "status": d.status,
                "preview_text": d.preview_text,
                "error_message": d.error_message,
            }
            for d in docs
        ]
    }


@app.delete("/api/documents/{student_id}/{doc_id}")
def remove_document(student_id: int, doc_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_document(db, student_id, doc_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
    ChromaVectorStore().delete_document(doc_id)
    return {"deleted": True, "doc_id": doc_id}


@app.delete("/api/documents/{student_id}")
def clear_documents(student_id: int, db: Session = Depends(get_db)):
    count = crud.delete_all_documents(db, student_id)
    ChromaVectorStore().delete_student_chunks(student_id)
    return {"deleted_count": count}


@app.get("/api/concepts/{student_id}")
def list_concepts(student_id: int, db: Session = Depends(get_db)):
    return {"concepts": crud.get_concepts_with_mastery(db, student_id)}


@app.get("/api/concepts/{student_id}/{concept_id}/summary")
def get_concept_summary(student_id: int, concept_id: int, db: Session = Depends(get_db)):
    result = generate_concept_summary(db, student_id, concept_id)
    if not result:
        raise HTTPException(status_code=404, detail="Concept not found")
    return result


@app.get("/api/graph/{student_id}")
def get_concept_graph(student_id: int, db: Session = Depends(get_db)):
    concepts = crud.get_concepts_with_mastery(db, student_id)
    edges = crud.get_prerequisites_for_student(db, student_id)

    color_map = {
        "mastered": "#10B981",
        "improving": "#F59E0B",
        "weak": "#EF4444",
        "not_tested": "#71717A",
    }

    nodes = [
        {
            **c,
            "color": color_map.get(c["status"], "#71717A"),
        }
        for c in concepts
    ]
    formatted_edges = [
        {
            "id": f"e-{e['requires_concept_id']}-{e['concept_id']}",
            "source": e["requires_concept_id"],
            "target": e["concept_id"],
        }
        for e in edges
    ]
    return {"nodes": nodes, "edges": formatted_edges}


@app.post("/api/quiz/start")
def start_quiz(payload: QuizStartRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    quiz_meta: dict = {}
    questions = run_quiz_generator_agent(
        db=db,
        student_id=payload.student_id,
        num_questions=payload.num_questions,
        concept_id=payload.concept_id,
        session_id=payload.session_id,
        focus_chat_doubts=payload.focus_chat_doubts,
        out_meta=quiz_meta,
    )
    if not questions:
        raise HTTPException(
            status_code=400,
            detail="No concepts found yet. Please upload study material first.",
        )

    session = crud.create_quiz_session(db, payload.student_id)
    return {
        "session_id": session.id,
        "student_id": payload.student_id,
        "started_at": session.started_at.isoformat(),
        "questions": questions,
        "focused_on_doubts": bool(quiz_meta.get("focused_on_doubts", False)),
        "doubt_topics": quiz_meta.get("doubt_topics", []),
    }


@app.post("/api/quiz/answer")
def submit_quiz_answer(payload: QuizAnswerRequest, db: Session = Depends(get_db)):
    session = crud.get_quiz_session(db, payload.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Quiz session not found")

    result = run_evaluator_agent(
        db=db,
        session_id=payload.session_id,
        student_id=payload.student_id,
        concept_id=payload.concept_id,
        question=payload.question,
        student_answer=payload.student_answer,
        correct_answer=payload.correct_answer,
        confidence_given=payload.confidence_given,
    )
    return result


@app.get("/api/quiz/session/{session_id}")
def get_quiz_session(session_id: int, db: Session = Depends(get_db)):
    summary = crud.get_quiz_session_summary(db, session_id)
    if not summary:
        raise HTTPException(status_code=404, detail="Quiz session not found")
    return summary


@app.post("/api/tutor/ask")
def ask_tutor(payload: TutorAskRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    return run_tutor_agent(
        db=db,
        student_id=payload.student_id,
        question=payload.question,
        session_id=payload.session_id,
    )


@app.get("/api/tutor/sessions/{student_id}")
def list_tutor_sessions(student_id: int, db: Session = Depends(get_db)):
    student = crud.get_student(db, student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return {"sessions": crud.list_tutor_sessions(db, student_id)}


@app.post("/api/tutor/sessions")
def create_tutor_session(payload: TutorSessionCreateRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    session = crud.create_tutor_session(db, payload.student_id, title=payload.title)
    return {
        "id": session.id,
        "student_id": session.student_id,
        "title": session.title,
        "summary": session.summary or "",
        "active_concepts": [],
        "message_count": 0,
        "last_message_preview": "",
        "created_at": session.created_at.isoformat(),
        "updated_at": session.updated_at.isoformat(),
    }


@app.delete("/api/tutor/sessions/{student_id}/{session_id}")
def remove_tutor_session(student_id: int, session_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_tutor_session(db, student_id, session_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Chat session not found")
    return {"deleted": True, "session_id": session_id}


@app.get("/api/tutor/history/{student_id}")
def tutor_history(
    student_id: int,
    session_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    session = crud.get_or_create_active_tutor_session(db, student_id, session_id=session_id)
    messages = crud.get_tutor_history(db, student_id, session_id=session.id)
    return {
        "session": crud.serialize_tutor_session(db, session),
        "messages": messages,
    }


@app.post("/api/tutor/teach")
def teach_step(payload: TutorTeachRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    try:
        return run_teach_step(
            db=db,
            student_id=payload.student_id,
            concept_index=payload.concept_index,
            action=payload.action,
            user_note=payload.user_note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/tutor/check")
def check_understanding(payload: TutorCheckRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    try:
        return generate_teach_check(
            db=db,
            student_id=payload.student_id,
            concept_id=payload.concept_id,
            taught_content=payload.taught_content,
            difficulty=payload.difficulty,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/tutor/evaluate")
def evaluate_check(payload: TutorEvaluateRequest, db: Session = Depends(get_db)):
    student = crud.get_student(db, payload.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return evaluate_teach_check(
        db=db,
        student_id=payload.student_id,
        concept_id=payload.concept_id,
        fmt=payload.format,
        question=payload.question,
        student_answer=payload.student_answer,
        correct_answer=payload.correct_answer,
        taught_content=payload.taught_content,
        selected_index=payload.selected_index,
        correct_index=payload.correct_index,
    )


@app.get("/api/gaps/{student_id}")
def get_gaps(student_id: int, db: Session = Depends(get_db)):
    return run_gap_detector_agent(db, student_id)


@app.get("/api/plan/{student_id}")
def get_study_plan(
    student_id: int,
    exam_date: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    if not refresh and not exam_date:
        existing = crud.get_latest_study_plan(db, student_id)
        if existing and existing.get("plan"):
            return existing

    return run_planner_agent(db, student_id, exam_date=exam_date)
