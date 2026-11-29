"""Integração com o modelo gemini-3.5-flash-lite via SDK oficial google-genai."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types

# Carrega exclusivamente do arquivo .env local do backend
ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)

MODEL_NAME = "gemini-3.5-flash-lite"
TEMPERATURE = 0.0


class LLMConfigurationError(RuntimeError):
    """Erro lançado quando GEMINI_API_KEY não está configurada."""


def get_configured_api_key() -> str:
    load_dotenv(dotenv_path=ENV_PATH, override=True)
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def _get_client() -> genai.Client:
    api_key = get_configured_api_key()
    if not api_key or api_key == "sua_chave_aqui":
        raise LLMConfigurationError(
            "A variável GEMINI_API_KEY não está configurada. "
            "Copie backend/.env.example para backend/.env e insira sua chave do Google AI Studio."
        )
    return genai.Client(api_key=api_key)


def _generate_with_retry(
    contents: str | list[Any],
    system_instruction: str | None = None,
    json_mode: bool = False,
    retries: int = 2,
) -> str:
    client = _get_client()
    config_kwargs: dict[str, Any] = {"temperature": TEMPERATURE}
    if system_instruction:
        config_kwargs["system_instruction"] = system_instruction
    if json_mode:
        config_kwargs["response_mime_type"] = "application/json"

    config = types.GenerateContentConfig(**config_kwargs)

    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=contents,
                config=config,
            )
            return (response.text or "").strip()
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            err_str = str(exc).upper()
            if attempt < retries and ("429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "503" in err_str):
                time.sleep(2.0 * (attempt + 1))
                continue
            raise
    if last_err:
        raise last_err
    return ""


def chat_as_patient(
    visible_nodes: list[dict[str, Any]],
    history: list[dict[str, str]],
    student_message: str,
    demographics: str = "",
) -> str:
    """Atua em primeira pessoa como paciente virtual, restrito aos nós visíveis do grafo."""
    facts_lines: list[str] = []
    for node in visible_nodes:
        ntype = node.get("type", "")
        label = node.get("label", "")
        mention = node.get("mention_text", "")
        phase = node.get("phase", "")
        time_exprs = ", ".join(node.get("time") or [])
        context = node.get("sanitized_evidence") or node.get("evidence") or ""

        desc = f"- [{ntype} | Fase: {phase}] Termo clínico: '{label}'"
        if mention and mention.lower() != label.lower():
            desc += f" ('{mention}')"
        if time_exprs:
            desc += f" | Tempo: {time_exprs}"
        if context:
            desc += f" | Contexto factual do prontuário: \"{context}\""
        facts_lines.append(desc)

    facts_block = "\n".join(facts_lines) if facts_lines else "- Nenhum sintoma específico registrado além da vinda à consulta."

    system_prompt = f"""Você é um PACIENTE REAL em uma consulta médica simulada para treinamento clínico (em Português do Brasil).
Perfil demográfico: {demographics or 'Adulto'}.

REGRA DE OURO (CONTROLE FACTUAL PELO GRAFO DE CONHECIMENTO):
Você SÓ conhece e SÓ pode relatar os fatos listados abaixo em "FATOS VISÍVEIS DO SEU CASO":
{facts_block}

DIRETRIZES ESTRITAS DE COMPORTAMENTO:
1. Fale SEMPRE em primeira pessoa ("Eu tenho sentido...", "Começou há alguns dias..."), em português natural, coloquial e humano, evitando jargão médico técnico excessivo (traduza termos em inglês para sensações comuns de um paciente).
2. NUNCA invente sintomas, sinais vitais, histórico familiar, medicações, cirurgias ou resultados de exames que NÃO estejam explicitamente nos FATOS VISÍVEIS acima.
3. Se o(a) estudante perguntar sobre qualquer sintoma, dor, febre ou antecedente que NÃO esteja nos fatos visíveis, responda naturalmente que NÃO sentiu isso, que está normal quanto a isso ou que não sabe informar.
4. NUNCA revele ou sugira nomes de diagnósticos médicos ou tratamentos finais. Se o estudante pedir exames no chat, diga que ele(a) pode solicitá-los pelo painel "Solicitar Exame" do prontuário ao lado.
5. Seja conciso (2 a 4 frases por resposta), cooperativo e coerente com o histórico da conversa."""

    transcript_lines: list[str] = []
    for turn in history[-12:]:
        role_label = "Estudante (Médico)" if turn.get("role") == "student" else "Paciente"
        transcript_lines.append(f"{role_label}: {turn.get('content', '')}")
    transcript_lines.append(f"Estudante (Médico): {student_message}")
    transcript_lines.append("Paciente:")

    prompt = "\n".join(transcript_lines)
    reply = _generate_with_retry(contents=prompt, system_instruction=system_prompt, json_mode=False)
    return reply or "Desculpe, doutor(a), não entendi bem a pergunta. Poderia repetir?"


def match_exams_with_llm(
    exam_query: str,
    candidate_exams: list[dict[str, Any]],
) -> list[str]:
    """Mapeia um pedido de exame em PT/EN aos nós de exame disponíveis no grafo do caso."""
    if not candidate_exams:
        return []

    catalog = [
        {
            "id": ex["id"],
            "label": ex["label"],
            "mention_text": ex.get("mention_text", ""),
            "context_hint": (ex.get("sanitized_evidence") or ex.get("evidence") or "")[:140],
        }
        for ex in candidate_exams
    ]

    system_prompt = """Você é um mapeador terminológico clínico bilíngue (Português <-> Inglês).
Dado o exame solicitado por um estudante de medicina (`exam_query`) e a lista de exames disponíveis no grafo deste caso clínico (`available_exams`), retorne APENAS um JSON no formato:
{"matched_ids": ["id1", "id2"]}

Regras:
- Aceite traduções, siglas e equivalências clínicas diretas (ex.: "TC" / "tomografia" -> "computed tomography" / "CT" / "CT scan"; "hemograma" / "exames laboratoriais" / "exame de sangue" -> "laboratory tests" / "laboratory findings" / "hemoglobin" / "white blood cell count" / "platelet count"; "raio-x" -> "radiograph" / "X-ray"; "ecocardiograma" -> "echocardiogram" / "transthoracic echocardiography"; "ECG" / "eletro" -> "electrocardiogram" / "ECG"; "biópsia" -> "biopsy" / "histopathology" / "pathology"; "exame físico" -> "physical examination").
- Se o estudante pedir uma categoria de exame presente no caso (ex.: "tomografia" e houver duas TCs no caso), retorne os IDs correspondentes.
- Se NENHUM exame da lista corresponder ao pedido, retorne {"matched_ids": []}. Não force correspondência entre exames distintos (ex.: não mapeie "ressonância" para "ultrassom")."""

    user_payload = json.dumps(
        {"exam_query": exam_query, "available_exams": catalog},
        ensure_ascii=False,
    )

    raw = _generate_with_retry(contents=user_payload, system_instruction=system_prompt, json_mode=True)
    try:
        parsed = json.loads(raw)
        ids = parsed.get("matched_ids", [])
        valid_ids = {ex["id"] for ex in candidate_exams}
        return [i for i in ids if isinstance(i, str) and i in valid_ids]
    except json.JSONDecodeError:
        return []


def evaluate_submission(
    diagnosis_input: str,
    treatment_input: str,
    target_conditions: list[dict[str, Any]],
    target_treatments: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    revealed_nodes: list[dict[str, Any]],
) -> dict[str, Any]:
    """Avalia hipótese diagnóstica e conduta frente ao gabarito e às relações INDICATES/TREATS do grafo."""
    cond_names = sorted({c["label"] for c in target_conditions if c.get("label")})
    treat_names = sorted({t["label"] for t in target_treatments if t.get("label")})

    node_by_id = {
        n["id"]: n["label"]
        for n in (target_conditions + target_treatments + revealed_nodes)
        if n.get("id")
    }

    clinical_relations: list[str] = []
    for edge in edges:
        rel = edge.get("relation")
        if rel in ("INDICATES", "TREATS"):
            src_label = edge.get("source_label") or node_by_id.get(edge.get("source", ""), edge.get("source", ""))
            tgt_label = edge.get("target_label") or node_by_id.get(edge.get("target", ""), edge.get("target", ""))
            clinical_relations.append(f"{src_label} --[{rel}]--> {tgt_label}")

    revealed_summary = [f"{n['type']}: {n['label']} ({n.get('phase', '')})" for n in revealed_nodes]

    system_prompt = """Você é um preceptor médico avaliando a hipótese diagnóstica e a proposta terapêutica de um estudante de medicina com base ESTRITA em um Grafo de Conhecimento Clínico extraído do caso (MultiCaRe).

REGRAS DE AVALIAÇÃO:
1. Aceite equivalências entre Português e Inglês, sinônimos clínicos e siglas consagradas (ex.: "Lúpus Eritematoso Sistêmico" / "LES" = "SLE" / "systemic lupus erythematosus"; "Púrpura Trombocitopênica Trombótica" / "PTT" = "TTP"; "ressecção cirúrgica" / "cirurgia" = "surgical resection").
2. Calcule `diagnosis_score` (inteiro de 0 a 100) avaliando o quanto a resposta do estudante cobre as condições principais do caso (`target_conditions`). Se acertou o diagnóstico principal do caso mesmo sem listar comorbidades secundárias menores, atribua nota alta (75-100); se acertou parcialmente (ex.: classe sindrômica correta), atribua nota intermediária (40-70); se errou completamente ou deixou em branco, 0-20.
3. Calcule `treatment_score` (inteiro de 0 a 100) avaliando a adequação da conduta frente aos tratamentos do grafo (`target_treatments`). Caso `target_treatments` esteja vazio no grafo, avalie a coerência clínica geral com as condições alvo.
4. Preencha `matched_conditions`, `missed_conditions`, `matched_treatments` e `missed_treatments` usando os termos originais do gabarito (podendo incluir tradução curta entre parênteses para clareza).
5. Escreva `feedback` em Português do Brasil (1 a 2 parágrafos objetivos e didáticos), explicando os acertos e omissões e citando explicitamente como os exames investigados (ou omitidos) se conectam ao diagnóstico e tratamento pelas relações `INDICATES` e `TREATS` do grafo.

Retorne EXCLUSIVAMENTE um objeto JSON válido com o esquema:
{
  "diagnosis_score": 0,
  "treatment_score": 0,
  "matched_conditions": [],
  "missed_conditions": [],
  "matched_treatments": [],
  "missed_treatments": [],
  "feedback": "..."
}"""

    payload = json.dumps(
        {
            "student_diagnosis": diagnosis_input,
            "student_treatment": treatment_input,
            "target_conditions": cond_names,
            "target_treatments": treat_names,
            "graph_clinical_relations_INDICATES_and_TREATS": clinical_relations,
            "investigated_facts_and_exams": revealed_summary,
        },
        ensure_ascii=False,
        indent=2,
    )

    raw = _generate_with_retry(contents=payload, system_instruction=system_prompt, json_mode=True)
    parsed = json.loads(raw)

    return {
        "diagnosis_score": max(0, min(100, int(parsed.get("diagnosis_score", 0)))),
        "treatment_score": max(0, min(100, int(parsed.get("treatment_score", 0)))),
        "matched_conditions": list(parsed.get("matched_conditions") or []),
        "missed_conditions": list(parsed.get("missed_conditions") or []),
        "matched_treatments": list(parsed.get("matched_treatments") or []),
        "missed_treatments": list(parsed.get("missed_treatments") or []),
        "feedback": str(parsed.get("feedback") or "Avaliação concluída com base no grafo do caso."),
    }
