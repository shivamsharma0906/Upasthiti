import { apiDelete, apiGet, apiPatch, apiPost, normalizeApiBase, UNAUTHORIZED_EVENT } from './api';

export interface CitationItem {
  index: number;
  document_id: string;
  filename: string;
  subject?: string | null;
  page?: number | null;
  chunk_id: string;
  score: number;
  excerpt: string;
  source_type: 'document' | 'academic_record' | 'synthetic_demo';
}

export interface StructuredCard {
  card_type:
    | 'AttendanceSummaryCard'
    | 'AttendanceProjectionCard'
    | 'SubjectAttendanceTable'
    | 'UpcomingClassCard'
    | 'WeeklyScheduleCard'
    | 'AssignmentDeadlineCard'
    | 'DocumentCitationCard'
    | 'QuizPreviewCard'
    | 'StudyPlanCard'
    | 'AcademicSummaryCard'
    | 'FacultyAnalyticsCard';
  title: string;
  data: Record<string, unknown>;
}

export interface AIChatResponse {
  conversation_id: string;
  message_id: string;
  intent: string;
  detected_language: string;
  answer_markdown: string;
  source_kind: 'academic_record' | 'document_grounded' | 'general_ai' | 'mathematical_simulation' | 'synthetic_demo';
  data_mode: 'synthetic_demo' | 'live_academic';
  provider_used: string;
  model_used: string;
  latency_ms: number;
  token_usage: Record<string, number>;
  tools_invoked: string[];
  citations: CitationItem[];
  structured_cards: StructuredCard[];
  retrieval_comparison?: Record<string, unknown> | null;
  warning?: string | null;
}

export interface AIConversationSummary {
  conversation_id: string;
  title: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  messages?: Array<{
    message_id: string;
    role: 'user' | 'assistant';
    content: string;
    created_at: string;
    intent?: string;
    source_kind?: AIChatResponse['source_kind'];
    citations?: CitationItem[];
    structured_cards?: StructuredCard[];
    tools_invoked?: string[];
  }>;
}

export interface AIDocumentMeta {
  document_id: string;
  owner_id: string;
  owner_role: string;
  department?: string | null;
  subject?: string | null;
  filename: string;
  file_ext: string;
  byte_size: number;
  page_count?: number | null;
  chunk_count: number;
  is_synthetic_demo: boolean;
  is_sensitive: boolean;
  created_at: string;
}

export interface AIQuizPayload {
  quiz_id: string;
  subject: string;
  topic: string;
  difficulty: string;
  question_type: string;
  question_count: number;
  language: string;
  timed_minutes?: number | null;
  disclaimer?: string;
  citations: CitationItem[];
  questions: Array<{
    question_id: string;
    question: string;
    options: string[];
    topic?: string;
    question_type: string;
    correct_answer?: string;
    explanation?: string;
  }>;
  created_at: string;
}

export interface AIStudyPlanPayload {
  plan_id: string;
  horizon: string;
  start_date: string;
  days_count: number;
  daily_study_hours: number;
  preferred_slot: string;
  subjects: string[];
  confidence_note?: string;
  completion_pct: number;
  tasks: Array<{
    task_id: string;
    date: string;
    day: string;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    subject: string;
    focus: string;
    user_confidence: string;
    completed: boolean;
  }>;
  created_at: string;
}

export interface AIHealthStatus {
  ok: boolean;
  service: string;
  ai_enabled?: boolean;
  model?: string;
  gemini_configured?: boolean;
  demo_mode?: boolean;
  embedding_model?: string;
  embedding_loaded?: boolean;
  index_stats?: { documents: number; chunks: number; vectors: number };
  synthetic_dataset_ready?: boolean;
  features?: {
    academic_tools?: boolean;
    gemini?: boolean;
    embedding_model?: boolean;
    vector_index?: boolean;
    document_retrieval?: boolean;
  };
  error?: string;
  code?: string;
}

export const getAiHealth = (signal?: AbortSignal) => apiGet<AIHealthStatus>('/ai/health', { signal });

export const sendAiChat = (payload: {
  message: string;
  conversation_id?: string | null;
  document_ids?: string[];
  language?: string;
  response_style?: string;
  retrieval_mode?: string;
  use_synthetic_demo?: boolean;
}, signal?: AbortSignal) => apiPost<AIChatResponse>('/ai/chat', payload, { signal, timeoutMs: 80000 });

export async function streamAiChat(
  payload: {
    message: string;
    conversation_id?: string | null;
    document_ids?: string[];
    language?: string;
    response_style?: string;
    retrieval_mode?: string;
    use_synthetic_demo?: boolean;
  },
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<AIChatResponse> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('ems_token') : null;
  const apiBase = normalizeApiBase(import.meta.env.VITE_API_BASE);
  const res = await fetch(`${apiBase}/ai/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (res.status === 401) {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('ems_token');
      localStorage.removeItem('ems_user');
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new Error('Session expired. Please sign in again.');
  }

  if (!res.ok) {
    const errText = await res.text();
    try {
      const parsed = JSON.parse(errText);
      const detailMsg = parsed?.detail?.error || parsed?.error || parsed?.message || 'AI request failed.';
      throw new Error(detailMsg);
    } catch {
      throw new Error(errText || `HTTP ${res.status}`);
    }
  }

  if (!res.body) {
    return sendAiChat(payload, signal);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse: AIChatResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const evt = JSON.parse(trimmed) as
        | { type: 'delta'; text: string }
        | { type: 'done'; payload: AIChatResponse }
        | { type: 'error'; error: string };
      if (evt.type === 'delta') {
        onDelta(evt.text);
      } else if (evt.type === 'done') {
        finalResponse = evt.payload;
      } else if (evt.type === 'error') {
        throw new Error(evt.error);
      }
    }
  }

  if (!finalResponse) {
    throw new Error('Stream ended before receiving completed response.');
  }
  return finalResponse;
}

export const listAiConversations = (search = '', signal?: AbortSignal) =>
  apiGet<{ conversations: AIConversationSummary[] }>(`/ai/conversations?search=${encodeURIComponent(search)}`, { signal });

export const getAiConversation = (id: string, signal?: AbortSignal) =>
  apiGet<{ conversation: AIConversationSummary }>(`/ai/conversations/${id}`, { signal });

export const updateAiConversation = (id: string, body: { title?: string; pinned?: boolean }) =>
  apiPatch<{ conversation: AIConversationSummary }>(`/ai/conversations/${id}`, body);

export const deleteAiConversation = (id: string) => apiDelete<{ ok: boolean }>(`/ai/conversations/${id}`);

export const clearAiConversations = () => apiDelete<{ ok: boolean }>('/ai/conversations');

export const submitAiFeedback = (payload: {
  conversation_id: string;
  message_id: string;
  rating: 'helpful' | 'not_helpful';
  comment?: string;
}) => apiPost<{ ok: boolean }>('/ai/feedback', payload);

export const listAiDocuments = (signal?: AbortSignal) =>
  apiGet<{ documents: AIDocumentMeta[] }>('/ai/documents', { signal });

export async function uploadAiDocument(params: {
  file: File;
  subject?: string;
  isSensitive?: boolean;
}): Promise<{ ok: boolean; duplicate: boolean; document: AIDocumentMeta }> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('ems_token') : null;
  const apiBase = normalizeApiBase(import.meta.env.VITE_API_BASE);
  const form = new FormData();
  form.append('file', params.file);
  if (params.subject) form.append('subject', params.subject);
  form.append('is_sensitive', String(Boolean(params.isSensitive)));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Upload timed out', 'TimeoutError')), 60000);
  try {
    const res = await fetch(`${apiBase}/ai/documents/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
      signal: controller.signal,
    });
    if (res.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { path: '/ai/documents/upload' } }));
      throw new Error('Session expired. Please sign in again.');
    }
    const text = await res.text().catch(() => '');
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { error: text || `HTTP ${res.status}` };
    }
    if (!res.ok) {
      const detail = data?.detail as Record<string, unknown> | string | undefined;
      const detailMsg = typeof detail === 'object' ? (detail?.error as string | undefined) : detail;
      throw new Error(detailMsg || (typeof data?.error === 'string' ? data.error : 'Failed to upload document.'));
    }
    return data as { ok: boolean; duplicate: boolean; document: AIDocumentMeta };
  } finally {
    clearTimeout(timer);
  }
}

export const deleteAiDocument = (id: string) => apiDelete<{ ok: boolean }>(`/ai/documents/${id}`);

export interface QuizSubmitAttempt {
  attempt_id: string;
  quiz_id: string;
  subject?: string;
  objective_correct: number;
  objective_total: number;
  score_pct: number | null;
  submitted_at?: string;
  topic_breakdown: Array<{ topic: string; correct: number; total: number; accuracy_pct: number | null }>;
  results: Array<{
    question_id: string;
    question: string;
    question_type: string;
    topic: string;
    user_answer: string;
    correct_answer: string;
    is_correct: boolean | null;
    advisory_feedback?: string;
    explanation: string;
  }>;
  disclaimer: string;
}

export const generateAiQuiz = (
  payload: {
    subject: string;
    topic?: string;
    document_ids?: string[];
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Mixed';
    question_count: 5 | 10 | 15 | 20;
    question_type: 'multiple_choice' | 'true_false' | 'short_answer' | 'viva';
    language: 'english' | 'hindi' | 'hinglish';
    timed_minutes?: number;
  },
  signal?: AbortSignal
) => apiPost<{ ok: boolean; quiz: AIQuizPayload }>('/ai/quizzes/generate', payload, { signal, timeoutMs: 80000 });

export const submitAiQuiz = (quiz_id: string, answers: Record<string, string>, signal?: AbortSignal) =>
  apiPost<{
    ok: boolean;
    attempt: QuizSubmitAttempt;
  }>('/ai/quizzes/submit', { quiz_id, answers }, { signal, timeoutMs: 30000 });

export const getAiQuizHistory = (signal?: AbortSignal) =>
  apiGet<{ quizzes: AIQuizPayload[]; attempts: QuizSubmitAttempt[] }>('/ai/quizzes/history', { signal });

export const generateAiStudyPlan = (
  payload: {
    subjects: string[];
    exam_dates?: Record<string, string>;
    daily_study_hours: number;
    preferred_slot: 'morning' | 'afternoon' | 'evening' | 'night';
    plan_horizon: 'daily' | '7_day' | '14_day' | '30_day' | 'exam_focused';
    confidence_levels?: Record<string, 'low' | 'medium' | 'high'>;
    weak_topics?: string[];
  },
  signal?: AbortSignal
) => apiPost<{ ok: boolean; plan: AIStudyPlanPayload }>('/ai/study-plans/generate', payload, { signal, timeoutMs: 45000 });

export const listAiStudyPlans = (signal?: AbortSignal) =>
  apiGet<{ plans: AIStudyPlanPayload[] }>('/ai/study-plans', { signal });

export const toggleAiStudyTask = (planId: string, taskId: string, completed: boolean) =>
  apiPatch<{ ok: boolean; plan: AIStudyPlanPayload }>(`/ai/study-plans/${planId}/tasks/${taskId}`, { completed });

export const runAiEvaluation = (topK = 5) =>
  apiPost<{ ok: boolean; evaluation: Record<string, unknown> }>(`/ai/analytics/evaluation?top_k=${topK}`, undefined, { timeoutMs: 65000 });

export const getDemoDatasetSummary = (signal?: AbortSignal) =>
  apiGet<Record<string, unknown>>('/ai/analytics/demo-summary', { signal });
