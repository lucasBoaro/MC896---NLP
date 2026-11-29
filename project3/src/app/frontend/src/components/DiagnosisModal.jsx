import React, { useState } from "react";
import { CheckCircle2, Stethoscope, X } from "lucide-react";

export default function DiagnosisModal({
  isOpen,
  onClose,
  onSubmit,
  submitting,
  caseId,
  unlockedExamsCount,
}) {
  const [diagnosis, setDiagnosis] = useState("");
  const [treatment, setTreatment] = useState("");

  if (!isOpen) return null;

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!diagnosis.trim() && !treatment.trim()) return;
    onSubmit(diagnosis, treatment);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Submissão de Diagnóstico e Conduta
              </h3>
              <p className="text-xs text-slate-500">
                Caso <span className="font-mono">{caseId}</span> · {unlockedExamsCount} exame(s)
                investigado(s)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleFormSubmit} className="p-6 space-y-5">
          <div>
            <label
              htmlFor="diagnosis-input"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              Hipótese Diagnóstica Principal (e comorbidades relevantes)
            </label>
            <textarea
              id="diagnosis-input"
              rows={3}
              required
              disabled={submitting}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="Ex.: Cisto de duplicação gástrica / Púrpura trombocitopênica trombótica associada a H. pylori..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Você pode responder em português ou inglês; o avaliador reconhece equivalências
              terminológicas e siglas médicas.
            </p>
          </div>

          <div>
            <label
              htmlFor="treatment-input"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              Conduta / Tratamento Proposto
            </label>
            <textarea
              id="treatment-input"
              rows={3}
              disabled={submitting}
              value={treatment}
              onChange={(e) => setTreatment(e.target.value)}
              placeholder="Ex.: Ressecção cirúrgica / Plasmaférese e terapia tripla com omeprazol, amoxicilina e claritromicina..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition disabled:opacity-50"
            >
              Voltar à Consulta
            </button>
            <button
              type="submit"
              disabled={submitting || !diagnosis.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition disabled:opacity-50 shadow-sm"
            >
              {submitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Avaliando com Grafo...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar e Ver Debriefing</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
