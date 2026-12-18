"""Document upload, streaming preview, scope management, and deletion API routes."""

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from .deps import clear_rag_sessions, require_user

try:
    from .. import db, rag
    from ..schemas import DocumentScopeUpdate
except ImportError:
    import db
    import rag
    from schemas import DocumentScopeUpdate

MAX_PDF_BYTES = 20 * 1024 * 1024

router = APIRouter(prefix="/api", tags=["documents"])


@router.post("/upload")
async def upload_pdf(
    session_id: uuid.UUID = Form(...),
    file: UploadFile = File(...),
    access_scope: str = Form("all"),
    conversation_id: str | None = Form(None),
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Validate, index, and store an uploaded PDF file in Supabase."""
    if access_scope not in {"conversation", "all"}:
        raise HTTPException(status_code=422, detail="Invalid access scope.")

    try:
        filename = Path(file.filename or "document.pdf").name
        if Path(filename).suffix.lower() != ".pdf":
            raise HTTPException(status_code=415, detail="Please upload a PDF file.")

        pdf_bytes = await file.read(MAX_PDF_BYTES + 1)
        if not pdf_bytes:
            raise HTTPException(
                status_code=422,
                detail="The uploaded PDF file is empty.",
            )
        if len(pdf_bytes) > MAX_PDF_BYTES:
            raise HTTPException(
                status_code=413,
                detail="The PDF is too large. Maximum upload size is 20 MB.",
            )
        if not pdf_bytes.lstrip().startswith(b"%PDF-"):
            raise HTTPException(
                status_code=415,
                detail="Invalid PDF file content. Please upload a valid PDF document.",
            )

        await run_in_threadpool(
            db.save_user_document,
            doc_id=str(session_id),
            user_id=user["id"],
            conversation_id=conversation_id if access_scope == "conversation" else None,
            name=filename,
            size_bytes=len(pdf_bytes),
            page_count=None,
            chunk_count=None,
            access_scope=access_scope,
            status="indexing",
            error=None,
            thumbnail=None,
            file_bytes=pdf_bytes,
        )
        try:
            indexed = await run_in_threadpool(
                rag.index_pdf,
                session_id,
                pdf_bytes,
                filename,
                user_id=user["id"],
            )
            await run_in_threadpool(
                db.save_user_document,
                doc_id=str(session_id),
                user_id=user["id"],
                conversation_id=conversation_id if access_scope == "conversation" else None,
                name=filename,
                size_bytes=len(pdf_bytes),
                page_count=int(indexed["pages"]),
                chunk_count=int(indexed["chunks"]),
                access_scope=access_scope,
                status="ready",
                error=None,
                thumbnail=str(indexed.get("thumbnail") or "") or None,
                file_bytes=None,
            )
            return indexed
        except Exception:
            await run_in_threadpool(
                db.delete_user_document, user["id"], str(session_id)
            )
            await run_in_threadpool(rag.delete_pdf_session, session_id)
            raise
    finally:
        await file.close()


@router.get("/documents/{doc_id}/file", response_model=None)
def download_document_file(
    doc_id: uuid.UUID,
    user: dict[str, str] = Depends(require_user),
) -> Response:
    """Stream stored PDF bytes from Supabase for inline browser preview."""
    doc = db.get_user_document_file(user["id"], str(doc_id))
    if doc is None:
        raise HTTPException(status_code=404, detail="PDF file not found.")

    safe_name = re.sub(r'["\\\r\n]', "_", str(doc["name"]))
    return Response(
        content=doc["file_bytes"],
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}"',
            "Cache-Control": "private, max-age=300",
        },
    )


@router.patch("/documents/{doc_id}")
def patch_document_scope(
    doc_id: uuid.UUID,
    request: DocumentScopeUpdate,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Persist PDF access scope changes in Supabase."""
    updated = db.update_document_scope(
        user["id"],
        str(doc_id),
        request.access_scope,
        request.conversation_id if request.access_scope == "conversation" else None,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"updated": True}


@router.delete("/documents/{doc_id}")
def delete_document(
    doc_id: uuid.UUID,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Delete a PDF from Supabase and clear its in-memory session."""
    removed = db.delete_user_document(user["id"], str(doc_id))
    rag.delete_pdf_session(doc_id)
    return {"removed": removed}


@router.delete("/documents")
def clear_documents(
    user: dict[str, str] = Depends(require_user),
) -> dict[str, int]:
    """Remove all PDFs owned by the signed-in user."""
    removed_ids = db.clear_user_documents(user["id"])
    clear_rag_sessions(removed_ids)
    return {"removed_count": len(removed_ids)}


@router.delete("/sessions/{session_id}")
def delete_session(
    session_id: uuid.UUID,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Delete an indexed PDF session from memory and Supabase."""
    db.delete_user_document(user["id"], str(session_id))
    return {"removed": rag.delete_pdf_session(session_id)}

