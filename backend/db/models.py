import os
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    create_engine,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")


def _resolve_database_url() -> str:
    raw_url = os.getenv("DATABASE_URL", "sqlite:///./data/lumen.db")
    if raw_url.startswith("sqlite:///./"):
        rel_path = raw_url.removeprefix("sqlite:///./")
        abs_path = (PROJECT_ROOT / rel_path).resolve()
        abs_path.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{abs_path.as_posix()}"
    return raw_url


DATABASE_URL = _resolve_database_url()

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Student(Base):
    __tablename__ = "students"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    documents = relationship("Document", back_populates="student", cascade="all, delete-orphan")
    concepts = relationship("Concept", back_populates="student", cascade="all, delete-orphan")
    masteries = relationship("Mastery", back_populates="student", cascade="all, delete-orphan")
    quiz_sessions = relationship("QuizSession", back_populates="student", cascade="all, delete-orphan")
    study_plans = relationship("StudyPlan", back_populates="student", cascade="all, delete-orphan")
    tutor_sessions = relationship("TutorSession", back_populates="student", cascade="all, delete-orphan")
    tutor_messages = relationship("TutorMessage", back_populates="student", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(500), nullable=False)
    file_type = Column(String(20), nullable=False)  # pdf | docx | pptx | image | txt
    uploaded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    status = Column(String(30), default="processing", nullable=False)  # processing | ready | error
    preview_text = Column(Text, default="", nullable=False)
    error_message = Column(Text, nullable=True)

    student = relationship("Student", back_populates="documents")


class Concept(Base):
    __tablename__ = "concepts"
    __table_args__ = (UniqueConstraint("student_id", "name", name="uq_student_concept_name"),)

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="", nullable=False)
    source_doc_id = Column(Integer, ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)

    student = relationship("Student", back_populates="concepts")
    mastery = relationship("Mastery", back_populates="concept", uselist=False, cascade="all, delete-orphan")


class Prerequisite(Base):
    __tablename__ = "prerequisites"
    __table_args__ = (UniqueConstraint("concept_id", "requires_concept_id", name="uq_prereq_edge"),)

    id = Column(Integer, primary_key=True, index=True)
    concept_id = Column(Integer, ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    requires_concept_id = Column(Integer, ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)


class Mastery(Base):
    __tablename__ = "mastery"
    __table_args__ = (UniqueConstraint("student_id", "concept_id", name="uq_student_concept_mastery"),)

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(Integer, ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    confidence_score = Column(Float, nullable=True)
    correct_rate = Column(Float, nullable=True)
    attempts = Column(Integer, default=0, nullable=False)
    last_tested = Column(DateTime(timezone=True), nullable=True)

    student = relationship("Student", back_populates="masteries")
    concept = relationship("Concept", back_populates="mastery")


class QuizSession(Base):
    __tablename__ = "quiz_sessions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    ended_at = Column(DateTime(timezone=True), nullable=True)

    student = relationship("Student", back_populates="quiz_sessions")
    answers = relationship("QuizAnswer", back_populates="session", cascade="all, delete-orphan")


class QuizAnswer(Base):
    __tablename__ = "quiz_answers"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("quiz_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(Integer, ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    question_text = Column(Text, nullable=False)
    student_answer = Column(Text, nullable=False)
    correct_answer = Column(Text, default="", nullable=False)
    is_correct = Column(Boolean, nullable=False)
    confidence_given = Column(Integer, nullable=False)  # 1-5
    illusion_of_knowing = Column(Boolean, default=False, nullable=False)
    feedback = Column(Text, default="", nullable=False)
    evaluated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    session = relationship("QuizSession", back_populates="answers")


class StudyPlan(Base):
    __tablename__ = "study_plans"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    generated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    plan_json = Column(Text, nullable=False)

    student = relationship("Student", back_populates="study_plans")


class TutorSession(Base):
    __tablename__ = "tutor_sessions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), default="New Chat", nullable=False)
    summary = Column(Text, default="", nullable=False)
    active_concepts_json = Column(Text, default="[]", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("Student", back_populates="tutor_sessions")
    messages = relationship("TutorMessage", back_populates="session", cascade="all, delete-orphan")


class TutorMessage(Base):
    __tablename__ = "tutor_messages"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(Integer, ForeignKey("tutor_sessions.id", ondelete="CASCADE"), nullable=True, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    source_doc = Column(String(500), nullable=True)
    source_page = Column(Integer, nullable=True)
    verification_json = Column(Text, nullable=True)
    turn = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    student = relationship("Student", back_populates="tutor_messages")
    session = relationship("TutorSession", back_populates="messages")


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    if DATABASE_URL.startswith("sqlite"):
        from sqlalchemy import text

        with engine.connect() as conn:
            cols = [row[1] for row in conn.execute(text("PRAGMA table_info(quiz_answers)")).fetchall()]
            if cols and "correct_answer" not in cols:
                conn.execute(text("ALTER TABLE quiz_answers ADD COLUMN correct_answer TEXT NOT NULL DEFAULT ''"))
                conn.commit()

            msg_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(tutor_messages)")).fetchall()]
            if msg_cols:
                changed = False
                if "session_id" not in msg_cols:
                    conn.execute(text("ALTER TABLE tutor_messages ADD COLUMN session_id INTEGER REFERENCES tutor_sessions(id) ON DELETE CASCADE"))
                    changed = True
                if "verification_json" not in msg_cols:
                    conn.execute(text("ALTER TABLE tutor_messages ADD COLUMN verification_json TEXT"))
                    changed = True
                if changed:
                    conn.commit()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
