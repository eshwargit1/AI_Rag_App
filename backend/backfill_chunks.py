"""One-time idempotent migration script to embed existing Supabase PDFs into pgvector."""

from __future__ import annotations

import sys

try:
    from backend import Rag, db
except ImportError:
    import Rag
    import db


def run_backfill() -> int:
    """Embed and store chunks for any existing pdf_documents rows missing chunks."""
    db.init_db()
    pending = db.list_documents_missing_chunks()
    if not pending:
        print("No pending PDFs require chunk backfilling.")
        return 0

    migrated = 0
    for row in pending:
        doc_id = str(row["id"])
        user_id = str(row["user_id"])
        filename = str(row["name"])
        file_bytes = bytes(row["file_bytes"])

        print(f"Backfilling {filename} ({doc_id})...")
        indexed = Rag.process_and_embed_pdf(file_bytes, filename)
        db.save_chunks_for_existing_document(
            doc_id=doc_id,
            user_id=user_id,
            page_count=int(indexed["pages"]),
            chunk_count=int(indexed["chunks"]),
            thumbnail=str(indexed.get("thumbnail") or "") or None,
            chunks=indexed["embedded_chunks"],
        )
        migrated += 1
        print(f"  -> Stored {indexed['chunks']} chunks ({indexed['pages']} pages).")

    return migrated


if __name__ == "__main__":
    count = run_backfill()
    print(f"Backfill complete: {count} PDF(s) migrated to Supabase pgvector.")
    sys.exit(0)

