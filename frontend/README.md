# Pagewise frontend

Responsive React and Tailwind CSS frontend for a PDF document assistant.

## Run locally

```powershell
cd "D:\Eshu\Trivent intern\Project\frontend"
npm install
npm run dev
```

Open the local URL printed by Vite. The home page is the default route; the
Dashboard and Document chat are available from the page navigation.

## Pages

- **Home** (`#/home`): explains the document assistant and its RAG workflow.
- **Dashboard** (`#/dashboard`): select PDF files and manage the local preview list.
- **Document chat** (`#/chat`): enter questions and view the chat preview.

PDF selection and chat are frontend previews only. Files are not uploaded or
indexed, and answers are not generated until the FastAPI document and question
endpoints are connected.
