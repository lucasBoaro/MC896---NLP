const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail = data?.detail || `Erro HTTP ${response.status} ao comunicar com o backend.`;
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return data;
}

export function fetchHealth() {
  return requestJson("/health");
}

export function fetchCases() {
  return requestJson("/cases");
}

export function startSession(caseId) {
  return requestJson("/sessions", {
    method: "POST",
    body: JSON.stringify({ case_id: caseId }),
  });
}

export function sendChatMessage(sessionId, message) {
  return requestJson(`/sessions/${encodeURIComponent(sessionId)}/chat`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function requestExam(sessionId, examQuery) {
  return requestJson(`/sessions/${encodeURIComponent(sessionId)}/exams`, {
    method: "POST",
    body: JSON.stringify({ exam_query: examQuery }),
  });
}

export function submitConsultation(sessionId, diagnosis, treatment) {
  return requestJson(`/sessions/${encodeURIComponent(sessionId)}/submit`, {
    method: "POST",
    body: JSON.stringify({ diagnosis, treatment }),
  });
}
