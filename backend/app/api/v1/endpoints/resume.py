"""Resume analysis with the project's own NLP model (no LLM / external AI service).

PDF/DOCX -> text (pymupdf / python-docx) -> app.nlp.resume_model (Naive Bayes + TF-IDF, trained by app.nlp.train).
"""
import logging
from zipfile import BadZipFile

import pymupdf
from docx.opc.exceptions import PackageNotFoundError
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.api.services.resume_parser import extract_resume_text
from app.nlp.resume_model import ModelNotTrainedError, analyze_resume as analyze_with_nlp
from app.services.activity import log_event

router = APIRouter()
logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 5 * 1024 * 1024


@router.post("/analyze")
async def analyze_resume(
    target_role: str = Form(...),
    file: UploadFile = File(...),
):
    filename = file.filename or ""
    extension = filename.lower().rsplit(".", 1)[-1]

    if extension not in {"pdf", "docx"}:
        raise HTTPException(status_code=400, detail="Upload a PDF or DOCX resume.")

    if not target_role.strip():
        raise HTTPException(status_code=400, detail="Target job role is required.")

    content = await file.read(MAX_FILE_SIZE + 1)
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="Resume must be 5 MB or smaller.")

    try:
        resume_text = extract_resume_text(content, filename)
    except (ValueError, pymupdf.FileDataError, BadZipFile, PackageNotFoundError) as exc:
        raise HTTPException(status_code=422, detail="Could not read this resume.") from exc

    try:
        analysis = await run_in_threadpool(analyze_with_nlp, resume_text, target_role.strip())
    except ModelNotTrainedError as exc:
        logger.error("Resume NLP model file is missing.")
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not analysis["extracted_skills"]:
        raise HTTPException(
            status_code=422,
            detail="No skills were detected. Check that the resume contains readable text (not a scanned image).",
        )

    skills = [skill["name"] for skill in analysis["extracted_skills"]]
    await log_event("resume_analyzed", meta={
        "target_role": target_role.strip()[:120], "match_score": analysis["match_score"],
        "predicted_role": analysis["predicted_role"], "skills": len(skills)})
    return {
        "status": "role_match" if analysis["match_score"] >= 60 else "role_mismatch",
        "analysis_source": "nlp",
        "resume_skills": skills,
        "comparison": {
            "supported_role": True,
            "target_role": target_role.strip(),
            "match_score": analysis["match_score"],
            "matched_skills": analysis["matched_requirements"],
            "missing_skills": analysis["missing_requirements"],
            "extracted_skills": skills,
        },
        "suggested_roles": [
            {
                "role": s["role"],
                "match_score": s["match_score"],
                "matched_skills": s["matching_skills"],
                "rationale": s["rationale"],
            }
            for s in analysis["suggested_roles"]
        ],
        "nlp_analysis": analysis,
    }
