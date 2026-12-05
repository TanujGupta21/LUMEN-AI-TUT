import logging
import os
import threading
from pathlib import Path
from typing import Any, Optional

import chromadb
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT / ".env")

logger = logging.getLogger("lumen.vector")

_CHROMA_LOCK = threading.Lock()
_CHROMA_CLIENTS: dict[str, Any] = {}


def _get_chroma_client(chroma_path: str):
    with _CHROMA_LOCK:
        client = _CHROMA_CLIENTS.get(chroma_path)
        if client is None:
            client = chromadb.PersistentClient(path=chroma_path)
            _CHROMA_CLIENTS[chroma_path] = client
        return client


def _resolve_chroma_path() -> str:
    raw_path = os.getenv("CHROMA_PATH", "./data/chroma")
    path = Path(raw_path)
    if not path.is_absolute():
        path = (PROJECT_ROOT / path).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return str(path)


class ChromaVectorStore:
    """Local persistent Chroma wrapper storing student study material chunks."""

    def __init__(self) -> None:
        self.chroma_path = _resolve_chroma_path()
        self.client = _get_chroma_client(self.chroma_path)

    def _get_collection(self, dim: Optional[int] = None):
        name = f"lumen_chunks_{dim}" if dim else "lumen_chunks"
        return self.client.get_or_create_collection(
            name=name,
            metadata={"hnsw:space": "cosine"},
        )

    def add_chunks(
        self,
        chunks: list[dict[str, Any]],
        embeddings: list[list[float]],
    ) -> int:
        if not chunks or not embeddings:
            return 0

        dim = len(embeddings[0])
        collection = self._get_collection(dim)

        ids = [f"doc{c['doc_id']}_chunk{c['chunk_index']}" for c in chunks]
        documents = [c["text"] for c in chunks]
        metadatas = [
            {
                "doc_id": int(c["doc_id"]),
                "student_id": int(c["student_id"]),
                "chunk_index": int(c["chunk_index"]),
                "page_number": int(c.get("page_number", 1)),
                "filename": str(c.get("filename", "")),
            }
            for c in chunks
        ]

        collection.upsert(
            ids=ids,
            documents=documents,
            embeddings=embeddings,
            metadatas=metadatas,
        )
        logger.info("Stored %d chunks in Chroma collection %s", len(chunks), collection.name)
        return len(chunks)

    def query(
        self,
        student_id: int,
        query_embedding: list[float],
        top_k: int = 5,
    ) -> list[dict[str, Any]]:
        dim = len(query_embedding)
        collection = self._get_collection(dim)
        count = collection.count()
        if count == 0:
            return []

        res = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(top_k, count),
            where={"student_id": int(student_id)},
            include=["documents", "metadatas", "distances"],
        )

        docs = res.get("documents", [[]])[0]
        metas = res.get("metadatas", [[]])[0]
        dists = res.get("distances", [[]])[0]

        results: list[dict[str, Any]] = []
        for text, meta, dist in zip(docs, metas, dists):
            results.append(
                {
                    "text": text,
                    "doc_id": meta.get("doc_id"),
                    "student_id": meta.get("student_id"),
                    "chunk_index": meta.get("chunk_index"),
                    "page_number": meta.get("page_number", 1),
                    "filename": meta.get("filename", "Uploaded Notes"),
                    "distance": float(dist) if dist is not None else None,
                }
            )
        return results

    def get_student_chunks(
        self,
        student_id: int,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for col in self.client.list_collections():
            collection = self.client.get_collection(col.name)
            data = collection.get(
                where={"student_id": int(student_id)},
                limit=limit,
                include=["documents", "metadatas"],
            )
            docs = data.get("documents") or []
            metas = data.get("metadatas") or []
            for text, meta in zip(docs, metas):
                results.append(
                    {
                        "text": text,
                        "doc_id": meta.get("doc_id"),
                        "student_id": meta.get("student_id"),
                        "chunk_index": meta.get("chunk_index"),
                        "page_number": meta.get("page_number", 1),
                        "filename": meta.get("filename", "Uploaded Notes"),
                    }
                )
        return results[:limit]

    def delete_document(self, doc_id: int) -> None:
        for col in self.client.list_collections():
            collection = self.client.get_collection(col.name)
            try:
                collection.delete(where={"doc_id": int(doc_id)})
            except Exception as exc:
                logger.warning("Failed deleting doc_id=%s from %s: %s", doc_id, col.name, exc)

    def delete_student_chunks(self, student_id: int) -> None:
        for col in self.client.list_collections():
            collection = self.client.get_collection(col.name)
            try:
                collection.delete(where={"student_id": int(student_id)})
            except Exception as exc:
                logger.warning("Failed deleting student_id=%s from %s: %s", student_id, col.name, exc)
