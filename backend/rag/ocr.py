"""Selective OCR detection and page-level text extraction for scanned PDFs."""

from __future__ import annotations

import logging
import os
import shutil
from pathlib import Path

import pymupdf

logger = logging.getLogger(__name__)

MIN_NATIVE_TEXT_CHARS = 40

_TESSDATA_CANDIDATES = (
    Path(r"C:\Program Files\Tesseract-OCR\tessdata"),
    Path(r"C:\Program Files (x86)\Tesseract-OCR\tessdata"),
    Path("/usr/share/tesseract-ocr/5/tessdata"),
    Path("/usr/share/tesseract-ocr/4.00/tessdata"),
    Path("/usr/share/tessdata"),
)


def is_page_sparse(page: pymupdf.Page, extracted_text: str) -> bool:
    """Return True when a PDF page has insufficient native text and likely needs OCR."""
    meaningful = "".join(ch for ch in extracted_text if ch.isalnum())
    if len(meaningful) >= MIN_NATIVE_TEXT_CHARS:
        return False
    try:
        has_images = len(page.get_images(full=False)) > 0
        has_drawings = len(page.get_drawings()) > 0
        return has_images or has_drawings or len(meaningful) == 0
    except Exception:
        return len(meaningful) < MIN_NATIVE_TEXT_CHARS


def find_tessdata_dir() -> str | None:
    """Locate a Tesseract tessdata directory from environment or standard install paths."""
    env_dir = os.getenv("TESSDATA_PREFIX", "").strip()
    if env_dir and Path(env_dir).is_dir():
        return env_dir
    for candidate in _TESSDATA_CANDIDATES:
        if candidate.is_dir():
            return str(candidate)
    tess_bin = shutil.which("tesseract")
    if tess_bin:
        sibling_tessdata = Path(tess_bin).resolve().parent / "tessdata"
        if sibling_tessdata.is_dir():
            return str(sibling_tessdata)
    return None


def detect_ocr_backend() -> str | None:
    """Return the first available OCR backend ('pymupdf_tesseract', 'pytesseract', 'rapidocr'), or None."""
    if find_tessdata_dir() is not None:
        return "pymupdf_tesseract"

    if shutil.which("tesseract") or Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe").is_file():
        try:
            import pytesseract  # noqa: F401
            return "pytesseract"
        except ImportError:
            pass

    try:
        import rapidocr_onnxruntime  # noqa: F401
        return "rapidocr"
    except ImportError:
        pass

    return None


def extract_page_text_with_ocr(
    page: pymupdf.Page,
    language: str = "eng",
    dpi: int = 200,
) -> tuple[str, str | None]:
    """Run OCR on a single PyMuPDF page using the available host OCR backend."""
    backend = detect_ocr_backend()
    if backend is None:
        return "", None

    if backend == "pymupdf_tesseract":
        tessdata = find_tessdata_dir()
        try:
            tp = page.get_textpage_ocr(
                flags=0,
                language=language,
                dpi=dpi,
                full=True,
                tessdata=tessdata,
            )
            text = page.get_text("text", textpage=tp)
            return text.strip(), backend
        except Exception as exc:
            logger.warning("PyMuPDF Tesseract OCR failed on page %d: %s", page.number + 1, exc)
            return "", None

    if backend == "pytesseract":
        try:
            import io
            import pytesseract
            from PIL import Image

            pix = page.get_pixmap(dpi=dpi, alpha=False)
            image = Image.open(io.BytesIO(pix.tobytes("png")))
            text = pytesseract.image_to_string(image, lang=language)
            return text.strip(), backend
        except Exception as exc:
            logger.warning("pytesseract OCR failed on page %d: %s", page.number + 1, exc)
            return "", None

    if backend == "rapidocr":
        try:
            import numpy as np
            from rapidocr_onnxruntime import RapidOCR

            pix = page.get_pixmap(dpi=dpi, alpha=False)
            img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
            engine = RapidOCR()
            result, _ = engine(img)
            lines = [item[1] for item in (result or []) if len(item) >= 2 and item[1]]
            return "\n".join(lines).strip(), backend
        except Exception as exc:
            logger.warning("RapidOCR failed on page %d: %s", page.number + 1, exc)
            return "", None

    return "", None

