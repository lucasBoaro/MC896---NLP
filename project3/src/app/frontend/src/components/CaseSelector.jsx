import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  GitBranch,
  Layers,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
  UserRound,
} from "lucide-react";

export default function CaseSelector({
  cases,
  loading,
  startingCaseId,
  onSelectCase,
  onRetry,
}) {
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "stage3" | "complete"

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((c) => {
      if (filterMode === "stage3" && !c.has_stage3_enrichment) return false;
      if (filterMode === "complete" && !c.is_complete) return false;
      if (!q) return true;
      return (
        c.case_id.toLowerCase().includes(q) ||
        (c.demographics || "").toLowerCase().includes(q)
      );
    });
  }, [cases, query, filterMode]);

  function handleRandomCase() {
    const pool =
      filteredCases.filter((c) => c.is_complete && c.has_stage3_enrichment).length > 0
        ? filteredCases.filter((c) => c.is_complete && c.has_stage3_enrichment)
        : filteredCases.length > 0
        ? filteredCases
        : cases;
    if (pool.length === 0) return;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    onSelectCase(chosen.case_id);
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate-700 font-medium">Carregando grafos clínicos do MultiCaRe...</p>
        <p className="text-xs text-slate-500 mt-1">
          Unificando nós V3 com fases temporais, entidades e relações da Etapa 3
        </p>
      </div>
    );
  }

  if (cases.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <p className="text-slate-700 font-semibold">Nenhum caso clínico carregado.</p>
        <p className="text-sm text-slate-500 mt-1">
          Certifique-se de que o backend FastAPI está rodando na porta 8000.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition"
        >
          <RefreshCw className="w-4 h-4" />
          Tentar Novamente
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hero & Controls */}
      <div className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 rounded-2xl p-6 sm:p-8 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-teal-100 backdrop-blur-sm">
              <Sparkles className="w-3.5 h-3.5" />
              Treinamento Clínico Baseado em Grafo de Conhecimento
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-3 tracking-tight">
              Selecione um Prontuário para Iniciar a Consulta
            </h2>
            <p className="text-teal-100/90 text-sm sm:text-base mt-2 leading-relaxed">
              Converse com o paciente virtual para investigar a queixa inicial, solicite exames
              complementares sob demanda e proponha sua hipótese diagnóstica e conduta. Ao final,
              inspecione o subgrafo clínico completo extraído do caso.
            </p>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRandomCase}
              disabled={Boolean(startingCaseId)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-white text-teal-900 font-bold text-sm shadow-lg hover:bg-teal-50 transition disabled:opacity-60"
            >
              <Shuffle className="w-4 h-4 text-teal-700" />
              Iniciar Caso Aleatório
            </button>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar caso por ID (ex.: PMC11368112_01, PMC4835621_01) ou perfil..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: `Todos (${cases.length})` },
            {
              id: "stage3",
              label: `Enriquecidos Etapa 3 (${cases.filter((c) => c.has_stage3_enrichment).length})`,
            },
            {
              id: "complete",
              label: `Casos Completos (${cases.filter((c) => c.is_complete).length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                filterMode === tab.id
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Case Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredCases.map((item) => {
          const isStarting = startingCaseId === item.case_id;
          return (
            <div
              key={item.case_id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md hover:border-teal-300 transition flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {item.case_id}
                    </span>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                      <UserRound className="w-3.5 h-3.5 text-slate-400" />
                      <span>{item.demographics || "Perfil adulto"}</span>
                    </div>
                  </div>
                  {item.is_complete && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                      Completo
                    </span>
                  )}
                </div>

                {/* Stage 3 & Graph Badges */}
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
                    <Layers className="w-3 h-3 text-slate-500" />
                    {item.node_count} nós
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
                    <GitBranch className="w-3 h-3 text-slate-500" />
                    {item.edge_count} arestas
                  </span>
                  {item.has_llm_phases && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Sparkles className="w-3 h-3" />
                      Fases LLM
                    </span>
                  )}
                  {item.has_llm_relations && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Relações LLM
                    </span>
                  )}
                  {(item.has_llm_entities || item.bert_entity_count > 0) && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                      NER Etapa 3
                    </span>
                  )}
                </div>

                {/* Breakdown */}
                <div className="grid grid-cols-4 gap-1.5 pt-1 text-center">
                  <div className="bg-slate-50 rounded-lg py-1.5 px-1 border border-slate-100">
                    <div className="text-xs font-bold text-slate-800">{item.symptom_count}</div>
                    <div className="text-[10px] text-slate-500">Sintomas</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg py-1.5 px-1 border border-slate-100">
                    <div className="text-xs font-bold text-slate-800">{item.exam_count}</div>
                    <div className="text-[10px] text-slate-500">Exames</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg py-1.5 px-1 border border-slate-100">
                    <div className="text-xs font-bold text-slate-800">{item.condition_count}</div>
                    <div className="text-[10px] text-slate-500">Condições</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg py-1.5 px-1 border border-slate-100">
                    <div className="text-xs font-bold text-slate-800">{item.treatment_count}</div>
                    <div className="text-[10px] text-slate-500">Condutas</div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={Boolean(startingCaseId)}
                onClick={() => onSelectCase(item.case_id)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-xs sm:text-sm font-semibold hover:bg-teal-700 transition disabled:opacity-50"
              >
                <span>{isStarting ? "Iniciando Consulta..." : "Atender Paciente"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
