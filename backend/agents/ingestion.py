from concurrent.futures import ThreadPoolExecutor
import io
import logging
import re
from pathlib import Path
from typing import Any

from PIL import Image
from sqlalchemy.orm import Session

from agents.graph import run_concept_graph_agent
from db import crud
from router import EmbeddingRouter, LLMRouter
from vector.store import ChromaVectorStore

logger = logging.getLogger("lumen.agents.ingestion")

SUPPORTED_EXTENSIONS = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".pptx": "pptx",
    ".txt": "txt",
    ".md": "txt",
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
}


def detect_file_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported file extension '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}")
    return SUPPORTED_EXTENSIONS[ext]


def _clean_text(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_pages(file_bytes: bytes, file_type: str) -> list[tuple[int, str]]:
    """Return list of (page_number, text) tuples."""
    if file_type == "pdf":
        import pdfplumber

        pages: list[tuple[int, str]] = []
        with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                extracted = page.extract_text() or ""
                if extracted.strip():
                    pages.append((idx, extracted))
        return pages

    if file_type == "docx":
        from docx import Document as DocxDocument

        doc = DocxDocument(io.BytesIO(file_bytes))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        if not paragraphs:
            return []
        return [(1, "\n\n".join(paragraphs))]

    if file_type == "pptx":
        from pptx import Presentation

        prs = Presentation(io.BytesIO(file_bytes))
        slides: list[tuple[int, str]] = []
        for idx, slide in enumerate(prs.slides, start=1):
            texts: list[str] = []
            for shape in slide.shapes:
                if hasattr(shape, "text") and shape.text.strip():
                    texts.append(shape.text.strip())
            if texts:
                slides.append((idx, "\n".join(texts)))
        return slides

    if file_type == "image":
        router = LLMRouter()
        pil_image = Image.open(io.BytesIO(file_bytes))
        extracted = router.generate(
            "Extract all text from this image exactly as written, including any handwritten content",
            image=pil_image,
        )
        return [(1, extracted)] if extracted.strip() else []

    # txt / md
    try:
        decoded = file_bytes.decode("utf-8")
    except UnicodeDecodeError:
        decoded = file_bytes.decode("latin-1", errors="replace")
    return [(1, decoded)] if decoded.strip() else []


def _chunk_pages(
    pages: list[tuple[int, str]],
    doc_id: int,
    student_id: int,
    filename: str,
    chunk_tokens: int = 500,
    overlap_tokens: int = 50,
) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    chunk_index = 0
    step = max(1, chunk_tokens - overlap_tokens)

    for page_num, raw_page_text in pages:
        words = _clean_text(raw_page_text).split()
        if not words:
            continue
        for start in range(0, len(words), step):
            slice_words = words[start : start + chunk_tokens]
            chunk_text = " ".join(slice_words).strip()
            if not chunk_text:
                continue
            chunks.append(
                {
                    "doc_id": doc_id,
                    "student_id": student_id,
                    "chunk_index": chunk_index,
                    "page_number": page_num,
                    "filename": filename,
                    "text": chunk_text,
                }
            )
            chunk_index += 1
            if start + chunk_tokens >= len(words):
                break
    return chunks


def extract_and_create_document(
    db: Session,
    student_id: int,
    filename: str,
    file_bytes: bytes,
) -> tuple[int, str, list[tuple[int, str]]]:
    """Synchronously extract text and create the initial processing Document row."""
    file_type = detect_file_type(filename)
    pages = _extract_pages(file_bytes, file_type)
    full_text = _clean_text("\n\n".join(text for _, text in pages))
    if not full_text:
        raise ValueError("No readable text could be extracted from the uploaded file.")

    preview = full_text[:300]
    doc = crud.create_document(
        db=db,
        student_id=student_id,
        filename=filename,
        file_type=file_type,
        status="processing",
        preview_text=preview,
    )
    return doc.id, full_text, pages


def process_document_pipeline(
    db: Session,
    student_id: int,
    doc_id: int,
    filename: str,
    full_text: str,
    pages: list[tuple[int, str]],
) -> dict[str, Any]:
    """Chunk, embed into Chroma, extract concept graph, and mark document ready."""
    try:
        chunks = _chunk_pages(
            pages=pages,
            doc_id=doc_id,
            student_id=student_id,
            filename=filename,
            chunk_tokens=500,
            overlap_tokens=50,
        )
        embedder = EmbeddingRouter()

        def _embed_all_chunks() -> list[list[float]]:
            if len(chunks) <= 1:
                return [embedder.embed(c["text"]) for c in chunks]
            with ThreadPoolExecutor(max_workers=min(6, len(chunks))) as pool:
                return list(pool.map(lambda c: embedder.embed(c["text"]), chunks))

        # Embed chunks in worker threads while running ConceptGraph extraction on main db session
        with ThreadPoolExecutor(max_workers=1) as bg_pool:
            embed_future = bg_pool.submit(_embed_all_chunks)
            graph_result = run_concept_graph_agent(
                db=db,
                student_id=student_id,
                cleaned_text=full_text,
                doc_id=doc_id,
            )
            embeddings = embed_future.result()

        store = ChromaVectorStore()
        chunk_count = store.add_chunks(chunks, embeddings)

        crud.update_document_status(db=db, doc_id=doc_id, status="ready")
        crud.invalidate_study_plans(db=db, student_id=student_id)
        logger.info(
            "IngestionAgent completed doc_id=%s chunks=%d concepts_added=%d",
            doc_id,
            chunk_count,
            graph_result["concepts_added"],
        )
        return {
            "doc_id": doc_id,
            "concepts_found": graph_result["concepts"],
            "concepts_added": graph_result["concepts_added"],
            "prerequisites_added": graph_result["prerequisites_added"],
            "chunk_count": chunk_count,
            "status": "ready",
        }
    except Exception as exc:
        logger.exception("IngestionAgent failed for doc_id=%s: %s", doc_id, exc)
        crud.update_document_status(
            db=db,
            doc_id=doc_id,
            status="error",
            error_message=str(exc),
        )
        raise
