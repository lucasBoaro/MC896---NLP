"""API FastAPI do Paciente Virtual baseado em Grafo de Conhecimento Clínico (MC896)."""

from __future__ import annotations

import os
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from graph_loader import KnowledgeGraphStore
from llm import LLMConfigurationError, MODEL_NAME, TEMPERATURE, get_configured_api_key
from session import SessionManager

app = FastAPI(
    title="Paciente Virtual Clínico — MC896 Projeto 3",
    description="Treinamento diagnóstico guiado por Grafo de Conhecimento Clínico (MultiCaRe + Gemini)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Carregamento 100% em memória ao iniciar o servidor
graph_store = KnowledgeGraphStore()
session_manager = SessionManager()


class CreateSessionRequest(BaseModel):
    case_id: str = Field(..., min_length=1)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1)


class ExamRequest(BaseModel):
    exam_query: str = Field(..., min_length=1)


class SubmitRequest(BaseModel):
    diagnosis: str = Field(default="")
    treatment: str = Field(default="")


@app.get("/health")
def health_check() -> dict[str, Any]:
    api_key = get_configured_api_key()
    return {
        "status": "ok",
        "model": MODEL_NAME,
        "temperature": TEMPERATURE,
        "api_key_configured": bool(api_key and api_key != "sua_chave_aqui"),
        "total_cases_loaded": len(graph_store.cases),
        "playable_cases": len(graph_store.list_cases()),
    }


@app.get("/cases")
def list_cases() -> list[dict[str, Any]]:
    return graph_store.list_cases()


@app.post("/sessions")
def create_session(payload: CreateSessionRequest) -> dict[str, Any]:
    case_data = graph_store.get_case(payload.case_id)
    if not case_data:
        raise HTTPException(status_code=404, detail=f"Caso '{payload.case_id}' não encontrado.")

    session = session_manager.create_session(case_data)
    initial_facts = session.get_initial_facts()
    exam_total = sum(1 for n in case_data["nodes"] if n["type"] == "Exam")

    return {
        "session_id": session.session_id,
        "case_id": session.case_id,
        "demographics": case_data["case_node"].get("demographics_pt", ""),
        "initial_facts": initial_facts,
        "visible_count": len(session.get_visible_nodes_for_patient()),
        "exam_total_count": exam_total,
    }


@app.post("/sessions/{session_id}/chat")
def chat_with_patient(session_id: str, payload: ChatRequest) -> dict[str, Any]:
    session = session_manager.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Sessão de consulta não encontrada.")
    if session.submitted:
        raise HTTPException(status_code=400, detail="Esta consulta já foi encerrada.")

    try:
        return session.chat(payload.message)
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502,
            detail=f"Erro ao consultar o modelo {MODEL_NAME}: {exc}",
        ) from exc


@app.post("/sessions/{session_id}/exams")
def request_exam(session_id: str, payload: ExamRequest) -> dict[str, Any]:
    session = session_manager.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Sessão de consulta não encontrada.")
    if session.submitted:
        raise HTTPException(status_code=400, detail="Esta consulta já foi encerrada.")

    try:
        return session.request_exam(payload.exam_query)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502,
            detail=f"Erro ao processar solicitação de exame: {exc}",
        ) from exc


@app.post("/sessions/{session_id}/submit")
def submit_consultation(session_id: str, payload: SubmitRequest) -> dict[str, Any]:
    session = session_manager.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Sessão de consulta não encontrada.")

    if not payload.diagnosis.strip() and not payload.treatment.strip():
        raise HTTPException(
            status_code=400,
            detail="Preencha ao menos a hipótese diagnóstica ou a proposta de conduta.",
        )

    try:
        return session.submit(
            diagnosis_input=payload.diagnosis.strip(),
            treatment_input=payload.treatment.strip(),
        )
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502,
            detail=f"Erro ao avaliar submissão com {MODEL_NAME}: {exc}",
        ) from exc
