import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import {
  Award,
  CheckCircle2,
  Eye,
  Filter,
  Maximize2,
  Network,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";

const CATEGORY_META = {
  case_hub: {
    label: "Nó Central do Caso",
    color: "#0284c7",
    bg: "bg-sky-50",
    border: "border-sky-200",
    text: "text-sky-800",
  },
  investigated: {
    label: "Fatos Investigados / Revelados",
    color: "#10b981",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    text: "text-emerald-800",
  },
  omitted: {
    label: "Exames / Sintomas Omitidos",
    color: "#f59e0b",
    bg: "bg-amber-50",
    border: "border-amber-200",
    text: "text-amber-800",
  },
  diagnosis: {
    label: "Diagnósticos / Condições Alvo",
    color: "#ef4444",
    bg: "bg-rose-50",
    border: "border-rose-200",
    text: "text-rose-800",
  },
  treatment: {
    label: "Tratamentos / Condutas Alvo",
    color: "#8b5cf6",
    bg: "bg-violet-50",
    border: "border-violet-200",
    text: "text-violet-800",
  },
};

function getNodeCategory(node) {
  if (node.type === "Case") return "case_hub";
  if (node.role === "diagnosis") return "diagnosis";
  if (node.role === "treatment") return "treatment";
  if (node.investigated) return "investigated";
  return "omitted";
}

function ScoreCard({ title, score, accentClass, barClass }) {
  return (
    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">{title}</span>
        <span className={`text-xl font-extrabold ${accentClass}`}>{score}/100</span>
      </div>
      <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barClass}`}
          style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
        />
      </div>
    </div>
  );
}

export default function DebriefingGraph({ data, onNewCase }) {
  const { evaluation, graph, case_id, case_title, demographics, studentSubmission } = data;

  const fgRef = useRef(null);
  const containerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 540 });
  const [selectedNode, setSelectedNode] = useState(null);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [hideCaseHub, setHideCaseHub] = useState(false);

  // ResizeObserver for responsive ForceGraph2D canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const updateDims = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100) {
        setCanvasSize({ width: Math.floor(rect.width), height: 540 });
      }
    };
    updateDims();

    const observer = new ResizeObserver(updateDims);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Clone graph nodes/links cleanly so d3-force mutations don't corrupt state
  const graphData = useMemo(() => {
    const rawNodes = graph?.nodes || [];
    const rawLinks = graph?.links || [];

    const filteredNodes = rawNodes
      .filter((n) => !(hideCaseHub && n.type === "Case"))
      .map((n) => ({
        ...n,
        category: getNodeCategory(n),
      }));

    const allowedIds = new Set(filteredNodes.map((n) => n.id));
    const filteredLinks = rawLinks
      .filter((l) => allowedIds.has(l.source) && allowedIds.has(l.target))
      .map((l) => ({ ...l }));

    return { nodes: filteredNodes, links: filteredLinks };
  }, [graph, hideCaseHub]);

  // Configure repulsion and fit view when graphData changes
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.d3Force("charge")?.strength(-280);
    fg.d3Force("link")?.distance((link) =>
      link.relation === "INDICATES" || link.relation === "TREATS" ? 130 : 95
    );
    const timer = setTimeout(() => {
      fg.zoomToFit(450, 55);
    }, 350);
    return () => clearTimeout(timer);
  }, [graphData]);

  const activeNode = hoveredNode || selectedNode;

  const paintNode = useCallback(
    (node, ctx, globalScale) => {
      const cat = CATEGORY_META[node.category] || CATEGORY_META.investigated;
      const isCase = node.type === "Case";
      const isActive = activeNode && activeNode.id === node.id;
      const radius = isCase ? 9 : node.role === "diagnosis" ? 7.5 : 6.5;

      ctx.save();

      // Highlight halo when selected/hovered
      if (isActive) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 4.5, 0, 2 * Math.PI, false);
        ctx.fillStyle = `${cat.color}33`;
        ctx.fill();
      }

      // Main circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI, false);
      ctx.fillStyle = cat.color;
      ctx.fill();

      // Ring style: dashed white/amber ring for omitted facts, solid ring for LLM Stage 3
      ctx.lineWidth = node.phase_source === "llm" || node.entity_source !== "lexicon" ? 2.2 : 1.5;
      if (node.category === "omitted") {
        ctx.setLineDash([2.5, 2]);
      }
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.setLineDash([]);

      // Node text label
      const rawLabel = node.label || "";
      const truncated = rawLabel.length > 26 ? `${rawLabel.slice(0, 24)}…` : rawLabel;
      const fontSize = Math.max(10 / globalScale, 3.2);
      ctx.font = `${isCase || node.role === "diagnosis" ? "700" : "500"} ${fontSize}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";

      const textWidth = ctx.measureText(truncated).width;
      const padX = 3 / globalScale;
      const padY = 1.5 / globalScale;
      const labelY = node.y + radius + 2.5 / globalScale;

      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      ctx.fillRect(
        node.x - textWidth / 2 - padX,
        labelY - padY,
        textWidth + padX * 2,
        fontSize + padY * 2
      );

      ctx.fillStyle = "#0f172a";
      ctx.fillText(truncated, node.x, labelY);

      ctx.restore();
    },
    [activeNode]
  );

  const paintLinkLabel = useCallback((link, ctx, globalScale) => {
    const start = link.source;
    const end = link.target;
    if (!start || !end || typeof start.x !== "number" || typeof end.x !== "number") return;

    const isClinical =
      link.relation === "INDICATES" || link.relation === "TREATS" || link.relation === "BEFORE";

    // Render structural labels when zoomed in enough, and ALWAYS render INDICATES / TREATS / BEFORE
    if (!isClinical && globalScale < 1.35) return;

    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;

    const fontSize = Math.max((isClinical ? 9.5 : 7.5) / globalScale, 2.8);
    ctx.save();
    ctx.font = `${isClinical ? "700" : "500"} ${fontSize}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const label = link.relation;
    const tw = ctx.measureText(label).width;
    const px = 3 / globalScale;
    const py = 1.5 / globalScale;

    ctx.fillStyle =
      link.relation === "INDICATES"
        ? "rgba(254, 226, 226, 0.95)"
        : link.relation === "TREATS"
        ? "rgba(237, 233, 254, 0.95)"
        : "rgba(241, 245, 249, 0.9)";
    ctx.fillRect(midX - tw / 2 - px, midY - fontSize / 2 - py, tw + px * 2, fontSize + py * 2);

    ctx.fillStyle =
      link.relation === "INDICATES"
        ? "#b91c1c"
        : link.relation === "TREATS"
        ? "#6d28d9"
        : "#475569";
    ctx.fillText(label, midX, midY);
    ctx.restore();
  }, []);

  // Investigation stats
  const stats = useMemo(() => {
    const nodes = graph?.nodes || [];
    const exams = nodes.filter((n) => n.role === "exam");
    const examsDone = exams.filter((n) => n.investigated);
    const llmPhases = nodes.filter((n) => n.phase_source === "llm").length;
    const s3Entities = nodes.filter((n) => n.entity_source !== "lexicon").length;
    return {
      totalExams: exams.length,
      examsDone: examsDone.length,
      llmPhases,
      s3Entities,
    };
  }, [graph]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200">
              <Award className="w-3.5 h-3.5" />
              Debriefing Clínico · {case_id}
            </span>
            <span className="text-xs text-slate-500">{demographics}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-2">
            {case_title || `Relato Clínico ${case_id}`}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Exames investigados na sessão: <strong>{stats.examsDone}</strong> de{" "}
            <strong>{stats.totalExams}</strong> · Nós com fase LLM (Etapa 3):{" "}
            <strong>{stats.llmPhases}</strong> · Entidades LLM/BiomedBERT:{" "}
            <strong>{stats.s3Entities}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={onNewCase}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-600 text-white text-sm font-bold shadow-sm hover:bg-teal-700 transition shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          Iniciar Novo Caso
        </button>
      </div>

      {/* Evaluation Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ScoreCard
            title="Nota de Diagnóstico"
            score={evaluation.diagnosis_score}
            accentClass="text-emerald-700"
            barClass="bg-emerald-500"
          />
          <ScoreCard
            title="Nota de Conduta / Tratamento"
            score={evaluation.treatment_score}
            accentClass="text-violet-700"
            barClass="bg-violet-500"
          />
        </div>

        {/* Student Submission Summary */}
        {studentSubmission && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div>
              <span className="font-bold text-slate-600 uppercase">Sua Hipótese Diagnóstica:</span>
              <p className="text-slate-800 mt-1">{studentSubmission.diagnosis || "—"}</p>
            </div>
            <div>
              <span className="font-bold text-slate-600 uppercase">Sua Conduta Proposta:</span>
              <p className="text-slate-800 mt-1">{studentSubmission.treatment || "—"}</p>
            </div>
          </div>
        )}

        {/* Matched vs Missed Lists */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Conditions */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Condições / Diagnósticos no Grafo
            </h3>
            <div className="space-y-2 text-xs">
              <div>
                <span className="font-semibold text-emerald-700 flex items-center gap-1 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Contemplados ({evaluation.matched_conditions?.length || 0})
                </span>
                {evaluation.matched_conditions?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.matched_conditions.map((c, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Nenhuma condição contemplada diretamente.</p>
                )}
              </div>

              <div className="pt-1">
                <span className="font-semibold text-rose-700 flex items-center gap-1 mb-1">
                  <XCircle className="w-3.5 h-3.5" />
                  Omitidos ({evaluation.missed_conditions?.length || 0})
                </span>
                {evaluation.missed_conditions?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.missed_conditions.map((c, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-medium"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Nenhuma condição omitida!</p>
                )}
              </div>
            </div>
          </div>

          {/* Treatments */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Tratamentos / Condutas no Grafo
            </h3>
            <div className="space-y-2 text-xs">
              <div>
                <span className="font-semibold text-emerald-700 flex items-center gap-1 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Contemplados ({evaluation.matched_treatments?.length || 0})
                </span>
                {evaluation.matched_treatments?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.matched_treatments.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Nenhum tratamento contemplado diretamente.</p>
                )}
              </div>

              <div className="pt-1">
                <span className="font-semibold text-violet-700 flex items-center gap-1 mb-1">
                  <XCircle className="w-3.5 h-3.5" />
                  Omitidos ({evaluation.missed_treatments?.length || 0})
                </span>
                {evaluation.missed_treatments?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.missed_treatments.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-800 border border-violet-200 font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 italic">Nenhum tratamento omitido!</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Clinical Feedback */}
        <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-teal-900 mb-1.5">
            Feedback Preceptor (Relações INDICATES & TREATS)
          </h3>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
            {evaluation.feedback}
          </p>
        </div>
      </div>

      {/* Interactive Knowledge Subgraph Visualizer */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Network className="w-5 h-5 text-teal-600" />
              Subgrafo de Conhecimento Clínico do Caso
            </h3>
            <p className="text-xs text-slate-500">
              Passe o mouse ou clique em qualquer nó para inspecionar seus atributos da Etapa 2 e
              Etapa 3 (`phase_source`, `entity_source`, evidência textual).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHideCaseHub((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                hideCaseHub
                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{hideCaseHub ? "Mostrar Nó Raiz do Caso" : "Apenas Relações entre Eventos"}</span>
            </button>

            <button
              type="button"
              onClick={() => fgRef.current?.zoomToFit(400, 50)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Centralizar</span>
            </button>
          </div>
        </div>

        {/* Color Legend */}
        <div className="px-6 py-3 border-b border-slate-100 bg-white flex flex-wrap items-center gap-4 text-xs">
          {Object.entries(CATEGORY_META).map(([key, meta]) => {
            if (hideCaseHub && key === "case_hub") return null;
            return (
              <div key={key} className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full inline-block shrink-0"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="font-medium text-slate-700">{meta.label}</span>
              </div>
            );
          })}
        </div>

        {/* Canvas + Inspector Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div
            ref={containerRef}
            className="lg:col-span-8 xl:col-span-9 bg-slate-50/60 relative border-b lg:border-b-0 lg:border-r border-slate-200"
          >
            <ForceGraph2D
              ref={fgRef}
              width={canvasSize.width}
              height={canvasSize.height}
              graphData={graphData}
              nodeCanvasObject={paintNode}
              nodePointerAreaPaint={(node, color, ctx) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(node.x, node.y, 11, 0, 2 * Math.PI, false);
                ctx.fill();
              }}
              linkColor={(link) => {
                if (link.relation === "INDICATES") return "#ef4444";
                if (link.relation === "TREATS") return "#8b5cf6";
                if (link.relation === "BEFORE") return "#64748b";
                return "#cbd5e1";
              }}
              linkWidth={(link) =>
                link.relation === "INDICATES" || link.relation === "TREATS" ? 2.4 : 1.1
              }
              linkDirectionalArrowLength={(link) =>
                link.relation === "INDICATES" || link.relation === "TREATS" || link.relation === "BEFORE"
                  ? 5.5
                  : 3
              }
              linkDirectionalArrowRelPos={0.88}
              linkCanvasObjectMode={() => "after"}
              linkCanvasObject={paintLinkLabel}
              onNodeHover={(node) => setHoveredNode(node || null)}
              onNodeClick={(node) => setSelectedNode(node)}
              cooldownTicks={120}
            />
          </div>

          {/* Node Metadata Inspector */}
          <div className="lg:col-span-4 xl:col-span-3 p-5 bg-white flex flex-col justify-between">
            {activeNode ? (
              <div className="space-y-4">
                <div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      CATEGORY_META[activeNode.category]?.bg
                    } ${CATEGORY_META[activeNode.category]?.text} ${
                      CATEGORY_META[activeNode.category]?.border
                    }`}
                  >
                    {CATEGORY_META[activeNode.category]?.label}
                  </span>

                  <h4 className="text-base font-bold text-slate-900 mt-2 break-words">
                    {activeNode.display_label || activeNode.label}
                  </h4>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{activeNode.id}</p>
                </div>

                {/* Stage 2 & Stage 3 Provenance Attributes */}
                <div className="space-y-2 text-xs bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Tipo (`type`):</span>
                    <span className="font-bold text-slate-800">{activeNode.type}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Papel (`role`):</span>
                    <span className="font-semibold text-slate-800">{activeNode.role}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Fase (`phase`):</span>
                    <span className="font-bold text-teal-700">{activeNode.phase || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Origem Fase (`phase_source`):</span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold inline-flex items-center gap-1 ${
                        activeNode.phase_source === "llm"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {activeNode.phase_source === "llm" && <Sparkles className="w-3 h-3" />}
                      {activeNode.phase_source}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">
                      Origem Entidade (`entity_source`):
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold ${
                        activeNode.entity_source !== "lexicon"
                          ? "bg-violet-100 text-violet-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {activeNode.entity_source}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Investigado na consulta:</span>
                    <span className="font-bold text-slate-800">
                      {activeNode.investigated ? "Sim" : "Não"}
                    </span>
                  </div>
                </div>

                {activeNode.evidence && (
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                      Evidência no Relato Original
                    </span>
                    <blockquote className="text-xs text-slate-700 bg-slate-50 border-l-4 border-teal-500 p-3 rounded-r-xl leading-relaxed">
                      "{activeNode.evidence}"
                    </blockquote>
                  </div>
                )}
              </div>
            ) : (
              <div className="my-auto text-center py-12 px-4 text-slate-400 space-y-2">
                <Eye className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">Inspetor de Nós do Grafo</p>
                <p className="text-xs leading-relaxed">
                  Passe o cursor ou clique sobre qualquer nó do grafo ao lado para visualizar o
                  tipo clínico, a fase temporal (`phase_source`) e o método extrator
                  (`entity_source`).
                </p>
              </div>
            )}

            {selectedNode && (
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="mt-4 w-full py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Limpar Seleção Fixa
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
