# PDFture.chat AI

PDFture.chat AI is a full-stack AI PDF document assistant built with **React**, **FastAPI**, **LangGraph**, **Google Gemini**, and **Supabase PostgreSQL (`pgvector`)**. Users can register and sign in securely, upload PDFs with conversation-scoped or workspace-wide access controls, inspect documents side-by-side in a split-screen reader, and ask grounded questions with verified page citations.

---

## Key Features

- **Database-Backed Authentication**: Registration with live password-strength verification (`Weak`, `Medium`, `Strong`), a 3D rotating Register/Login card, PBKDF2-SHA256 salted password hashing, and signed tokens validated directly against Supabase `users`.
- **Scoped PDF Privacy Controls**:
  - **Only This Conversation**: Locks confidential PDFs strictly to a selected chat thread.
  - **All Conversations**: Shares reference PDFs across every chat in your library, with confirmation safeguards before switching a private document to shared.
- **Full Supabase + pgvector Persistence**: Stores user accounts, conversations, ordered chat messages, rendered page-1 thumbnails, raw PDF binaries (`BYTEA`), and `3072`-dimensional `gemini-embedding-001` vector chunks (`document_chunks`) in Supabase PostgreSQL with `ON DELETE CASCADE` cleanup.
- **LangGraph Retrieval & Grounded Answers**: Uses PyMuPDF text extraction, `RecursiveCharacterTextSplitter` (`800` chunk size, `200` overlap), Gemini embeddings (`models/gemini-embedding-001`), hybrid semantic + Unicode-aware lexical reranking (including Tamil combining marks), and a compiled LangGraph workflow (`retrieve` -> `generate` or `fallback`) powered by `gemini-3.5-flash-lite`. Document-introduction requests prioritize opening excerpts; answers follow the question's language, preserve exact facts, cite source pages, distinguish similar terms, answer supported parts, and abstain only when excerpts contain no relevant evidence.
- **Split-Screen Workspace & Responsive UI**: Drag-to-resize PDF pane, full-screen chat or maximized PDF view, mobile tab switcher with full-tab PDF viewer, ChatGPT-style inline message edit/resend/delete controls, first-page PDF Library cards, centered **Indexing Queue** progress modal, and light/dark themes.

---

## Project Structure

```text
Project/
├── README.md
├── backend/
│   ├── .env.example          # Environment variable template
│   ├── requirements.txt      # Python dependencies
│   ├── server.py             # FastAPI endpoints & static SPA fallback
│   ├── auth.py               # Registration, PBKDF2 hashing & token verification
│   ├── db.py                 # Supabase PostgreSQL + pgvector schema & CRUD helpers
│   ├── Rag.py                # PyMuPDF parsing, pgvector retrieval & LangGraph pipeline
│   ├── backfill_chunks.py    # One-time migration script for pre-existing PDFs
│   └── llm.py                # Gemini LLM, embeddings & plain-text cleaning
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js        # Vite + Tailwind v4 + /api proxy to :8000
    └── src/
        ├── App.jsx           # Router, auth guard & modal host
        ├── api.js            # Fetch client with Bearer token headers
        ├── context/          # WorkspaceProvider & Supabase sync state
        ├── components/       # AppLayout, AuthModal, UploadScopeModal, UploadProcessPopup, Icon
        └── pages/            # HomePage, DashboardPage, PdfUploadPage, ChatPage, ConversationsPage, PdfLibraryPage
```

---

## Architecture & Workflow Diagrams

### System Architecture

```mermaid
flowchart LR
    Client["React 19 + Vite SPA (Tailwind CSS v4)"] -->|"/api/* (JSON + Multipart)"| API["FastAPI Server (server.py)"]
    API -->|"Register / Login / Verify"| Auth["Auth Module (auth.py)"]
    API -->|"Users, Chats, PDFs & Vector Chunks"| DB[("Supabase PostgreSQL + pgvector (db.py)")]
    API -->|"Upload & Q&A"| RAG["LangGraph RAG Pipeline (Rag.py)"]
    RAG -->|"Text & Page-1 Thumbnail"| PyMuPDF["PyMuPDF Extractor"]
    RAG -->|"pgvector Cosine Search"| DB
    RAG -->|"Embeddings & Generation"| Gemini["Google Gemini API (llm.py)"]
```

### PDF Indexing & Question-Answering Workflow

```mermaid
flowchart TD
    Upload["User Uploads PDF + Chooses Scope (Private or Shared)"] --> Parse["PyMuPDF Extracts Text & Renders Page 1 JPEG"]
    Parse --> Split["Split into Chunks (800 chars, 200 overlap)"]
    Split --> Embed["Embed Chunks Once with gemini-embedding-001 (3072 dims)"]
    Embed --> Persist["Atomically Save PDF Bytes, Metadata & Vectors to Supabase pgvector"]
    Persist --> Ask["User Asks Question in Chat"]
    Ask --> AuthCheck["Verify Token & User Ownership in Supabase"]
    AuthCheck --> QueryEmbed["Embed Question Once with gemini-embedding-001"]
    QueryEmbed --> Retrieve["LangGraph Node: pgvector Similarity Search + Hybrid Lexical Rerank"]
    Retrieve -->|"Relevant Chunks Found"| Generate["LangGraph Node: Generate Grounded Plain-Text Answer + Citations"]
    Retrieve -->|"No Match"| Fallback["LangGraph Node: Return Not-Found Fallback"]
```

---

## Setup and Execution Instructions

### Prerequisites

- **Python**: `3.10+`
- **Node.js & npm**: Node.js `18+` (recommended `20+`)
- **Google Gemini API Key**: From Google AI Studio
- **Supabase PostgreSQL Connection String**: From your Supabase project settings (`Database -> Connection string -> URI`)

### 1. Configure Environment Variables

Create `backend/.env` based on `backend/.env.example`:

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend/.env` with your credentials (URL-encode special characters like `@` -> `%40` in passwords if present):

```env
GOOGLE_API_KEY=your_gemini_api_key_here
DATABASE_URL=postgresql://postgres:your_db_password@your_supabase_host:5432/postgres?sslmode=require
```

> Database tables (`users`, `conversations`, `chat_messages`, `pdf_documents`, and pgvector-indexed `document_chunks`) and the `vector` extension are created automatically on first connection via `db.init_db()`. Deleting a PDF cascades atomically (`ON DELETE CASCADE`) to remove all associated `document_chunks` embeddings, text chunks, PDF bytes, and thumbnails.

### 2. Backend Setup, Migration & Execution

From the project root (`Project/`):

```powershell
python -m venv backend\venv
backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
.\venv\Scripts\python.exe backfill_chunks.py
.\venv\Scripts\python.exe -m uvicorn server:app --reload --host 127.0.0.1 --port 8000
```

> Run `backfill_chunks.py` once after upgrading from in-memory ChromaDB to index any pre-existing `pdf_documents` into `document_chunks` (`vector(3072)`). It is idempotent and skips documents that already have stored embeddings. If database connectivity or `GOOGLE_API_KEY` is missing, `/api/upload`, `/api/ask`, and `backfill_chunks.py` return explicit configuration/connection errors without partial chunk writes.

Verify the backend health check in a browser or terminal:

```text
GET http://127.0.0.1:8000/api/health
```

### 3. Frontend Setup & Execution

In a second terminal from the project root (`Project/`):

```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser. Vite automatically proxies all `/api/*` requests to `http://127.0.0.1:8000`.

### 4. Production Build (Optional Single-Server Mode)

To serve the built React app directly from FastAPI on port `8000`:

```powershell
cd frontend
npm run lint
npm run build
cd ..\backend
.\venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
```

---

## API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Reports API, Gemini key, and Supabase DB readiness |
| `POST` | `/api/auth/register` | Validates name, email, and non-weak password; creates user |
| `POST` | `/api/auth/login` | Strictly verifies user credentials and returns signed token |
| `GET` | `/api/workspace` | Hydrates authenticated user profile, PDFs, and chat history |
| `POST` | `/api/upload` | Extracts text, indexes into Chroma, and saves PDF bytes to Supabase |
| `GET` | `/api/documents/{doc_id}/file` | Streams stored PDF bytes inline for browser viewing |
| `PATCH` | `/api/documents/{doc_id}` | Updates document access scope (`conversation` or `all`) |
| `DELETE` | `/api/documents/{doc_id}` | Deletes PDF from Supabase and Chroma memory |
| `PUT` | `/api/conversations/{conv_id}` | Saves or updates a conversation and its ordered messages |
| `DELETE` | `/api/conversations/{conv_id}` | Deletes a conversation, messages, and private PDFs |
| `POST` | `/api/ask` | Runs LangGraph RAG pipeline across authorized PDF sessions |

---

## Sample Documents, Test Questions & Generated Responses

The examples below illustrate representative PDF contents you can upload to test scoped isolation, exact numeric/factual grounding, page citations, and out-of-scope fallback handling.

### Sample Document 1: `Company_Privacy_Policy.pdf` (Private — Only This Conversation)

**Sample Page Content:**
- **Page 1**: *"Section 1 — Purpose & Scope: This policy governs employee and client document handling across Acme Cloud Systems. Uploaded contracts marked Confidential must remain isolated per project workspace and expire after 90 days unless renewed."*
- **Page 2**: *"Section 3 — Encryption & Access: All files stored at rest use AES-256 encryption, and transport channels require TLS 1.3. Only project administrators and assigned reviewers may export audit logs."*

| Test Question | Generated Response (Plain Text) | Citations |
| :--- | :--- | :--- |
| How long are uploaded confidential contracts retained before expiration? | Uploaded contracts marked Confidential remain isolated per project workspace and expire after 90 days unless renewed (Page 1). | `Company_Privacy_Policy.pdf` (`p.1`) |
| What encryption standards are required for data at rest and in transit? | Files stored at rest use AES-256 encryption, and transport channels require TLS 1.3 (Page 2). | `Company_Privacy_Policy.pdf` (`p.2`) |
| What is the company CEO's personal phone number? | I couldn't find this information in the PDF. | `Company_Privacy_Policy.pdf` (`p.1,2`) |

---

### Sample Document 2: `Q4_Operations_Report.pdf` (Shared — All Conversations)

**Sample Page Content:**
- **Page 1**: *"Executive Overview: Q4 revenue reached \$4.82 million, representing an 18.5% year-over-year increase. Customer retention improved to 94.2% following the October onboarding redesign."*
- **Page 3**: *"Operational Milestones: Support ticket median first-response time dropped from 42 minutes in Q3 to 19 minutes in Q4. The engineering team completed the migration to managed PostgreSQL on November 14, reducing query latency by 31%."*

| Test Question | Generated Response (Plain Text) | Citations |
| :--- | :--- | :--- |
| Summarize the key Q4 financial metrics and operational improvements. | Q4 revenue reached $4.82 million, an 18.5% year-over-year increase, while customer retention improved to 94.2% after the October onboarding redesign (Page 1). Operationally, median first-response time for support tickets improved from 42 minutes in Q3 to 19 minutes in Q4, and the November 14 migration to managed PostgreSQL reduced query latency by 31% (Page 3). | `Q4_Operations_Report.pdf` (`p.1,3`) |
| When was the PostgreSQL migration completed and what was its impact? | The migration to managed PostgreSQL was completed on November 14 and reduced query latency by 31% (Page 3). | `Q4_Operations_Report.pdf` (`p.3`) |
| Who won the annual team hackathon in December? | I couldn't find this information in the PDF. | `Q4_Operations_Report.pdf` (`p.1,3`) |
