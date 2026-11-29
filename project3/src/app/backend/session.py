"""Motor de estado da consulta clínica simulada (visibilidade do grafo e exames)."""

from __future__ import annotations

import re
import unicodedata
import uuid
from dataclasses import dataclass, field
from typing import Any

from llm import LLMConfigurationError, chat_as_patient, evaluate_submission, match_exams_with_llm


EXAM_SYNONYMS_PT_EN: list[tuple[list[str], list[str]]] = [
    (
        ["hemograma", "exame de sangue", "exames de sangue", "exames laboratoriais", "laboratorio", "sangue", "bioquimica"],
        [
            "laboratory",
            "blood",
            "hemoglobin",
            "white blood cell",
            "leukocyte",
            "platelet",
            "thrombocyte",
            "reticulocyte",
            "mean corpuscular",
            "peripheral blood smear",
            "chemistry",
        ],
    ),
    (
        ["pcr", "proteina c reativa", "provas inflamatorias", "marcadores inflamatorios", "ferritina", "vhs"],
        ["crp", "c-reactive protein", "ferritin", "laboratory"],
    ),
    (
        ["tc", "tomografia", "tomografia computadorizada", "angiotomografia", "pet-ct", "pet ct"],
        ["computed tomography", "ct", "ct scan", "hrct", "pet"],
    ),
    (
        ["rm", "ressonancia", "ressonancia magnetica"],
        ["magnetic resonance", "mri"],
    ),
    (
        ["rx", "raio x", "raio-x", "radiografia", "radiografia de torax"],
        ["radiograph", "x-ray", "chest x-ray", "roentgenogram"],
    ),
    (
        ["usg", "ultrassom", "ultrassonografia", "ecografia", "doppler"],
        ["ultrasound", "ultrasonography", "sonography", "doppler"],
    ),
    (
        ["ecocardiograma", "ecocardiografia", "ecocardio", "eco transtoracico", "eco transesofagico", "fracao de ejecao"],
        ["echocardiogram", "echocardiography", "ejection fraction", "ventricular ejection"],
    ),
    (
        ["ecg", "ekg", "eletro", "eletrocardiograma"],
        ["ecg", "ekg", "electrocardiogram"],
    ),
    (
        ["endoscopia", "eda", "endoscopia digestiva", "ecoendoscopia", "capsula endoscopica"],
        ["endoscopy", "gastroduodenoscopy", "esophagogastroduodenoscopy", "capsule endoscopy", "eus", "endoscopic ultrasound"],
    ),
    (
        ["colonoscopia", "colono", "retossigmoidoscopia"],
        ["colonoscopy", "sigmoidoscopy"],
    ),
    (
        ["biopsia", "histopatologico", "anatomopatologico", "patologia", "puncao", "paaf", "fna", "citologia"],
        ["biopsy", "histopathology", "histopathological", "pathology", "fine-needle aspiration", "fna", "eus-fna", "cytology"],
    ),
    (
        ["exame fisico", "sinais vitais", "ausculta", "palpacao", "ectoscopia", "inspecao"],
        ["physical examination", "vital signs"],
    ),
    (
        ["funcao hepatica", "transaminases", "tgo", "tgp", "bilirrubina", "enzimas hepaticas", "ldh", "desidrogenase"],
        ["liver function", "function tests", "lactate dehydrogenase", "ldh", "haptoglobin"],
    ),
    (
        ["funcao renal", "creatinina", "ureia", "urina", "eas"],
        ["creatinine", "renal", "blood chemistry", "urinalysis"],
    ),
    (
        ["tireoide", "funcao tireoidiana", "tsh", "t4 livre", "anticorpos antitireoidianos"],
        ["thyroid function", "tsh", "serological"],
    ),
    (
        ["coagulograma", "coagulacao", "fibrinogenio", "tp", "ttpa"],
        ["coagulation", "fibrinogen"],
    ),
    (
        ["cultura", "hemocultura", "cultura viral", "sorologia", "autoanticorpos", "coombs", "sequenciamento"],
        ["culture", "viral cultures", "serological", "autoantibodies", "coombs", "adamts13", "gene sequencing"],
    ),
    (
        ["broncoscopia"],
        ["bronchoscopy"],
    ),
]

SYMPTOM_PT_EN_HINTS: list[tuple[list[str], list[str]]] = [
    (["febre", "temperatura", "calafrio", "calafrios"], ["fever", "chills", "pyrexia"]),
    (["falta de ar", "dispneia", "cansaco", "respirar", "respiracao"], ["dyspnea", "shortness of breath", "breath"]),
    (["dor", "abdominal", "barriga", "peito", "toracica", "cabeca", "cefaleia"], ["pain", "headache", "headaches", "chest tightness", "discomfort"]),
    (["nausea", "enjoo", "vomito", "vomitos", "emese"], ["nausea", "vomiting", "emesis"]),
    (["diarreia", "constipacao", "intestino", "distensao"], ["diarrhea", "constipation", "distention", "fullness"]),
    (["mancha", "pele", "rash", "petequias", "ulcera", "queda de cabelo", "alopecia"], ["rash", "petechia", "petechiae", "ulcer", "alopecia"]),
    (["peso", "emagrecimento", "fadiga", "fraqueza", "mal-estar"], ["weight loss", "fatigue", "malaise", "weakness"]),
    (["engolir", "disfagia"], ["dysphagia"]),
    (["inchaco", "edema"], ["edema", "swelling"]),
]

TERM_PT_GLOSS: dict[str, str] = {
    "abdominal pain": "Dor abdominal",
    "associated with nausea": "Náusea associada",
    "nausea": "Náusea",
    "constipation": "Constipação intestinal",
    "diarrhea": "Diarreia",
    "vomiting": "Vômitos (êmese)",
    "emesis": "Vômitos (êmese)",
    "fever": "Febre",
    "chills": "Calafrios",
    "dyspnea": "Dispneia (falta de ar)",
    "shortness of breath": "Falta de ar",
    "chest tightness": "Aperto no peito",
    "chest pain": "Dor torácica",
    "fatigue": "Fadiga intensa",
    "profound fatigue": "Fadiga acentuada",
    "malaise": "Mal-estar geral",
    "recurrent headaches": "Cefaleias recorrentes",
    "headaches": "Cefaleia",
    "rash": "Erupção cutânea (rash)",
    "petechial rash": "Rash petequial",
    "petechiae": "Petéquias",
    "weight loss": "Perda ponderal importante",
    "dysphagia": "Disfagia (dificuldade para engolir)",
    "edema": "Edema",
    "jaundice": "Icterícia",
    "physical examination": "Exame físico",
    "computed tomography": "Tomografia computadorizada (TC)",
    "ct": "Tomografia computadorizada (TC)",
    "ct scan": "Tomografia computadorizada (TC)",
    "magnetic resonance imaging": "Ressonância magnética (RM)",
    "transthoracic echocardiography": "Ecocardiograma transtorácico",
    "echocardiogram": "Ecocardiograma",
    "electrocardiogram": "Eletrocardiograma (ECG)",
    "ecg": "Eletrocardiograma (ECG)",
    "ultrasound": "Ultrassonografia",
    "ultrasonography": "Ultrassonografia",
    "endoscopy": "Endoscopia digestiva",
    "colonoscopy": "Colonoscopia",
    "bronchoscopy": "Broncoscopia",
    "biopsy": "Biópsia",
    "pathology examination": "Exame anatomopatológico",
    "histopathology": "Histopatologia",
    "histopathological examination": "Exame histopatológico",
    "laboratory findings": "Exames laboratoriais",
    "laboratory tests": "Exames laboratoriais",
    "blood chemistry": "Bioquímica sanguínea",
    "liver function tests": "Provas de função hepática",
    "thyroid function tests": "Provas de função tireoidiana",
}


def _norm(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text or "")
    ascii_str = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    ascii_str = re.sub(r"[^a-zA-Z0-9\s]", " ", ascii_str.lower())
    return re.sub(r"\s+", " ", ascii_str).strip()


def _translate_label_hint(label: str) -> str:
    low = (label or "").strip().lower()
    if low in TERM_PT_GLOSS:
        return f"{TERM_PT_GLOSS[low]} ({label})"
    return label


def _sanitize_evidence(evidence: str, secret_terms: list[str], own_terms: list[str]) -> str:
    """Oculta menções literais ao diagnóstico ou tratamento final em frases de exames/sintomas."""
    if not evidence:
        return ""
    own_norm = {_norm(t) for t in own_terms if t}
    sanitized = evidence
    for term in sorted(secret_terms, key=len, reverse=True):
        t_clean = (term or "").strip()
        if len(t_clean) < 3 or _norm(t_clean) in own_norm:
            continue
        pattern = re.compile(rf"(?<!\w){re.escape(t_clean)}(?!\w)", re.IGNORECASE)
        sanitized = pattern.sub("[achado reservado ao diagnóstico]", sanitized)
    return sanitized


@dataclass
class ConsultationSession:
    session_id: str
    case_id: str
    case_data: dict[str, Any]
    node_roles: dict[str, str] = field(default_factory=dict)
    revealed_node_ids: set[str] = field(default_factory=set)
    history: list[dict[str, str]] = field(default_factory=list)
    unlocked_exams: list[dict[str, Any]] = field(default_factory=list)
    submitted: bool = False
    secret_terms: list[str] = field(default_factory=list)

    @classmethod
    def create(cls, case_data: dict[str, Any]) -> "ConsultationSession":
        session_id = str(uuid.uuid4())
        cid = case_data["case_id"]
        nodes = case_data["nodes"]

        node_roles: dict[str, str] = {}
        revealed: set[str] = set()

        symptoms = [n for n in nodes if n["type"] == "Symptom"]
        initial_symptoms = [
            n for n in symptoms if n.get("phase") in ("APRESENTACAO", "ANTECEDENTE")
        ]
        if not initial_symptoms and symptoms:
            # Fallback caso nenhum sintoma tenha recebido fase APRESENTACAO/ANTECEDENTE
            min_sent = min(n["sentence_id"] for n in symptoms)
            initial_symptoms = [n for n in symptoms if n["sentence_id"] <= min_sent + 1] or symptoms[:2]

        initial_ids = {n["id"] for n in initial_symptoms}

        secret_terms: list[str] = []
        for n in nodes:
            nid = n["id"]
            ntype = n["type"]
            if ntype == "Condition":
                node_roles[nid] = "diagnosis"
                secret_terms.extend([n["label"], n.get("mention_text", "")])
            elif ntype == "Treatment":
                node_roles[nid] = "treatment"
                secret_terms.extend([n["label"], n.get("mention_text", "")])
            elif ntype == "Exam":
                node_roles[nid] = "exam"
            elif nid in initial_ids:
                node_roles[nid] = "initial"
                revealed.add(nid)
            else:
                node_roles[nid] = "other"

        return cls(
            session_id=session_id,
            case_id=cid,
            case_data=case_data,
            node_roles=node_roles,
            revealed_node_ids=revealed,
            secret_terms=[t for t in set(secret_terms) if t],
        )

    def _serialize_public_node(self, node: dict[str, Any]) -> dict[str, Any]:
        sanitized = _sanitize_evidence(
            node.get("evidence", ""),
            self.secret_terms,
            [node.get("label", ""), node.get("mention_text", "")],
        )
        return {
            "id": node["id"],
            "label": node["label"],
            "display_label": _translate_label_hint(node["label"]),
            "mention_text": node.get("mention_text", ""),
            "type": node["type"],
            "phase": node.get("phase", ""),
            "phase_source": node.get("phase_source", "lexicon"),
            "entity_source": node.get("entity_source", "lexicon"),
            "time": node.get("time", []),
            "evidence": sanitized,
            "sanitized_evidence": sanitized,
        }

    def get_initial_facts(self) -> list[dict[str, Any]]:
        return [
            self._serialize_public_node(n)
            for n in self.case_data["nodes"]
            if self.node_roles.get(n["id"]) == "initial"
        ]

    def get_visible_nodes_for_patient(self) -> list[dict[str, Any]]:
        """Retorna apenas nós visíveis permitidos no prompt do paciente (jamais diagnóstico/tratamento)."""
        visible: list[dict[str, Any]] = []
        for n in self.case_data["nodes"]:
            nid = n["id"]
            role = self.node_roles.get(nid, "other")
            if role in ("diagnosis", "treatment"):
                continue
            if nid in self.revealed_node_ids:
                visible.append(self._serialize_public_node(n))
        return visible

    def _maybe_reveal_queried_symptoms(self, student_message: str) -> None:
        """Se o estudante investigar ativamente no chat um sintoma adicional ('other'), libera-o."""
        q_norm = _norm(student_message)
        if not q_norm:
            return

        expanded_en: set[str] = set()
        for pt_terms, en_terms in SYMPTOM_PT_EN_HINTS:
            if any(_norm(pt) in q_norm for pt in pt_terms):
                expanded_en.update(_norm(en) for en in en_terms)

        # Perguntas amplas de revisão de sistemas / evolução também podem revelar sintomas do curso
        general_anamnesis = any(
            kw in q_norm
            for kw in ("outro sintoma", "mais algum sintoma", "sentiu mais alguma coisa", "o que mais")
        )

        for n in self.case_data["nodes"]:
            nid = n["id"]
            if self.node_roles.get(nid) != "other" or n["type"] != "Symptom" or nid in self.revealed_node_ids:
                continue
            lbl_norm = _norm(n["label"])
            mnt_norm = _norm(n.get("mention_text", ""))
            if (
                general_anamnesis
                or (lbl_norm and lbl_norm in q_norm)
                or (mnt_norm and mnt_norm in q_norm)
                or any(en in lbl_norm or en in mnt_norm for en in expanded_en)
            ):
                self.revealed_node_ids.add(nid)

    def chat(self, student_message: str) -> dict[str, Any]:
        self._maybe_reveal_queried_symptoms(student_message)
        visible_nodes = self.get_visible_nodes_for_patient()
        demographics = self.case_data["case_node"].get("demographics_pt", "")

        reply = chat_as_patient(
            visible_nodes=visible_nodes,
            history=self.history,
            student_message=student_message,
            demographics=demographics,
        )
        self.history.append({"role": "student", "content": student_message})
        self.history.append({"role": "patient", "content": reply})

        return {
            "reply": reply,
            "visible_count": len(visible_nodes),
        }

    def request_exam(self, exam_query: str) -> dict[str, Any]:
        q_norm = _norm(exam_query)
        if not q_norm:
            return {
                "found": False,
                "message": "Informe o nome do exame que deseja solicitar.",
                "results": [],
            }

        exam_nodes = [n for n in self.case_data["nodes"] if self.node_roles.get(n["id"]) == "exam"]
        if not exam_nodes:
            return {
                "found": False,
                "message": "Este caso clínico não possui exames complementares registrados no grafo.",
                "results": [],
            }

        # 1. Matching determinístico por substring normalizada + dicionário de sinônimos PT/EN
        target_keywords: set[str] = {q_norm}
        for pt_list, en_list in EXAM_SYNONYMS_PT_EN:
            pt_norms = [_norm(p) for p in pt_list]
            en_norms = [_norm(e) for e in en_list]
            if any(
                (len(p) <= 3 and p in q_norm.split()) or (len(p) > 3 and (p in q_norm or q_norm in p))
                for p in pt_norms + en_norms
            ):
                target_keywords.update(en_norms)

        matched_nodes: list[dict[str, Any]] = []
        for ex in exam_nodes:
            lbl = _norm(ex["label"])
            mnt = _norm(ex.get("mention_text", ""))
            haystack = f"{lbl} {mnt}".strip()
            hay_words = set(haystack.split())

            is_hit = False
            for kw in target_keywords:
                if not kw:
                    continue
                if len(kw) <= 3:
                    if kw in hay_words or kw == lbl or kw == mnt:
                        is_hit = True
                        break
                else:
                    if kw in haystack or (len(lbl) > 3 and lbl in kw):
                        is_hit = True
                        break
            if is_hit:
                matched_nodes.append(ex)

        # 2. Fallback via Gemini (gemini-3.5-flash-lite) quando não há match direto
        if not matched_nodes:
            unrevealed_exams = [ex for ex in exam_nodes if ex["id"] not in self.revealed_node_ids]
            candidates = unrevealed_exams or exam_nodes
            try:
                llm_ids = set(
                    match_exams_with_llm(
                        exam_query,
                        [self._serialize_public_node(ex) for ex in candidates],
                    )
                )
                matched_nodes = [ex for ex in candidates if ex["id"] in llm_ids]
            except LLMConfigurationError:
                # Se não houver chave configurada, mantém apenas o resultado determinístico
                matched_nodes = []

        if not matched_nodes:
            return {
                "found": False,
                "message": f"O exame \"{exam_query}\" não consta no prontuário deste caso clínico.",
                "results": [],
            }

        newly_unlocked: list[dict[str, Any]] = []
        all_matched_serialized: list[dict[str, Any]] = []
        existing_unlocked_ids = {u["id"] for u in self.unlocked_exams}

        for ex in matched_nodes:
            pub = self._serialize_public_node(ex)
            all_matched_serialized.append(pub)
            self.revealed_node_ids.add(ex["id"])
            if ex["id"] not in existing_unlocked_ids:
                self.unlocked_exams.append(pub)
                newly_unlocked.append(pub)

        if newly_unlocked:
            msg = f"{len(newly_unlocked)} registro(s) de exame liberado(s) no prontuário."
        else:
            msg = "Este exame já havia sido liberado anteriormente no prontuário."

        return {
            "found": True,
            "message": msg,
            "results": newly_unlocked or all_matched_serialized,
        }

    def submit(self, diagnosis_input: str, treatment_input: str) -> dict[str, Any]:
        self.submitted = True
        nodes = self.case_data["nodes"]
        edges = self.case_data["edges"]

        target_conditions = [n for n in nodes if self.node_roles.get(n["id"]) == "diagnosis"]
        target_treatments = [n for n in nodes if self.node_roles.get(n["id"]) == "treatment"]
        revealed_nodes = [n for n in nodes if n["id"] in self.revealed_node_ids]

        node_label_map = {n["id"]: n["label"] for n in nodes}
        node_label_map[self.case_data["case_node"]["id"]] = self.case_data["case_id"]

        enriched_edges_for_eval = [
            {
                **e,
                "source_label": node_label_map.get(e["source"], e["source"]),
                "target_label": node_label_map.get(e["target"], e["target"]),
            }
            for e in edges
        ]

        evaluation = evaluate_submission(
            diagnosis_input=diagnosis_input,
            treatment_input=treatment_input,
            target_conditions=target_conditions,
            target_treatments=target_treatments,
            edges=enriched_edges_for_eval,
            revealed_nodes=revealed_nodes,
        )

        # Monta subgrafo completo para o Debriefing
        graph_nodes: list[dict[str, Any]] = []
        cnode = self.case_data["case_node"]
        graph_nodes.append(
            {
                "id": cnode["id"],
                "label": f"Caso {self.case_id}",
                "mention_text": cnode.get("demographics_pt", ""),
                "type": "Case",
                "phase": "APRESENTACAO",
                "phase_source": "rules",
                "entity_source": "lexicon",
                "evidence": cnode.get("title", ""),
                "investigated": True,
                "role": "initial",
            }
        )

        valid_node_ids = {cnode["id"]}
        for n in nodes:
            nid = n["id"]
            valid_node_ids.add(nid)
            role = self.node_roles.get(nid, "other")
            graph_nodes.append(
                {
                    "id": nid,
                    "label": n["label"],
                    "display_label": _translate_label_hint(n["label"]),
                    "mention_text": n.get("mention_text", ""),
                    "type": n["type"],
                    "phase": n.get("phase", ""),
                    "phase_source": n.get("phase_source", "lexicon"),
                    "entity_source": n.get("entity_source", "lexicon"),
                    "evidence": n.get("evidence", ""),
                    "investigated": nid in self.revealed_node_ids,
                    "role": role,
                }
            )

        graph_links: list[dict[str, Any]] = []
        for e in edges:
            if e["source"] in valid_node_ids and e["target"] in valid_node_ids:
                graph_links.append(
                    {
                        "id": e["id"],
                        "source": e["source"],
                        "target": e["target"],
                        "relation": e["relation"],
                        "method": e.get("method", "rules"),
                        "evidence": e.get("evidence", ""),
                    }
                )

        return {
            "case_id": self.case_id,
            "case_title": cnode.get("title", ""),
            "demographics": cnode.get("demographics_pt", ""),
            "evaluation": evaluation,
            "graph": {
                "nodes": graph_nodes,
                "links": graph_links,
            },
        }


class SessionManager:
    """Gerencia sessões ativas em memória."""

    def __init__(self) -> None:
        self._sessions: dict[str, ConsultationSession] = {}

    def create_session(self, case_data: dict[str, Any]) -> ConsultationSession:
        session = ConsultationSession.create(case_data)
        self._sessions[session.session_id] = session
        return session

    def get_session(self, session_id: str) -> ConsultationSession | None:
        return self._sessions.get(session_id)
