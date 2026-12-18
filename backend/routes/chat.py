"""RAG question-answering API route."""

import uuid

from fastapi import APIRouter, Depends, HTTPException

from .deps import require_user

try:
    from .. import db, rag
    from ..schemas import QuestionRequest
except ImportError:
    import db
    import rag
    from schemas import QuestionRequest

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/ask")
def ask_question(
    request: QuestionRequest,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Answer a question using authorized user PDFs (lazy-loading from Supabase if needed)."""
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a question.")

    target_ids: list[uuid.UUID] = []
    if request.session_id is not None:
        target_ids.append(request.session_id)
    if request.session_ids:
        for sid in request.session_ids:
            if sid not in target_ids:
                target_ids.append(sid)

    if not target_ids:
        raise HTTPException(
            status_code=409,
            detail="Upload and process a PDF before asking a question.",
        )

    authorized_docs = db.get_authorized_documents(
        user["id"], [str(sid) for sid in target_ids]
    )
    authorized_map = {row["id"]: row for row in authorized_docs}
    valid_ids = [sid for sid in target_ids if str(sid) in authorized_map]

    for sid in valid_ids:
        if not rag.has_pdf_session(sid):
            doc_row = authorized_map[str(sid)]
            raw_bytes = doc_row.get("file_bytes")
            if isinstance(raw_bytes, (bytes, bytearray)) and raw_bytes:
                rag.index_pdf(
                    sid,
                    bytes(raw_bytes),
                    str(doc_row["name"]),
                    user_id=user["id"],
                )

    history_payload = (
        [{"role": turn.role, "content": turn.content} for turn in request.chat_history]
        if request.chat_history
        else None
    )
    result = rag.run_rag_pipeline(
        user["id"],
        valid_ids,
        question,
        chat_history=history_payload,
    )
    return {
        "answer": result["answer"],
        "sources": result["sources"],
        "source_citations": result["source_citations"],
        "filename": result["fallback_filename"],
        "metrics": result.get("metrics") or {},
    }

