"""Carregador e unificador em memória do Grafo de Conhecimento Clínico (Etapas 2 e 3)."""

from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[4]

BASE_NODES_CSV = REPO_ROOT / "project2" / "outputs" / "full" / "v3" / "nodes.csv"
BASE_EDGES_CSV = REPO_ROOT / "project2" / "outputs" / "full" / "v3" / "edges.csv"
ALL_CASES_CSV = REPO_ROOT / "project2" / "data" / "processed" / "all_cases.csv"

FASES_LLM_CSV = REPO_ROOT / "project3" / "data" / "interim" / "fases" / "fases_com_llm.csv"
RELACOES_LLM_CSV = REPO_ROOT / "project3" / "data" / "interim" / "relations" / "relacoes_com_llm.csv"
ENTIDADES_BERT_CSV = (
    REPO_ROOT / "project3" / "outputs" / "evaluation" / "entities" / "entidades_bert_maccrobat_fraco.csv"
)
ENTIDADES_LLM_CSV = (
    REPO_ROOT / "project3" / "outputs" / "evaluation" / "entities" / "entidades_llm.csv"
)

CASE_RELATIONS = {
    "Symptom": "HAS_SYMPTOM",
    "Exam": "UNDERWENT_EXAM",
    "Condition": "DIAGNOSED_WITH",
    "Treatment": "RECEIVED_TREATMENT",
}

SENTENCE_SEPARATOR = re.compile(r"(?<=[.!?])\s+(?=[A-Z])|\n+")
NEGATION_PREFIX_RE = re.compile(
    r"\b(?:no|not|without|denies|denied|negative\s+for|free\s+of|absence\s+of|"
    r"ruled\s+out|to\s+rule\s+out|to\s+exclude|exclude|unlikely|never|"
    r"neither|nor|family\s+history|advised\s+to\s+start|refused)\b",
    re.IGNORECASE,
)
MARKED_ENTITY_RE = re.compile(r"\[(?:EXAME|CONDIÇÃO|CONDICAO|TRATAMENTO):\s*([^\]]+)\]")


def _read_csv(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _split_sentences(text: str) -> list[dict[str, Any]]:
    sentences: list[dict[str, Any]] = []
    start = 0
    for sep in SENTENCE_SEPARATOR.finditer(text):
        seg = text[start : sep.start()]
        clean = seg.strip()
        if clean:
            clean_start = start + len(seg) - len(seg.lstrip())
            sentences.append(
                {
                    "sentence_id": len(sentences),
                    "text": clean,
                    "start": clean_start,
                    "end": clean_start + len(clean),
                }
            )
        start = sep.end()
    seg = text[start:]
    clean = seg.strip()
    if clean:
        clean_start = start + len(seg) - len(seg.lstrip())
        sentences.append(
            {
                "sentence_id": len(sentences),
                "text": clean,
                "start": clean_start,
                "end": clean_start + len(clean),
            }
        )
    return sentences


def _find_sentence(sentences: list[dict[str, Any]], start: int, end: int) -> dict[str, Any]:
    for s in sentences:
        if s["start"] <= start < s["end"] or (start < s["end"] and s["start"] < end):
            return s
    return {"sentence_id": 0, "text": "", "start": 0, "end": 0}


def _is_negated_in_sentence(sentence_text: str, local_start: int, entity_type: str) -> bool:
    if not sentence_text or local_start <= 0:
        return False
    # For Exam, "CT was negative for..." still means the CT was performed; only block if refused/not performed
    if entity_type == "Exam":
        window = sentence_text[max(0, local_start - 40) : local_start]
        return bool(re.search(r"\b(?:no|not|without|refused|never)\s+$", window, re.IGNORECASE))
    window = sentence_text[max(0, local_start - 65) : local_start]
    # Clause boundary resets negation scope
    for sep in (".", ";", ":"):
        if sep in window:
            window = window.rsplit(sep, 1)[-1]
    contrast = re.split(r"\b(?:but|however|although|except)\b", window, flags=re.IGNORECASE)
    window = contrast[-1]
    return bool(NEGATION_PREFIX_RE.search(window))


def _normalize_phase_source(raw_source: str) -> str:
    if raw_source == "llm":
        return "llm"
    if raw_source in ("regra", "modelo", "rules"):
        return "rules"
    return "lexicon"


def _format_demographics_pt(age_raw: str, gender_raw: str) -> str:
    gender_map = {
        "female": "Paciente do sexo feminino",
        "male": "Paciente do sexo masculino",
    }
    g = gender_map.get((gender_raw or "").strip().lower(), "Paciente")
    if age_raw:
        try:
            age_val = float(age_raw)
            if age_val >= 1:
                return f"{g}, {int(round(age_val))} anos"
            months = max(1, int(round(age_val * 12)))
            return f"{g}, {months} meses"
        except ValueError:
            pass
    return g


def _merge_key(node: dict[str, Any]) -> tuple[str, str]:
    """Chave para fundir menções repetidas: tipo + nome normalizado (minúsculas, sem pontuação, sem plural simples)."""
    text = re.sub(r"[^a-z0-9]+", " ", (node.get("label") or node.get("mention_text") or "").lower()).strip()
    tokens = text.split()
    if tokens:
        last = tokens[-1]
        if len(last) > 4 and last.endswith("s") and not last.endswith(("ss", "us", "is")):
            tokens[-1] = last[:-1]
    return node["type"], " ".join(tokens)


def _merge_duplicate_mentions(
    nodes: list[dict[str, Any]], edges: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Funde, dentro de um caso, os nós do mesmo tipo com o mesmo nome normalizado.

    Cada menção vira um nó no extrator, então "electrocardiogram" citado cinco vezes gera
    cinco nós. Aqui fica um nó por conceito (a primeira menção, que define fase e evidência),
    com ``mention_count``; as arestas são redirecionadas e as repetidas, removidas.
    """
    representative: dict[tuple[str, str], dict[str, Any]] = {}
    id_map: dict[str, str] = {}
    merged: list[dict[str, Any]] = []
    for n in nodes:  # já ordenados por posição no relato
        key = _merge_key(n)
        if not key[1]:
            key = (n["type"], n["id"])
        rep = representative.get(key)
        if rep is None:
            rep = {**n, "mention_count": 1, "merged_ids": [n["id"]]}
            representative[key] = rep
            merged.append(rep)
        else:
            rep["mention_count"] += 1
            rep["merged_ids"].append(n["id"])
            if n.get("entity_source") == "lexicon":
                rep["entity_source"] = "lexicon"
            for t in n.get("time") or []:
                if t not in rep["time"]:
                    rep["time"] = [*rep["time"], t]
        id_map[n["id"]] = rep["id"]

    seen: set[tuple[str, str, str]] = set()
    merged_edges: list[dict[str, Any]] = []
    for e in edges:
        src = id_map.get(e["source"], e["source"])
        tgt = id_map.get(e["target"], e["target"])
        if src == tgt:
            continue
        key = (src, tgt, e["relation"])
        if key in seen:
            continue
        seen.add(key)
        merged_edges.append({**e, "source": src, "target": tgt})
    return merged, merged_edges


class KnowledgeGraphStore:
    """Mantém todos os casos clínicos e seus subgrafos enriquecidos em memória."""

    def __init__(self) -> None:
        self.cases: dict[str, dict[str, Any]] = {}
        self._load_all()

    def _load_all(self) -> None:
        # 1. Textos completos dos casos (normalizando \r\n -> \n para alinhar offsets)
        raw_cases = _read_csv(ALL_CASES_CSV)
        case_sentences: dict[str, list[dict[str, Any]]] = {}
        case_meta_raw: dict[str, dict[str, str]] = {}
        for row in raw_cases:
            cid = row["case_id"]
            norm_text = (row.get("case_text") or "").replace("\r\n", "\n")
            case_sentences[cid] = _split_sentences(norm_text)
            case_meta_raw[cid] = {
                "article_id": row.get("article_id", ""),
                "age": row.get("age", ""),
                "gender": row.get("gender", ""),
                "title": row.get("title", ""),
                "split": row.get("split", ""),
                "case_text": norm_text,
            }

        # 2. Mapa de fases classificadas pelo Gemini (Etapa 3)
        llm_phases_by_key: dict[str, str] = {}
        for row in _read_csv(FASES_LLM_CSV):
            key = (row.get("chave") or "").strip()
            llm_phase = (row.get("llm") or "").strip()
            if key and llm_phase:
                llm_phases_by_key[key] = llm_phase

        # 3. Nós base da Etapa 2 (full/v3/nodes.csv)
        nodes_by_case: dict[str, list[dict[str, Any]]] = defaultdict(list)
        case_nodes: dict[str, dict[str, Any]] = {}

        for row in _read_csv(BASE_NODES_CSV):
            cid = row["case_id"]
            ntype = row["type"]
            attrs = json.loads(row["attributes"]) if row.get("attributes") else {}

            if ntype == "Case":
                meta = case_meta_raw.get(cid, {})
                age = attrs.get("age") or meta.get("age", "")
                gender = attrs.get("gender") or meta.get("gender", "")
                title = attrs.get("title") or meta.get("title", "")
                case_nodes[cid] = {
                    "id": row["node_id"],
                    "case_id": cid,
                    "type": "Case",
                    "label": cid,
                    "age": age,
                    "gender": gender,
                    "demographics_pt": _format_demographics_pt(age, gender),
                    "title": title,
                    "split": meta.get("split", ""),
                }
                continue

            start = int(row["start"]) if row.get("start", "") != "" else -1
            end = int(row["end"]) if row.get("end", "") != "" else -1
            sentence_id = int(row["sentence_id"]) if row.get("sentence_id", "") != "" else 0

            phase = attrs.get("phase", "")
            phase_source = _normalize_phase_source(attrs.get("phase_source", ""))

            key = f"{cid}|{start}|{end}"
            if key in llm_phases_by_key:
                phase = llm_phases_by_key[key]
                phase_source = "llm"

            nodes_by_case[cid].append(
                {
                    "id": row["node_id"],
                    "case_id": cid,
                    "type": ntype,
                    "label": (row.get("label") or row.get("mention_text") or "").strip(),
                    "mention_text": (row.get("mention_text") or row.get("label") or "").strip(),
                    "sentence_id": sentence_id,
                    "start": start,
                    "end": end,
                    "phase": phase or "CURSO",
                    "phase_raw": phase,
                    "phase_source": phase_source,
                    "entity_source": "lexicon",
                    "assertion": attrs.get("assertion", "affirmed"),
                    "time": attrs.get("time", []),
                    "dose": attrs.get("dose", ""),
                    "evidence": (row.get("evidence") or "").strip(),
                }
            )

        # Garante metadados de todos os casos em all_cases.csv mesmo se faltarem em nodes.csv
        for cid, meta in case_meta_raw.items():
            if cid not in case_nodes:
                case_nodes[cid] = {
                    "id": f"case:{cid}",
                    "case_id": cid,
                    "type": "Case",
                    "label": cid,
                    "age": meta["age"],
                    "gender": meta["gender"],
                    "demographics_pt": _format_demographics_pt(meta["age"], meta["gender"]),
                    "title": meta["title"],
                    "split": meta["split"],
                }

        # 4. Arestas base da Etapa 2 (full/v3/edges.csv)
        edges_by_case: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in _read_csv(BASE_EDGES_CSV):
            cid = row["case_id"]
            attrs = json.loads(row["attributes"]) if row.get("attributes") else {}
            edges_by_case[cid].append(
                {
                    "id": row["edge_id"],
                    "case_id": cid,
                    "source": row["source_id"],
                    "target": row["target_id"],
                    "relation": row["relation"],
                    "method": attrs.get("method", "rules"),
                    "evidence": (row.get("evidence") or "").strip(),
                }
            )

        # 5. Enriquecimento de entidades da Etapa 3 (BiomedBERT + LLM sem sobreposição e sem negação)
        next_synthetic_idx = 1

        def add_enriched_entities(rows: list[dict[str, str]], entity_source: str) -> None:
            nonlocal next_synthetic_idx
            for row in rows:
                cid = (row.get("case_id") or "").strip()
                ntype = (row.get("type") or "").strip()
                mention = (row.get("mention_text") or "").strip()
                if not cid or ntype not in CASE_RELATIONS or not mention:
                    continue
                try:
                    start = int(row["start"])
                    end = int(row["end"])
                except (KeyError, ValueError):
                    continue

                existing = nodes_by_case[cid]
                if any(
                    n["start"] >= 0 and start < n["end"] and n["start"] < end
                    for n in existing
                ):
                    continue

                sents = case_sentences.get(cid, [])
                sent = _find_sentence(sents, start, end)
                local_start = start - sent["start"] if sent["text"] else 0
                if _is_negated_in_sentence(sent["text"], local_start, ntype):
                    continue

                # Infere fase: primeiro checa mapa LLM, depois vizinhos na mesma frase, depois posição
                key = f"{cid}|{start}|{end}"
                if key in llm_phases_by_key:
                    phase = llm_phases_by_key[key]
                    phase_source = "llm"
                else:
                    same_sent_nodes = [
                        n for n in existing if n["sentence_id"] == sent["sentence_id"] and n.get("phase_raw")
                    ]
                    if same_sent_nodes:
                        phase = same_sent_nodes[0]["phase"]
                        phase_source = same_sent_nodes[0]["phase_source"]
                    else:
                        phase = "APRESENTACAO" if (sent["sentence_id"] <= 1 and ntype == "Symptom") else "CURSO"
                        phase_source = "lexicon"

                node_id = f"event:{cid}:s3_{entity_source}_{next_synthetic_idx:05d}"
                next_synthetic_idx += 1

                new_node = {
                    "id": node_id,
                    "case_id": cid,
                    "type": ntype,
                    "label": mention,
                    "mention_text": mention,
                    "sentence_id": sent["sentence_id"],
                    "start": start,
                    "end": end,
                    "phase": phase,
                    "phase_raw": phase if phase_source != "lexicon" else "",
                    "phase_source": phase_source,
                    "entity_source": entity_source,
                    "assertion": "affirmed",
                    "time": [],
                    "dose": "",
                    "evidence": sent["text"],
                }
                existing.append(new_node)

                case_node_id = case_nodes[cid]["id"]
                edges_by_case[cid].append(
                    {
                        "id": f"edge_s3_{next_synthetic_idx:05d}",
                        "case_id": cid,
                        "source": case_node_id,
                        "target": node_id,
                        "relation": CASE_RELATIONS[ntype],
                        "method": entity_source,
                        "evidence": sent["text"],
                    }
                )

        add_enriched_entities(_read_csv(ENTIDADES_BERT_CSV), "bert")
        add_enriched_entities(_read_csv(ENTIDADES_LLM_CSV), "llm")

        # 6. Enriquecimento de relações clínicas da Etapa 3 (relacoes_com_llm.csv)
        # Melhor método da Etapa 3: LLM para INDICATES; Regras OU LLM para TREATS
        for row in _read_csv(RELACOES_LLM_CSV):
            cid = (row.get("case_id") or "").strip()
            relation = (row.get("relation") or "").strip()
            pair_id = (row.get("pair_id") or "").strip()
            if not cid or relation not in ("INDICATES", "TREATS") or not pair_id:
                continue

            llm_pos = str(row.get("llm") or row.get("LLM") or "0").strip() == "1"
            rules_pos = False
            try:
                rules_pos = float(row.get("regras") or 0.0) >= 0.5
            except ValueError:
                rules_pos = False

            is_positive = llm_pos if relation == "INDICATES" else (llm_pos or rules_pos)
            if not is_positive:
                continue

            parts = pair_id.split("|")
            if len(parts) != 4:
                continue
            _, sent_id_str, s_start_str, t_start_str = parts
            try:
                sent_id = int(sent_id_str)
                s_start = int(s_start_str)
                t_start = int(t_start_str)
            except ValueError:
                continue

            src_text = (row.get("source") or "").strip()
            tgt_text = (row.get("target") or "").strip()
            s_end = s_start + len(src_text)
            t_end = t_start + len(tgt_text)
            clean_sentence = MARKED_ENTITY_RE.sub(r"\1", row.get("frase") or "").strip()

            src_expected_type = "Exam" if relation == "INDICATES" else "Treatment"
            tgt_expected_type = "Condition"

            src_node = self._find_or_create_endpoint(
                nodes_by_case[cid],
                edges_by_case[cid],
                case_nodes[cid]["id"],
                cid,
                src_expected_type,
                src_text,
                sent_id,
                s_start,
                s_end,
                clean_sentence,
                next_synthetic_idx,
            )
            next_synthetic_idx += 1

            tgt_node = self._find_or_create_endpoint(
                nodes_by_case[cid],
                edges_by_case[cid],
                case_nodes[cid]["id"],
                cid,
                tgt_expected_type,
                tgt_text,
                sent_id,
                t_start,
                t_end,
                clean_sentence,
                next_synthetic_idx,
            )
            next_synthetic_idx += 1

            # Evita duplicar a mesma aresta source -> target com mesma relação
            existing_edge = next(
                (
                    e
                    for e in edges_by_case[cid]
                    if e["source"] == src_node["id"]
                    and e["target"] == tgt_node["id"]
                    and e["relation"] == relation
                ),
                None,
            )
            method_tag = "llm" if llm_pos else "rules"
            if existing_edge:
                if llm_pos:
                    existing_edge["method"] = "llm"
            else:
                edges_by_case[cid].append(
                    {
                        "id": f"edge_rel_llm_{next_synthetic_idx:05d}",
                        "case_id": cid,
                        "source": src_node["id"],
                        "target": tgt_node["id"],
                        "relation": relation,
                        "method": method_tag,
                        "evidence": clean_sentence,
                    }
                )
                next_synthetic_idx += 1

        # 7. Monta estrutura consolidada por caso e estatísticas
        cases_With_llm_phases = {r["case_id"] for r in _read_csv(FASES_LLM_CSV) if r.get("case_id")}
        cases_with_llm_rels = {
            r["case_id"]
            for r in _read_csv(RELACOES_LLM_CSV)
            if r.get("case_id") and str(r.get("llm") or "0").strip() == "1"
        }
        cases_with_llm_ents = {r["case_id"] for r in _read_csv(ENTIDADES_LLM_CSV) if r.get("case_id")}

        for cid, cnode in case_nodes.items():
            cnodes = sorted(
                nodes_by_case.get(cid, []),
                key=lambda n: (n["sentence_id"], n["start"] if n["start"] >= 0 else 999999),
            )
            cedges = edges_by_case.get(cid, [])
            mentions_before = len(cnodes)
            cnodes, cedges = _merge_duplicate_mentions(cnodes, cedges)

            type_counts = defaultdict(int)
            for n in cnodes:
                type_counts[n["type"]] += 1

            llm_phase_nodes = sum(1 for n in cnodes if n["phase_source"] == "llm")
            llm_entity_nodes = sum(1 for n in cnodes if n["entity_source"] == "llm")
            bert_entity_nodes = sum(1 for n in cnodes if n["entity_source"] == "bert")
            indicates_count = sum(1 for e in cedges if e["relation"] == "INDICATES")
            treats_count = sum(1 for e in cedges if e["relation"] == "TREATS")

            has_llm_phases = cid in cases_With_llm_phases or llm_phase_nodes > 0
            has_llm_relations = cid in cases_with_llm_rels
            has_llm_entities = cid in cases_with_llm_ents or llm_entity_nodes > 0
            has_stage3 = has_llm_phases or has_llm_relations or has_llm_entities or bert_entity_nodes > 0

            is_playable = (
                type_counts["Condition"] >= 1
                and (type_counts["Exam"] >= 1 or type_counts["Treatment"] >= 1)
                and len(cnodes) >= 4
            )
            is_complete = (
                type_counts["Symptom"] >= 1
                and type_counts["Exam"] >= 1
                and type_counts["Condition"] >= 1
                and type_counts["Treatment"] >= 1
            )

            self.cases[cid] = {
                "case_id": cid,
                "case_node": cnode,
                "nodes": cnodes,
                "edges": cedges,
                "summary": {
                    "case_id": cid,
                    "demographics": cnode["demographics_pt"],
                    "age": cnode["age"],
                    "gender": cnode["gender"],
                    "split": cnode["split"],
                    "node_count": len(cnodes),
                    "mention_count": mentions_before,
                    "edge_count": len(cedges),
                    "symptom_count": type_counts["Symptom"],
                    "exam_count": type_counts["Exam"],
                    "condition_count": type_counts["Condition"],
                    "treatment_count": type_counts["Treatment"],
                    "indicates_count": indicates_count,
                    "treats_count": treats_count,
                    "has_llm_phases": has_llm_phases,
                    "has_llm_relations": has_llm_relations,
                    "has_llm_entities": has_llm_entities,
                    "has_stage3_enrichment": has_stage3,
                    "llm_phase_count": llm_phase_nodes,
                    "llm_entity_count": llm_entity_nodes,
                    "bert_entity_count": bert_entity_nodes,
                    "is_complete": is_complete,
                    "is_playable": is_playable,
                },
            }

    @staticmethod
    def _find_or_create_endpoint(
        case_nodes_list: list[dict[str, Any]],
        case_edges_list: list[dict[str, Any]],
        case_root_id: str,
        case_id: str,
        expected_type: str,
        mention_text: str,
        sentence_id: int,
        start: int,
        end: int,
        clean_sentence: str,
        synthetic_idx: int,
    ) -> dict[str, Any]:
        # 1. Busca sobreposição de offsets
        for n in case_nodes_list:
            if n["start"] >= 0 and start < n["end"] and n["start"] < end:
                return n
        # 2. Busca mesmo texto na mesma sentença ou no caso
        mention_low = mention_text.lower()
        for n in case_nodes_list:
            if n["sentence_id"] == sentence_id and (
                n["mention_text"].lower() == mention_low or n["label"].lower() == mention_low
            ):
                return n
        for n in case_nodes_list:
            if n["type"] == expected_type and (
                n["mention_text"].lower() == mention_low or n["label"].lower() == mention_low
            ):
                return n

        # 3. Materializa nó vindo da anotação/classificação de relações da Etapa 3
        node_id = f"event:{case_id}:s3_rel_{synthetic_idx:05d}"
        new_node = {
            "id": node_id,
            "case_id": case_id,
            "type": expected_type,
            "label": mention_text,
            "mention_text": mention_text,
            "sentence_id": sentence_id,
            "start": start,
            "end": end,
            "phase": "CURSO",
            "phase_raw": "",
            "phase_source": "lexicon",
            "entity_source": "llm",
            "assertion": "affirmed",
            "time": [],
            "dose": "",
            "evidence": clean_sentence,
        }
        case_nodes_list.append(new_node)
        case_edges_list.append(
            {
                "id": f"edge_s3_case_{synthetic_idx:05d}",
                "case_id": case_id,
                "source": case_root_id,
                "target": node_id,
                "relation": CASE_RELATIONS[expected_type],
                "method": "llm",
                "evidence": clean_sentence,
            }
        )
        return new_node

    def list_cases(self) -> list[dict[str, Any]]:
        """Retorna casos jogáveis ordenados por completude e enriquecimento da Etapa 3."""
        playable = [c["summary"] for c in self.cases.values() if c["summary"]["is_playable"]]
        return sorted(
            playable,
            key=lambda s: (
                not (s["has_llm_phases"] and s["is_complete"]),
                not s["is_complete"],
                not s["has_stage3_enrichment"],
                -(s["indicates_count"] + s["treats_count"]),
                -s["node_count"],
                s["case_id"],
            ),
        )

    def get_case(self, case_id: str) -> dict[str, Any] | None:
        return self.cases.get(case_id)
