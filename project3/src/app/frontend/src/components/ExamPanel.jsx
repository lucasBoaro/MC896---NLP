import React, { useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  FlaskConical,
  Info,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";

const QUICK_EXAMS = [
  "Exame físico",
  "Exames laboratoriais",
  "Tomografia",
  "Ultrassom",
  "ECG",
  "Biópsia",
];

const PHASE_LABELS = {
  ANTECEDENTE: "Antecedente",
  APRESENTACAO: "Apresentação",
  CURSO: "Curso Hospitalar",
  SEGUIMENTO: "Seguimento",
};

export default function ExamPanel({
  initialFacts,
  unlockedExams,
  examTotalCount,
  requestingExam,
  examFeedback,
  onRequestExam,
  onOpenDiagnosisModal,
}) {
  const [examInput, setExamInput] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    const q = examInput.trim();
    if (!q || requestingExam) return;
    onRequestExam(q);
    setExamInput("");
  }

  return (
    <aside className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-teal-600" />
            Prontuário em Construção
          </h3>
          <span className="text-xs font-medium text-slate-500">
            {unlockedExams.length}/{examTotalCount} exames
          </span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">
          Fatos liberados pelo grafo de conhecimento durante o atendimento
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Initial Facts */}
        <section>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center justify-between">
            <span>Queixa Inicial & Apresentação</span>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 font-semibold normal-case">
              {initialFacts.length} nó(s)
            </span>
          </h4>

          {initialFacts.length === 0 ? (
            <div className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3 border border-slate-200">
              Inicie a anamnese no chat e solicite o exame físico ou exames complementares abaixo.
            </div>
          ) : (
            <ul className="space-y-2">
              {initialFacts.map((fact) => (
                <li
                  key={fact.id}
                  className="p-3 rounded-xl bg-teal-50/50 border border-teal-100 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {fact.display_label || fact.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-white text-slate-600 border border-slate-200 text-[10px] font-medium">
                        {PHASE_LABELS[fact.phase] || fact.phase}
                      </span>
                      {fact.phase_source === "llm" && (
                        <span
                          title="Fase temporal classificada pelo Gemini na Etapa 3"
                          className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold inline-flex items-center gap-0.5"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          LLM
                        </span>
                      )}
                    </div>
                  </div>
                  {fact.time && fact.time.length > 0 && (
                    <p className="text-[11px] text-teal-700 font-medium">
                      Tempo relatado: {fact.time.join(", ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Request Exam Box */}
        <section className="pt-2 border-t border-slate-100">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
            <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
            Solicitar Exame Complementar
          </h4>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={examInput}
                onChange={(e) => setExamInput(e.target.value)}
                disabled={requestingExam}
                placeholder="Ex.: hemograma, TC, ECG, biópsia..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={requestingExam || !examInput.trim()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition disabled:opacity-50 shrink-0"
            >
              {requestingExam ? "Buscando..." : "Solicitar"}
            </button>
          </form>

          {/* Quick Exam Chips */}
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {QUICK_EXAMS.map((label) => (
              <button
                key={label}
                type="button"
                disabled={requestingExam}
                onClick={() => onRequestExam(label)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 text-[11px] font-medium transition disabled:opacity-50"
              >
                + {label}
              </button>
            ))}
          </div>

          {/* Exam Request Feedback */}
          {examFeedback && (
            <div
              className={`mt-3 p-3 rounded-xl border text-xs flex items-start gap-2 ${
                examFeedback.found
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              {examFeedback.found ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <span>{examFeedback.message}</span>
            </div>
          )}
        </section>

        {/* Unlocked Exams List */}
        <section className="pt-2 border-t border-slate-100">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center justify-between">
            <span>Exames Liberados na Sessão</span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold normal-case">
              {unlockedExams.length}
            </span>
          </h4>

          {unlockedExams.length === 0 ? (
            <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-4 border border-dashed border-slate-200 text-center">
              <Info className="w-4 h-4 mx-auto mb-1 text-slate-400" />
              Nenhum exame liberado ainda. Solicite exames para destravar evidências do grafo.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {unlockedExams.map((exam) => (
                <li
                  key={exam.id}
                  className="p-3 rounded-xl bg-indigo-50/40 border border-indigo-100 text-xs space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-indigo-950">
                      {exam.display_label || exam.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200 text-[10px] font-medium shrink-0">
                      {PHASE_LABELS[exam.phase] || exam.phase}
                    </span>
                  </div>
                  {exam.evidence && (
                    <p className="text-slate-700 leading-relaxed bg-white/80 rounded-lg p-2 border border-indigo-100/80">
                      {exam.evidence}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Primary Action Footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50">
        <button
          type="button"
          onClick={onOpenDiagnosisModal}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold shadow-sm hover:bg-emerald-700 transition"
        >
          <ClipboardCheck className="w-4 h-4" />
          Concluir Consulta e Propor Diagnóstico
        </button>
      </div>
    </aside>
  );
}
