import React, { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Network, Stethoscope, ClipboardList } from "lucide-react";
import { fetchCases, fetchHealth, startSession, submitConsultation } from "./api";
import CaseSelector from "./components/CaseSelector";
import ConsultationRoom from "./components/ConsultationRoom";
import DiagnosisModal from "./components/DiagnosisModal";
import DebriefingGraph from "./components/DebriefingGraph";

export default function App() {
  const [screen, setScreen] = useState("select"); // "select" | "consult" | "debrief"
  const [cases, setCases] = useState([]);
  const [health, setHealth] = useState(null);
  const [loadingCases, setLoadingCases] = useState(true);
  const [globalError, setGlobalError] = useState("");

  const [sessionData, setSessionData] = useState(null);
  const [startingCaseId, setStartingCaseId] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [debriefData, setDebriefData] = useState(null);
  const [unlockedExamsCount, setUnlockedExamsCount] = useState(0);

  useEffect(() => {
    loadInitialData();
  }, []);

  async function loadInitialData() {
    setLoadingCases(true);
    setGlobalError("");
    try {
      const [healthRes, casesRes] = await Promise.all([fetchHealth(), fetchCases()]);
      setHealth(healthRes);
      setCases(casesRes);
    } catch (err) {
      setGlobalError(
        err.message ||
          "Não foi possível conectar ao servidor FastAPI em http://localhost:8000. Verifique se o backend está em execução."
      );
    } finally {
      setLoadingCases(false);
    }
  }

  async function handleSelectCase(caseId) {
    setStartingCaseId(caseId);
    setGlobalError("");
    try {
      const sess = await startSession(caseId);
      const caseSummary = cases.find((c) => c.case_id === caseId) || null;
      setSessionData({ ...sess, summary: caseSummary });
      setUnlockedExamsCount(0);
      setDebriefData(null);
      setScreen("consult");
    } catch (err) {
      setGlobalError(err.message);
    } finally {
      setStartingCaseId("");
    }
  }

  async function handleSubmitDiagnosis(diagnosis, treatment) {
    if (!sessionData) return;
    setSubmitting(true);
    setGlobalError("");
    try {
      const res = await submitConsultation(sessionData.session_id, diagnosis, treatment);
      setDebriefData({
        ...res,
        studentSubmission: { diagnosis, treatment },
      });
      setIsModalOpen(false);
      setScreen("debrief");
    } catch (err) {
      setGlobalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetToCases() {
    setSessionData(null);
    setDebriefData(null);
    setIsModalOpen(false);
    setGlobalError("");
    setScreen("select");
  }

  const steps = [
    { id: "select", label: "1. Seleção de Caso", icon: ClipboardList },
    { id: "consult", label: "2. Consultório Virtual", icon: Stethoscope },
    { id: "debrief", label: "3. Debriefing & Grafo", icon: Network },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Clinical Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  Paciente Virtual Clínico
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-teal-700 border border-teal-200">
                  MC896 · Projeto 3
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden md:block">
                Simulação controlada por Grafo de Conhecimento (MultiCaRe + {health?.model || "gemini-3.5-flash-lite"})
              </p>
            </div>
          </div>

          {/* Stepper */}
          <nav className="hidden lg:flex items-center gap-2">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              const isActive = screen === step.id;
              const isPast =
                (screen === "consult" && idx === 0) || (screen === "debrief" && idx < 2);
              return (
                <React.Fragment key={step.id}>
                  <div
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      isActive
                        ? "bg-teal-600 text-white shadow-sm"
                        : isPast
                        ? "bg-teal-50 text-teal-700"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{step.label}</span>
                  </div>
                  {idx < steps.length - 1 && <div className="w-4 h-px bg-slate-200" />}
                </React.Fragment>
              );
            })}
          </nav>

          {/* API Key / Backend Status */}
          <div className="flex items-center gap-2">
            {health && (
              <span
                title={
                  health.api_key_configured
                    ? `Modelo ${health.model} pronto (temp=${health.temperature})`
                    : "Configure GEMINI_API_KEY em backend/.env para conversar e avaliar"
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  health.api_key_configured
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
              >
                {health.api_key_configured ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {health.api_key_configured ? "Gemini Ativo" : "Chave .env Pendente"}
                </span>
              </span>
            )}
            {screen !== "select" && (
              <button
                type="button"
                onClick={handleResetToCases}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 transition"
              >
                Trocar Caso
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Global Error / Configuration Warning */}
      {globalError && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 flex items-start justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Atenção</p>
                <p className="text-red-700 mt-0.5">{globalError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGlobalError("")}
              className="text-xs font-semibold text-red-700 hover:text-red-900 px-2 py-1"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {screen === "select" && (
          <CaseSelector
            cases={cases}
            loading={loadingCases}
            startingCaseId={startingCaseId}
            onSelectCase={handleSelectCase}
            onRetry={loadInitialData}
          />
        )}

        {screen === "consult" && sessionData && (
          <>
            <ConsultationRoom
              session={sessionData}
              onOpenDiagnosisModal={() => setIsModalOpen(true)}
              onUnlockedCountChange={setUnlockedExamsCount}
              onError={(msg) => setGlobalError(msg)}
            />
            <DiagnosisModal
              isOpen={isModalOpen}
              onClose={() => setIsModalOpen(false)}
              onSubmit={handleSubmitDiagnosis}
              submitting={submitting}
              caseId={sessionData.case_id}
              unlockedExamsCount={unlockedExamsCount}
            />
          </>
        )}

        {screen === "debrief" && debriefData && (
          <DebriefingGraph data={debriefData} onNewCase={handleResetToCases} />
        )}
      </main>
    </div>
  );
}
