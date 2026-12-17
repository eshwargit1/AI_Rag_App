"""FastAPI entrypoint for the PDFture.chat AI API, Supabase persistence, and static frontend."""

import re
import uuid
from pathlib import Path

import uvicorn
from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

try:
    from backend import Rag, auth, db, llm
except ImportError:
    import Rag
    import auth
    import db
    import llm

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"
FRONTEND_ASSETS_DIR = FRONTEND_DIST_DIR / "assets"
FRONTEND_FILE = FRONTEND_DIST_DIR / "index.html"
MAX_PDF_BYTES = 20 * 1024 * 1024

app = FastAPI(title="PDFture.chat AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://pdfturechatai.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if FRONTEND_ASSETS_DIR.is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_ASSETS_DIR),
        name="frontend-assets",
    )


class QuestionRequest(BaseModel):
    session_id: uuid.UUID | None = None
    session_ids: list[uuid.UUID] | None = None
    question: str = Field(min_length=1, max_length=2000)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class DocumentScopeUpdate(BaseModel):
    access_scope: str = Field(pattern="^(conversation|all)$")
    conversation_id: str | None = None


class ChatMessagePayload(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    role: str = Field(pattern="^(user|assistant)$")
    content: str
    sources: list[int] = Field(default_factory=list)
    citations: list[dict[str, object]] = Field(default_factory=list)
    isError: bool = False
    createdAt: float | None = None


class ConversationSyncRequest(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    createdAt: float
    updatedAt: float
    messages: list[ChatMessagePayload] = Field(default_factory=list)


def require_user(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> dict[str, str]:
    """Strictly authenticate caller via Bearer header or token query parameter."""
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()
    elif token:
        raw_token = token.strip()

    if not raw_token:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in.",
        )

    try:
        return auth.verify_token(raw_token)
    except PermissionError as err:
        raise HTTPException(status_code=401, detail=str(err)) from err


@app.get("/", include_in_schema=False, response_model=None)
def home() -> FileResponse | JSONResponse:
    """Serve the built frontend app or return API status."""
    if FRONTEND_FILE.is_file():
        return FileResponse(FRONTEND_FILE)
    return JSONResponse(
        {
            "status": "ok",
            "message": "PDFture.chat AI API is running. Build frontend/dist or start the Vite dev server.",
        }
    )


@app.get("/api/health")
def health() -> dict[str, object]:
    """Health check endpoint reporting server, API key, and DB readiness."""
    db_ok = True
    try:
        db.init_db()
    except HTTPException:
        db_ok = False
    return {
        "status": "ok",
        "gemini_configured": llm.is_api_key_configured(),
        "database_connected": db_ok,
    }


@app.post("/api/auth/register")
def register(request: RegisterRequest) -> dict[str, object]:
    """Create a new user account in Supabase with password strength verification."""
    try:
        return auth.register_user(request.name, request.email, request.password)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    except FileExistsError as err:
        raise HTTPException(status_code=409, detail=str(err)) from err


@app.post("/api/auth/login")
def login(request: LoginRequest) -> dict[str, object]:
    """Strictly validate user credentials against Supabase and return signed token."""
    try:
        return auth.login_user(request.email, request.password)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    except PermissionError as err:
        raise HTTPException(status_code=401, detail=str(err)) from err


@app.get("/api/workspace")
def get_workspace(
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Load authenticated user profile, PDFs, and chat history from Supabase."""
    workspace = db.get_user_workspace(user["id"])
    return {
        "user": user,
        "documents": workspace["documents"],
        "conversations": workspace["conversations"],
    }


@app.post("/api/upload")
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
        if len(pdf_bytes) > MAX_PDF_BYTES:
            raise HTTPException(
                status_code=413,
                detail="The PDF is too large. Maximum upload size is 20 MB.",
            )

        indexed = Rag.process_and_embed_pdf(pdf_bytes, filename)
        db.save_user_document_with_chunks(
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
            file_bytes=pdf_bytes,
            chunks=indexed["embedded_chunks"],
        )
        return {
            "filename": indexed["filename"],
            "pages": indexed["pages"],
            "chunks": indexed["chunks"],
            "thumbnail": indexed["thumbnail"],
        }
    finally:
        await file.close()


@app.get("/api/documents/{doc_id}/file", response_model=None)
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


@app.patch("/api/documents/{doc_id}")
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


@app.delete("/api/documents/{doc_id}")
def delete_document(
    doc_id: uuid.UUID,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Delete a PDF owned by the user and cascade-delete all Supabase pgvector chunks."""
    removed = db.delete_user_document(user["id"], str(doc_id))
    if not removed:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"removed": True}


@app.delete("/api/documents")
def clear_documents(
    user: dict[str, str] = Depends(require_user),
) -> dict[str, int]:
    """Remove all PDFs and cascaded pgvector chunks owned by the signed-in user."""
    removed_ids = db.clear_user_documents(user["id"])
    return {"removed_count": len(removed_ids)}


@app.delete("/api/sessions/{session_id}")
def delete_session(
    session_id: uuid.UUID,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Delete an indexed PDF session and cascade-delete all associated chunks."""
    removed = db.delete_user_document(user["id"], str(session_id))
    return {"removed": removed}


@app.put("/api/conversations/{conv_id}")
def sync_conversation(
    conv_id: str,
    request: ConversationSyncRequest,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Persist a conversation and its ordered chat messages to Supabase."""
    db.sync_user_conversation(
        user_id=user["id"],
        conv_id=conv_id,
        title=request.title,
        created_at=request.createdAt,
        updated_at=request.updatedAt,
        messages=[m.model_dump() for m in request.messages],
    )
    return {"saved": True}


@app.delete("/api/conversations/{conv_id}")
def delete_conversation(
    conv_id: str,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Delete a conversation, messages, private PDFs, and cascaded chunks from Supabase."""
    removed_pdf_ids = db.delete_user_conversation(user["id"], conv_id)
    return {"removed": True, "removed_pdf_ids": removed_pdf_ids}


@app.post("/api/ask")
def ask_question(
    request: QuestionRequest,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Answer a question using authorized user chunks stored in Supabase pgvector."""
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a question.")

    target_ids: list[str] = []
    if request.session_id is not None:
        target_ids.append(str(request.session_id))
    if request.session_ids:
        for sid in request.session_ids:
            sid_str = str(sid)
            if sid_str not in target_ids:
                target_ids.append(sid_str)

    if not target_ids:
        raise HTTPException(
            status_code=409,
            detail="Upload and process a PDF before asking a question.",
        )

    result = Rag.run_rag_pipeline(user["id"], target_ids, question)
    return {
        "answer": result["answer"],
        "sources": result["sources"],
        "source_citations": result["source_citations"],
        "filename": result["fallback_filename"],
    }


@app.get("/{full_path:path}", include_in_schema=False, response_model=None)
def spa_fallback(full_path: str) -> FileResponse | JSONResponse:
    """Serve the React SPA or public assets for client-side routes."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")
    if full_path:
        dist_root = FRONTEND_DIST_DIR.resolve()
        candidate = (dist_root / full_path).resolve()
        if candidate.is_relative_to(dist_root) and candidate.is_file():
            return FileResponse(candidate)
    if FRONTEND_FILE.is_file():
        return FileResponse(FRONTEND_FILE)
    return JSONResponse(
        {
            "status": "ok",
            "message": "PDFture.chat AI API is running. Build frontend/dist or start the Vite dev server.",
        }
    )


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
