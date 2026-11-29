import React, { useEffect, useRef, useState } from "react";
import { Bot, Eye, Send, Stethoscope, UserRound } from "lucide-react";
import { requestExam, sendChatMessage } from "../api";
import ExamPanel from "./ExamPanel";

const SUGGESTED_QUESTIONS = [
  "Olá! O que trouxe você à consulta hoje?",
  "Há quanto tempo começaram esses sintomas?",
  "Você sentiu febre, calafrios, náusea ou falta de ar?",
  "Você possui alguma doença prévia na história médica?",
];

export default function ConsultationRoom({
  session,
  onOpenDiagnosisModal,
  onUnlockedCountChange,
  onError,
}) {
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "patient",
      content:
        "Olá, doutor(a). Obrigado por me atender. Pode me perguntar o que precisar sobre o que estou sentindo.",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [visibleCount, setVisibleCount] = useState(session.visible_count || 0);

  const [unlockedExams, setUnlockedExams] = useState([]);
  const [requestingExam, setRequestingExam] = useState(false);
  const [examFeedback, setExamFeedback] = useState(null);

  const chatBottomRef = useRef(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sendingChat]);

  useEffect(() => {
    onUnlockedCountChange?.(unlockedExams.length);
  }, [unlockedExams.length, onUnlockedCountChange]);

  async function handleSendMessage(textOverride) {
    const content = (typeof textOverride === "string" ? textOverride : inputText).trim();
    if (!content || sendingChat) return;

    const userMsg = { id: `u-${Date.now()}`, role: "student", content };
    setMessages((prev) => [...prev, userMsg]);
    if (typeof textOverride !== "string") {
      setInputText("");
    }
    setSendingChat(true);
    onError?.("");

    try {
      const res = await sendChatMessage(session.session_id, content);
      setMessages((prev) => [
        ...prev,
        { id: `p-${Date.now()}`, role: "patient", content: res.reply },
      ]);
      if (typeof res.visible_count === "number") {
        setVisibleCount(res.visible_count);
      }
    } catch (err) {
      onError?.(err.message);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "system",
          content: `Não foi possível obter resposta do paciente: ${err.message}`,
        },
      ]);
    } finally {
      setSendingChat(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  }

  async function handleRequestExam(examQuery) {
    setRequestingExam(true);
    setExamFeedback(null);
    onError?.("");
    try {
      const res = await requestExam(session.session_id, examQuery);
      setExamFeedback({ found: res.found, message: res.message });
      if (res.found && Array.isArray(res.results)) {
        setUnlockedExams((prev) => {
          const existingIds = new Set(prev.map((x) => x.id));
          const additions = res.results.filter((x) => !existingIds.has(x.id));
          const updated = [...prev, ...additions];
          if (additions.length > 0) {
            setVisibleCount((c) => c + additions.length);
          }
          return updated;
        });
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setRequestingExam(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:h-[calc(100vh-8.5rem)] min-h-[620px]">
      {/* Main Column: Patient Chat */}
      <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[560px] lg:h-full overflow-hidden">
        {/* Patient Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
              <UserRound className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Anamnese · Caso <span className="font-mono">{session.case_id}</span>
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {session.demographics || "Paciente adulto"} · Respostas restritas ao grafo
              </p>
            </div>
          </div>

          <div
            title="Quantidade de nós do grafo atualmente visíveis para o paciente/consulta"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold"
          >
            <Eye className="w-3.5 h-3.5 text-teal-600" />
            <span>{visibleCount} nó(s) ativo(s) no grafo</span>
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/40">
          {messages.map((msg) => {
            if (msg.role === "system") {
              return (
                <div
                  key={msg.id}
                  className="mx-auto max-w-lg text-center text-xs bg-red-50 text-red-700 border border-red-200 rounded-xl px-4 py-2.5"
                >
                  {msg.content}
                </div>
              );
            }

            const isStudent = msg.role === "student";
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2.5 ${
                  isStudent ? "justify-end" : "justify-start"
                }`}
              >
                {!isStudent && (
                  <div className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                    isStudent
                      ? "bg-teal-600 text-white rounded-br-sm"
                      : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm"
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${
                      isStudent ? "text-teal-100" : "text-teal-700"
                    }`}
                  >
                    {isStudent ? "Estudante (Médico)" : "Paciente Virtual"}
                  </div>
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>

                {isStudent && (
                  <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Stethoscope className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {sendingChat && (
            <div className="flex items-end gap-2.5 justify-start">
              <div className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm flex items-center gap-2 text-xs text-slate-500">
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-bounce [animation-delay:300ms]" />
                </span>
                <span>Paciente digitando...</span>
              </div>
            </div>
          )}

          <div ref={chatBottomRef} />
        </div>

        {/* Suggested Anamnesis Prompts */}
        <div className="px-4 pt-2.5 pb-1 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sendingChat}
              onClick={() => handleSendMessage(q)}
              className="shrink-0 px-3 py-1 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-teal-700 text-slate-600 text-xs font-medium transition disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Chat Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="p-4 bg-white border-t border-slate-200 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sendingChat}
            placeholder="Faça uma pergunta de anamnese ao paciente e pressione Enter..."
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={sendingChat || !inputText.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>

      {/* Side Column: Medical Record & Exam Requests */}
      <div className="lg:col-span-5 xl:col-span-4 h-full">
        <ExamPanel
          initialFacts={session.initial_facts || []}
          unlockedExams={unlockedExams}
          examTotalCount={session.exam_total_count || 0}
          requestingExam={requestingExam}
          examFeedback={examFeedback}
          onRequestExam={handleRequestExam}
          onOpenDiagnosisModal={onOpenDiagnosisModal}
        />
      </div>
    </div>
  );
}
