import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Pin,
  PinOff,
  Trash2,
  Edit3,
  Check,
  X,
  Send,
  Square,
  Upload,
  FileText,
  Copy,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  BookOpen,
  Calendar,
  Award,
  FlaskConical,
  Menu,
  AlertTriangle,
  WifiOff,
  Paperclip,
  Loader2,
  ShieldAlert,
  Languages,
  SlidersHorizontal,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { SafeMarkdown } from '@/components/ai/SafeMarkdown';
import { ResultCards } from '@/components/ai/ResultCards';
import {
  AIChatResponse,
  AIConversationSummary,
  AIDocumentMeta,
  AIHealthStatus,
  AIQuizPayload,
  AIStudyPlanPayload,
  CitationItem,
  QuizSubmitAttempt,
  StructuredCard,
  clearAiConversations,
  deleteAiConversation,
  deleteAiDocument,
  generateAiQuiz,
  generateAiStudyPlan,
  getAiConversation,
  getAiHealth,
  getAiQuizHistory,
  getDemoDatasetSummary,
  listAiConversations,
  listAiDocuments,
  listAiStudyPlans,
  runAiEvaluation,
  sendAiChat,
  streamAiChat,
  submitAiFeedback,
  updateAiConversation,
  uploadAiDocument,
} from '@/lib/aiApi';
import { ApiError } from '@/lib/api';

function formatActionableAiError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.code === 'AI_SERVICE_UNAVAILABLE') {
      return 'Python FastAPI AI service is offline or timed out. Verify `npm run dev:all` is running on port 8000 and retry.';
    }
    if (err.code === 'AI_SERVICE_AUTH_MISMATCH') {
      return 'Internal secret mismatch between Express and FastAPI (`AI_SERVICE_SECRET`).';
    }
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return 'External Gemini API key is not configured. Add `GEMINI_API_KEY` or use Local Hybrid RAG notes.';
    }
    if (err.code === 'QUOTA_EXHAUSTED') {
      return 'Upasthiti AI has temporarily reached its usage limit. Please try again later.';
    }
    if (err.code === 'NO_RELEVANT_DOCUMENTS') {
      return err.message;
    }
    if (err.isTimeout || err.errorKind === 'TIMEOUT') {
      return 'Quiz generation timed out while loading retrieval or AI models. Your settings were kept — click Retry.';
    }
    if (err.isUnauthorized) {
      return 'Your session expired. Please sign in again.';
    }
    if (err.errorKind === 'NETWORK_REFUSED') {
      return 'Express backend server is unreachable or restarting. Verify port 5000 is running and retry.';
    }
    if (err.errorKind === 'SERVICE_UNAVAILABLE') {
      return 'Service temporarily unavailable while connecting Express and FastAPI. Click Retry in a moment.';
    }
    return err.message || fallback;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

interface LocalMessage {
  message_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  intent?: string;
  source_kind?: AIChatResponse['source_kind'];
  data_mode?: AIChatResponse['data_mode'];
  provider_used?: string;
  model_used?: string;
  latency_ms?: number;
  tools_invoked?: string[];
  citations?: CitationItem[];
  structured_cards?: StructuredCard[];
  warning?: string | null;
  feedback?: 'helpful' | 'not_helpful';
  saved?: boolean;
}

interface SavedNote {
  id: string;
  content: string;
  savedAt: string;
}

interface BenchmarkMethodMetrics {
  mrr: number;
  top1_citation_accuracy: number;
  avg_retrieval_latency_ms: number;
  evaluated_queries: number;
  [metricKey: string]: number;
}

interface EvaluationResult {
  top_k: number;
  total_evaluation_questions: number;
  splits: Record<string, number>;
  embedding_model: string;
  retrieval_comparison: Record<string, BenchmarkMethodMetrics>;
  intent_classification_accuracy: number;
  attendance_calculation_accuracy: number;
  unanswerable_abstention_rate: number;
  avg_rag_pipeline_latency_ms: number;
  not_evaluated_metrics: string[];
  is_synthetic_dataset: boolean;
}

const SOURCE_LABELS: Record<NonNullable<LocalMessage['source_kind']>, string> = {
  academic_record: 'Official Academic Record',
  document_grounded: 'Document-Grounded',
  mathematical_simulation: 'Mathematical Simulation',
  synthetic_demo: 'Synthetic Demo Data',
  general_ai: 'General AI Explanation',
};

const PROMPT_CARDS = [
  {
    title: 'Analyze My Attendance',
    description: 'Check current percentage, minimum threshold safety & missable classes.',
    prompt:
      'Analyze my current attendance, show subject-wise percentage, and tell me how many classes I can miss safely.',
    targetTab: 'chat' as const,
  },
  {
    title: 'Chat With My Notes',
    description: 'Search indexed academic notes using Hybrid FAISS + BM25 citations.',
    prompt: 'Explain Deadlock conditions and how Banker algorithm prevents deadlock with citations.',
    targetTab: 'chat' as const,
  },
  {
    title: 'Generate a Practice Quiz',
    description: 'Build MCQs, True/False or Viva questions from your subjects or PDFs.',
    prompt: '',
    targetTab: 'quiz' as const,
  },
  {
    title: 'Create a Study Plan',
    description: 'Schedule non-overlapping revision blocks around exams and confidence.',
    prompt: '',
    targetTab: 'planner' as const,
  },
  {
    title: 'Check My Upcoming Classes',
    description: 'Inspect today’s schedule, next lecture room and tomorrow’s classes.',
    prompt: 'What is my next class and what lectures do I have tomorrow?',
    targetTab: 'chat' as const,
  },
  {
    title: 'Summarize My Academic Week',
    description: 'Combine attendance, pending assignments, exams & weak subjects.',
    prompt: 'Give me a summary of my academic week, pending assignments, and upcoming exams.',
    targetTab: 'chat' as const,
  },
];

function getStreamingStatusLabel(prompt: string, hasSelectedDocs: boolean): string {
  const ql = prompt.trim().toLowerCase();
  if (/^(hi+|hello+|hey+|namaste|good\s*(morning|afternoon|evening)|thanks?|thank\s*you|bye+|who are you)[!.,\s]*$/.test(ql)) {
    return 'Preparing instant response...';
  }
  if (!/\b(attendance|class|lecture|timetable|exam|quiz|notes)\b/.test(ql) && (/[\d+\-*/^%]/.test(ql) || /\b(percent|sqrt|square root)\b/.test(ql))) {
    return 'Evaluating calculation...';
  }
  if (/\b(attendance|miss|bunk|chutti)\b/.test(ql)) {
    return 'Calculating attendance...';
  }
  if (/\b(timetable|schedule|routine|next class|next lecture|upcoming class)\b/.test(ql)) {
    return 'Checking schedule...';
  }
  if (/\b(assignment|deadline|exam|submission)\b/.test(ql)) {
    return 'Checking coursework...';
  }
  if (/\b(quiz|mcq|viva)\b/.test(ql)) {
    return 'Preparing your quiz...';
  }
  if (hasSelectedDocs || /\b(note|notes|document|pdf|summarize|deadlock|fcfs|sstf|normalization|acid)\b/.test(ql)) {
    return 'Searching your notes...';
  }
  return 'Generating explanation...';
}

interface ChatMessageRowProps {
  m: LocalMessage;
  onEditResend: (text: string) => void;
  onCopy: (text: string) => void;
  onRegenerate: (messageId: string) => void;
  onSaveNote: (m: LocalMessage) => void;
  onFeedback: (m: LocalMessage, rating: 'helpful' | 'not_helpful') => void;
  onSelectCitation: (c: CitationItem) => void;
}

const ChatMessageRow = React.memo<ChatMessageRowProps>(({
  m,
  onEditResend,
  onCopy,
  onRegenerate,
  onSaveNote,
  onFeedback,
  onSelectCitation,
}) => (
  <div
    className={cn(
      'flex flex-col gap-2',
      m.role === 'user' ? 'items-end' : 'items-start'
    )}
  >
    {m.role === 'user' ? (
      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary text-primary-foreground px-4 py-2.5 text-sm shadow-xs">
        <div className="whitespace-pre-wrap break-words">{m.content}</div>
        <div className="mt-1.5 flex items-center justify-end gap-2 opacity-80 text-[10px]">
          <button
            type="button"
            onClick={() => onEditResend(m.content)}
            className="hover:underline flex items-center gap-1"
          >
            <Edit3 className="h-3 w-3" /> Edit & resend
          </button>
          <button
            type="button"
            onClick={() => onCopy(m.content)}
            className="hover:underline"
          >
            Copy
          </button>
        </div>
      </div>
    ) : (
      <div className="w-full space-y-3">
        <div className="rounded-2xl rounded-tl-sm border border-border bg-card p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {m.source_kind && (
                <Badge variant="secondary" className="text-[10px]">
                  {SOURCE_LABELS[m.source_kind]}
                </Badge>
              )}
              {m.intent && (
                <Badge variant="outline" className="text-[10px] font-mono">
                  {m.intent}
                </Badge>
              )}
              {m.data_mode === 'synthetic_demo' && (
                <Badge variant="outline" className="text-[10px]">
                  Synthetic Demo
                </Badge>
              )}
            </div>
            {typeof m.latency_ms === 'number' && (
              <span className="font-mono text-muted-foreground text-[10px]">
                {m.latency_ms} ms
              </span>
            )}
          </div>

          {m.warning && (
            <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{m.warning}</span>
            </div>
          )}

          <SafeMarkdown content={m.content} />

          {m.citations && m.citations.length > 0 && (
            <div className="pt-2 border-t border-border/60 space-y-1.5">
              <div className="text-[11px] font-semibold text-muted-foreground">
                Verified Sources
              </div>
              <div className="flex flex-wrap gap-2">
                {m.citations.map((c) => (
                  <button
                    key={`${c.chunk_id}-${c.index}`}
                    type="button"
                    onClick={() => onSelectCitation(c)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-primary/25 bg-primary/5 hover:bg-primary/10 text-xs text-primary transition-colors"
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span className="font-medium">
                      [{c.index}] {c.filename}{c.page ? `, Page ${c.page}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1"
                onClick={() => onCopy(m.content)}
              >
                <Copy className="h-3 w-3" /> Copy
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1"
                onClick={() => onRegenerate(m.message_id)}
              >
                <RefreshCw className="h-3 w-3" /> Regenerate
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={cn('h-7 px-2 text-xs gap-1', m.saved && 'text-primary')}
                onClick={() => onSaveNote(m)}
              >
                <Bookmark className="h-3 w-3" /> {m.saved ? 'Saved' : 'Save'}
              </Button>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className={cn('h-7 w-7', m.feedback === 'helpful' && 'text-emerald-600')}
                onClick={() => onFeedback(m, 'helpful')}
                aria-label="Helpful response"
              >
                <ThumbsUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className={cn('h-7 w-7', m.feedback === 'not_helpful' && 'text-rose-600')}
                onClick={() => onFeedback(m, 'not_helpful')}
                aria-label="Not helpful response"
              >
                <ThumbsDown className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {m.structured_cards && m.structured_cards.length > 0 && (
          <ResultCards
            cards={m.structured_cards}
            onOpenCitation={onSelectCitation}
          />
        )}
      </div>
    )}
  </div>
));
ChatMessageRow.displayName = 'ChatMessageRow';

const DEFAULT_SUBJECTS = [
  'Operating Systems',
  'Database Management Systems',
  'Machine Learning',
  'Computer Networks',
  'Data Structures and Algorithms',
  'Object-Oriented Programming',
];

export default function UpasthitiAI() {
  const { user } = useAuth();
  const firstName = useMemo(() => {
    const raw = user?.name?.trim();
    if (!raw) return 'Student';
    return raw.split(/\s+/)[0];
  }, [user?.name]);

  const isPrivilegedDemo = user?.role === 'teacher' || user?.role === 'admin';

  const [activeTab, setActiveTab] = useState<'chat' | 'documents' | 'quiz' | 'planner' | 'lab'>('chat');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [health, setHealth] = useState<AIHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<AIConversationSummary[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');

  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [documents, setDocuments] = useState<AIDocumentMeta[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [uploadSubject, setUploadSubject] = useState('Operating Systems');
  const [uploadSensitive, setUploadSensitive] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [composerText, setComposerText] = useState('');
  const [language, setLanguage] = useState<'auto' | 'english' | 'hindi' | 'hinglish'>('auto');
  const [responseStyle, setResponseStyle] = useState<
    'simple' | 'detailed' | 'exam' | 'interview' | 'short_notes' | 'step_by_step' | 'viva'
  >('detailed');
  const [retrievalMode, setRetrievalMode] = useState<'hybrid' | 'semantic' | 'keyword'>('hybrid');
  const [useSyntheticDemo, setUseSyntheticDemo] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('Generating response...');
  const sendingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);
  const [savedNotes, setSavedNotes] = useState<SavedNote[]>(() => {
    try {
      const raw = localStorage.getItem('upasthiti_ai_saved_notes');
      return raw ? (JSON.parse(raw) as SavedNote[]) : [];
    } catch {
      return [];
    }
  });
  const [showSavedNotesDialog, setShowSavedNotesDialog] = useState(false);

  // Quiz Studio State
  const [quizSubject, setQuizSubject] = useState('Operating Systems');
  const [quizTopic, setQuizTopic] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced' | 'Mixed'>('Intermediate');
  const [quizCount, setQuizCount] = useState<5 | 10 | 15 | 20>(5);
  const [quizType, setQuizType] = useState<'multiple_choice' | 'true_false' | 'short_answer' | 'viva'>('multiple_choice');
  const [quizLanguage, setQuizLanguage] = useState<'english' | 'hindi' | 'hinglish'>('english');
  const [quizTimed, setQuizTimed] = useState<string>('');
  const [quizDocIds, setQuizDocIds] = useState<string[]>([]);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<AIQuizPayload | null>(null);
  const [quizHistory, setQuizHistory] = useState<AIQuizPayload[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizSubmitAttempt[]>([]);
  const quizInFlightRef = useRef(false);
  const quizAbortRef = useRef<AbortController | null>(null);

  // Study Planner Studio State
  const [planSubjects, setPlanSubjects] = useState<string[]>(['Operating Systems', 'Database Management Systems']);
  const [planHorizon, setPlanHorizon] = useState<'daily' | '7_day' | '14_day' | '30_day' | 'exam_focused'>('7_day');
  const [planDailyHours, setPlanDailyHours] = useState<number>(3);
  const [planSlot, setPlanSlot] = useState<'morning' | 'afternoon' | 'evening' | 'night'>('evening');
  const [planWeakTopics, setPlanWeakTopics] = useState('Deadlock, Normalization');
  const [planConfidence, setPlanConfidence] = useState<Record<string, 'low' | 'medium' | 'high'>>({
    'Operating Systems': 'low',
    'Database Management Systems': 'medium',
  });
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [studyPlans, setStudyPlans] = useState<AIStudyPlanPayload[]>([]);
  const [activePlan, setActivePlan] = useState<AIStudyPlanPayload | null>(null);

  // AI Lab & Evaluation State
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [runningEval, setRunningEval] = useState(false);
  const [demoSummary, setDemoSummary] = useState<Record<string, unknown> | null>(null);

  const loadBootstrap = useCallback(async (signal?: AbortSignal) => {
    setLoadingConvs(true);
    setLoadingDocs(true);

    try {
      const h = await getAiHealth(signal);
      if (signal?.aborted) return;
      setHealth(h);
      setHealthError(h.ok ? null : h.error || 'Upasthiti AI is temporarily unavailable. Please retry in a moment.');
    } catch {
      if (signal?.aborted) return;
      setHealth(null);
      setHealthError('Upasthiti AI is temporarily unavailable. Please retry in a moment.');
    }

    try {
      const [convRes, docRes, quizRes, planRes, summaryRes] = await Promise.allSettled([
        listAiConversations('', signal),
        listAiDocuments(signal),
        getAiQuizHistory(signal),
        listAiStudyPlans(signal),
        getDemoDatasetSummary(signal),
      ]);
      if (signal?.aborted) return;

      if (convRes.status === 'fulfilled') setConversations(convRes.value.conversations || []);
      if (docRes.status === 'fulfilled') setDocuments(docRes.value.documents || []);
      if (quizRes.status === 'fulfilled') {
        const list = quizRes.value.quizzes || [];
        setQuizHistory(list);
        setQuizAttempts(quizRes.value.attempts || []);
        if (list.length > 0) setActiveQuiz((prev) => prev ?? list[0]);
      }
      if (planRes.status === 'fulfilled') {
        const list = planRes.value.plans || [];
        setStudyPlans(list);
        if (list.length > 0) setActivePlan((prev) => prev ?? list[0]);
      }
      if (summaryRes.status === 'fulfilled' && summaryRes.value) {
        setDemoSummary(summaryRes.value);
      }
    } finally {
      if (!signal?.aborted) {
        setLoadingConvs(false);
        setLoadingDocs(false);
      }
    }
  }, []);

  const didMountSearchRef = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void loadBootstrap(controller.signal);
    return () => {
      controller.abort();
      abortControllerRef.current?.abort();
      quizAbortRef.current?.abort();
    };
  }, [loadBootstrap]);

  useEffect(() => {
    if (!didMountSearchRef.current) {
      didMountSearchRef.current = true;
      return;
    }
    const t = setTimeout(() => {
      listAiConversations(convSearch)
        .then((res) => setConversations(res.conversations || []))
        .catch(() => undefined);
    }, 220);
    return () => clearTimeout(t);
  }, [convSearch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleOpenConversation = async (convId: string) => {
    setActiveConvId(convId);
    setActiveTab('chat');
    setMobileDrawerOpen(false);
    setLoadingMessages(true);
    try {
      const res = await getAiConversation(convId);
      const loaded = (res.conversation.messages || []).map((m) => ({
        message_id: m.message_id,
        role: m.role,
        content: m.content,
        created_at: m.created_at,
        intent: m.intent,
        source_kind: m.source_kind,
        citations: m.citations || [],
        structured_cards: m.structured_cards || [],
        tools_invoked: m.tools_invoked || [],
      }));
      setMessages(loaded);
    } catch (err) {
      toast({
        title: 'Unable to load conversation',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleNewConversation = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setStreamingText('');
    setActiveConvId(null);
    setMessages([]);
    setActiveTab('chat');
    setMobileDrawerOpen(false);
  };

  const handlePinConversation = async (conv: AIConversationSummary) => {
    try {
      await updateAiConversation(conv.conversation_id, { pinned: !conv.pinned });
      setConversations((prev) =>
        prev.map((c) => (c.conversation_id === conv.conversation_id ? { ...c, pinned: !conv.pinned } : c))
      );
    } catch {
      toast({ title: 'Could not update pin state', variant: 'destructive' });
    }
  };

  const handleRenameConversation = async (convId: string) => {
    const title = editingConvTitle.trim();
    if (!title) {
      setEditingConvId(null);
      return;
    }
    try {
      await updateAiConversation(convId, { title });
      setConversations((prev) => prev.map((c) => (c.conversation_id === convId ? { ...c, title } : c)));
    } catch {
      toast({ title: 'Could not rename conversation', variant: 'destructive' });
    } finally {
      setEditingConvId(null);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await deleteAiConversation(convId);
      setConversations((prev) => prev.filter((c) => c.conversation_id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch {
      toast({ title: 'Could not delete conversation', variant: 'destructive' });
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearAiConversations();
      setConversations([]);
      setActiveConvId(null);
      setMessages([]);
      toast({ title: 'Chat history cleared' });
    } catch {
      toast({ title: 'Failed to clear history', variant: 'destructive' });
    }
  };

  const handleSendMessage = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? composerText).trim();
    if (!text || isStreaming || sendingRef.current) return;

    sendingRef.current = true;
    if (!overridePrompt) setComposerText('');
    setActiveTab('chat');

    const tempUserMsg: LocalMessage = {
      message_id: `temp-u-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingStatus(getStreamingStatusLabel(text, selectedDocIds.length > 0));
    setIsStreaming(true);
    setStreamingText('');

    const prevConvId = activeConvId;
    const payload = {
      message: text,
      conversation_id: prevConvId,
      document_ids: selectedDocIds,
      language,
      response_style: responseStyle,
      retrieval_mode: isPrivilegedDemo ? retrievalMode : 'hybrid',
      use_synthetic_demo: useSyntheticDemo,
    };

    try {
      let response: AIChatResponse;
      try {
        response = await streamAiChat(
          payload,
          (delta) => setStreamingText((prev) => prev + delta),
          controller.signal
        );
      } catch (streamErr) {
        if (controller.signal.aborted) throw streamErr;
        response = await sendAiChat(payload, controller.signal);
      }

      setActiveConvId(response.conversation_id);
      const assistantMsg: LocalMessage = {
        message_id: response.message_id,
        role: 'assistant',
        content: response.answer_markdown,
        created_at: new Date().toISOString(),
        intent: response.intent,
        source_kind: response.source_kind,
        data_mode: response.data_mode,
        provider_used: response.provider_used,
        model_used: response.model_used,
        latency_ms: response.latency_ms,
        tools_invoked: response.tools_invoked,
        citations: response.citations,
        structured_cards: response.structured_cards,
        warning: response.warning,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      // Only fetch conversation list on newly created conversation; otherwise update timestamp locally
      if (!prevConvId && !convSearch.trim()) {
        const cleanTitle = text.length > 56 ? `${text.slice(0, 56)}...` : text;
        const nowIso = new Date().toISOString();
        setConversations((prev) => [
          { conversation_id: response.conversation_id, title: cleanTitle, pinned: false, created_at: nowIso, updated_at: nowIso },
          ...prev.filter((c) => c.conversation_id !== response.conversation_id),
        ]);
      } else if (prevConvId) {
        const nowIso = new Date().toISOString();
        setConversations((prev) =>
          prev.map((c) => (c.conversation_id === prevConvId ? { ...c, updated_at: nowIso } : c))
        );
      }
    } catch (err) {
      if (controller.signal.aborted) {
        toast({ title: 'Generation stopped' });
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to complete AI request.';
        setMessages((prev) => [
          ...prev,
          {
            message_id: `err-${Date.now()}`,
            role: 'assistant',
            content: msg,
            created_at: new Date().toISOString(),
            source_kind: 'general_ai',
            warning: 'Connection or service issue encountered. Attendance/timetable tools remain available when backend is running.',
          },
        ]);
      }
    } finally {
      sendingRef.current = false;
      setIsStreaming(false);
      setStreamingText('');
      abortControllerRef.current = null;
    }
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleFeedback = async (msg: LocalMessage, rating: 'helpful' | 'not_helpful') => {
    if (!activeConvId) return;
    try {
      await submitAiFeedback({
        conversation_id: activeConvId,
        message_id: msg.message_id,
        rating,
      });
      setMessages((prev) =>
        prev.map((m) => (m.message_id === msg.message_id ? { ...m, feedback: rating } : m))
      );
      toast({ title: rating === 'helpful' ? 'Marked helpful' : 'Feedback recorded' });
    } catch {
      toast({ title: 'Could not save feedback', variant: 'destructive' });
    }
  };

  const handleSaveNote = (msg: LocalMessage) => {
    const next: SavedNote[] = [
      { id: msg.message_id, content: msg.content, savedAt: new Date().toISOString() },
      ...savedNotes.filter((n) => n.id !== msg.message_id),
    ].slice(0, 30);
    setSavedNotes(next);
    try {
      localStorage.setItem('upasthiti_ai_saved_notes', JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    setMessages((prev) =>
      prev.map((m) => (m.message_id === msg.message_id ? { ...m, saved: true } : m))
    );
    toast({ title: 'Response saved to local study notes' });
  };

  const handleUploadDocument = async (file: File | undefined) => {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const res = await uploadAiDocument({
        file,
        subject: uploadSubject,
        isSensitive: uploadSensitive,
      });
      toast({
        title: res.duplicate ? 'Document already indexed' : 'Document indexed into FAISS & BM25',
        description: `${res.document.filename} (${res.document.chunk_count} chunks)`,
      });
      const updated = await listAiDocuments();
      setDocuments(updated.documents || []);
      if (!selectedDocIds.includes(res.document.document_id)) {
        setSelectedDocIds((prev) => [...prev, res.document.document_id]);
      }
    } catch (err) {
      toast({
        title: 'Document upload failed',
        description: err instanceof Error ? err.message : 'Unsupported file or extraction error.',
        variant: 'destructive',
      });
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await deleteAiDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.document_id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
      setQuizDocIds((prev) => prev.filter((id) => id !== docId));
      toast({ title: 'Document and vector embeddings removed' });
    } catch {
      toast({ title: 'Could not delete document', variant: 'destructive' });
    }
  };

  const handleGenerateQuiz = async () => {
    if (quizInFlightRef.current) return;
    const trimmedTimer = quizTimed.trim();
    let parsedTimer: number | undefined;
    if (trimmedTimer) {
      const num = Number(trimmedTimer);
      if (!Number.isInteger(num) || num < 1 || num > 120) {
        const msg = 'Optional timer must be a whole number between 1 and 120 minutes.';
        setQuizError(msg);
        toast({ title: 'Invalid quiz configuration', description: msg, variant: 'destructive' });
        return;
      }
      parsedTimer = num;
    }

    quizInFlightRef.current = true;
    setGeneratingQuiz(true);
    setQuizError(null);
    const controller = new AbortController();
    quizAbortRef.current = controller;

    try {
      const res = await generateAiQuiz(
        {
          subject: quizSubject,
          topic: quizTopic.trim() || undefined,
          document_ids: quizDocIds,
          difficulty: quizDifficulty,
          question_count: quizCount,
          question_type: quizType,
          language: quizLanguage,
          timed_minutes: parsedTimer,
        },
        controller.signal
      );
      setActiveQuiz(res.quiz);
      setQuizHistory((prev) => [res.quiz, ...prev.filter((q) => q.quiz_id !== res.quiz.quiz_id)]);
      toast({ title: `Generated ${res.quiz.question_count} ${res.quiz.difficulty} questions` });
    } catch (err) {
      if (controller.signal.aborted) return;
      const friendly = formatActionableAiError(err, 'Unable to generate quiz right now.');
      setQuizError(friendly);
      toast({
        title: 'Quiz generation failed',
        description: friendly,
        variant: 'destructive',
      });
    } finally {
      quizInFlightRef.current = false;
      setGeneratingQuiz(false);
      if (quizAbortRef.current === controller) {
        quizAbortRef.current = null;
      }
    }
  };

  const handleGenerateStudyPlan = async () => {
    if (planSubjects.length === 0) {
      toast({ title: 'Select at least one subject', variant: 'destructive' });
      return;
    }
    setGeneratingPlan(true);
    try {
      const res = await generateAiStudyPlan({
        subjects: planSubjects,
        daily_study_hours: planDailyHours,
        preferred_slot: planSlot,
        plan_horizon: planHorizon,
        confidence_levels: planConfidence,
        weak_topics: planWeakTopics
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setActivePlan(res.plan);
      setStudyPlans((prev) => [res.plan, ...prev]);
      toast({ title: 'Study plan created without timetable conflicts' });
    } catch (err) {
      toast({
        title: 'Study plan error',
        description: err instanceof Error ? err.message : 'Could not build study plan.',
        variant: 'destructive',
      });
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleRunEvaluation = async () => {
    setRunningEval(true);
    try {
      const [evalRes, summaryRes] = await Promise.all([
        runAiEvaluation(5),
        getDemoDatasetSummary().catch(() => null),
      ]);
      setEvalResult(evalRes.evaluation as unknown as EvaluationResult);
      if (summaryRes) setDemoSummary(summaryRes);
      toast({ title: 'RAG & Academic Benchmark Completed' });
    } catch (err) {
      toast({
        title: 'Evaluation failed',
        description: err instanceof Error ? err.message : 'Unable to run benchmark.',
        variant: 'destructive',
      });
    } finally {
      setRunningEval(false);
    }
  };

  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.filename.toLowerCase().includes(q) ||
        (d.subject || '').toLowerCase().includes(q)
    );
  }, [documents, docSearch]);

  const sortedConversations = useMemo(() => {
    return [...conversations].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [conversations]);

  const evalChartData = useMemo(() => {
    if (!evalResult) return [];
    const k = evalResult.top_k;
    return Object.entries(evalResult.retrieval_comparison).map(([key, val]) => ({
      method: key.toUpperCase(),
      Precision: Math.round((Number(val[`precision_at_${k}`]) || 0) * 100),
      Recall: Math.round((Number(val[`recall_at_${k}`]) || 0) * 100),
      MRR: Math.round((Number(val.mrr) || 0) * 100),
      HitRate: Math.round((Number(val[`hit_rate_at_${k}`]) || 0) * 100),
    }));
  }, [evalResult]);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-border space-y-2.5">
        <Button onClick={handleNewConversation} className="w-full justify-start gap-2 font-semibold" size="sm">
          <Plus className="h-4 w-4" />
          New Conversation
        </Button>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
          <Input
            value={convSearch}
            onChange={(e) => setConvSearch(e.target.value)}
            placeholder="Search conversations..."
            className="pl-8 h-8 text-xs"
            aria-label="Search conversations"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        <div>
          <div className="px-2 py-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Conversations</span>
            {conversations.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="text-[10px] hover:text-destructive transition-colors"
              >
                Clear
              </button>
            )}
          </div>
          {loadingConvs ? (
            <div className="space-y-2 p-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : sortedConversations.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              No saved chats yet. Ask a question to begin.
            </p>
          ) : (
            <div className="space-y-1">
              {sortedConversations.map((c) => {
                const isActive = c.conversation_id === activeConvId && activeTab === 'chat';
                return (
                  <div
                    key={c.conversation_id}
                    className={cn(
                      'group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors',
                      isActive ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted/60 text-foreground'
                    )}
                  >
                    {editingConvId === c.conversation_id ? (
                      <div className="flex items-center gap-1 flex-1">
                        <Input
                          value={editingConvTitle}
                          onChange={(e) => setEditingConvTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameConversation(c.conversation_id);
                            if (e.key === 'Escape') setEditingConvId(null);
                          }}
                          className="h-6 text-xs px-1.5"
                          autoFocus
                        />
                        <button type="button" onClick={() => void handleRenameConversation(c.conversation_id)}>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleOpenConversation(c.conversation_id)}
                          className="flex-1 text-left truncate flex items-center gap-1.5"
                        >
                          {c.pinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                          <span className="truncate">{c.title}</span>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            aria-label="Pin conversation"
                            onClick={() => void handlePinConversation(c)}
                            className="p-1 hover:text-primary"
                          >
                            {c.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            aria-label="Rename conversation"
                            onClick={() => {
                              setEditingConvId(c.conversation_id);
                              setEditingConvTitle(c.title);
                            }}
                            className="p-1 hover:text-primary"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete conversation"
                            onClick={() => void handleDeleteConversation(c.conversation_id)}
                            className="p-1 hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-border pt-2 space-y-1">
          <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspaces
          </div>
          <Button
            variant={activeTab === 'documents' ? 'secondary' : 'ghost'}
            size="sm"
            className="w-full justify-between text-xs h-8"
            onClick={() => {
              setActiveTab('documents');
              setMobileDrawerOpen(false);
            }}
          >
            <span className="flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Uploaded Documents
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">{documents.length}</Badge>
          </Button>
          <Button
            variant={activeTab === 'quiz' ? 'secondary' : 'ghost'}
            size="sm"
            className="w-full justify-between text-xs h-8"
            onClick={() => {
              setActiveTab('quiz');
              setMobileDrawerOpen(false);
            }}
          >
            <span className="flex items-center gap-2">
              <Award className="h-3.5 w-3.5 text-primary" />
              Quiz History
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">{quizHistory.length}</Badge>
          </Button>
          <Button
            variant={activeTab === 'planner' ? 'secondary' : 'ghost'}
            size="sm"
            className="w-full justify-between text-xs h-8"
            onClick={() => {
              setActiveTab('planner');
              setMobileDrawerOpen(false);
            }}
          >
            <span className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              Saved Study Plans
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">{studyPlans.length}</Badge>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-between text-xs h-8"
            onClick={() => setShowSavedNotesDialog(true)}
          >
            <span className="flex items-center gap-2">
              <Bookmark className="h-3.5 w-3.5 text-primary" />
              Saved Responses
            </span>
            <Badge variant="outline" className="text-[10px] font-mono">{savedNotes.length}</Badge>
          </Button>
        </div>
      </div>

      <div className="p-3 border-t border-border bg-muted/30 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-medium text-foreground">Synthetic Demo Mode</span>
          <Checkbox
            checked={useSyntheticDemo}
            onCheckedChange={(v) => setUseSyntheticDemo(Boolean(v))}
            aria-label="Toggle synthetic demo mode"
          />
        </div>
        <p className="text-muted-foreground leading-snug">
          Isolated fictional Indian academic records (
          {(() => {
            const cnt = Number((demoSummary?.counts as Record<string, unknown> | undefined)?.students);
            return cnt > 0 ? cnt.toLocaleString() : '1,000';
          })()}{' '}
          students). Safe for free-tier testing.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] rounded-xl border border-border bg-card overflow-hidden shadow-xs">
      {/* Desktop Conversation & Workspace Panel */}
      <aside className="hidden lg:flex w-72 shrink-0 flex-col border-r border-border bg-card/60">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <SheetContent side="left" className="p-0 w-72">
          <SheetHeader className="sr-only">
            <SheetTitle>Upasthiti AI Navigation</SheetTitle>
          </SheetHeader>
          {renderSidebarContent()}
        </SheetContent>
      </Sheet>

      {/* Main AI Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 flex-wrap bg-muted/20">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden h-8 w-8"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversations menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold tracking-tight">Upasthiti AI</span>
                  <Badge variant="secondary" className="text-[10px] font-medium">
                    {useSyntheticDemo ? 'Synthetic Demo' : 'Live Context'}
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
              <TabsList className="h-8">
                <TabsTrigger value="chat" className="text-xs px-2.5 h-6">Chat</TabsTrigger>
                <TabsTrigger value="documents" className="text-xs px-2.5 h-6">Documents</TabsTrigger>
                <TabsTrigger value="quiz" className="text-xs px-2.5 h-6">Quiz Studio</TabsTrigger>
                <TabsTrigger value="planner" className="text-xs px-2.5 h-6">Study Planner</TabsTrigger>
                {isPrivilegedDemo && (
                  <TabsTrigger value="lab" className="text-xs px-2.5 h-6">AI Lab</TabsTrigger>
                )}
              </TabsList>
            </Tabs>

            {health?.ok ? (
              health.gemini_configured ? (
                <Badge variant="outline" className="text-[10px] font-mono hidden sm:inline-flex">
                  {health.model}
                </Badge>
              ) : health.features?.vector_index && health.features?.document_retrieval ? (
                <Badge variant="outline" className="text-[10px] font-mono hidden sm:inline-flex">
                  Local Hybrid RAG Active
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px] font-mono hidden sm:inline-flex">
                  RAG Retrieval Standby
                </Badge>
              )
            ) : (
              <Badge variant="destructive" className="text-[10px] gap-1">
                <WifiOff className="h-3 w-3" />
                AI Offline
              </Badge>
            )}
          </div>
        </div>

        {/* Service Connection Notice */}
        {healthError && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {healthError} (Existing Upasthiti attendance & timetable pages continue to work normally.)
            </span>
            <Button size="sm" variant="outline" className="h-7 text-[11px] shrink-0" onClick={() => void loadBootstrap()}>
              Retry Connection
            </Button>
          </div>
        )}

        {/* CHAT TAB */}
        {activeTab === 'chat' && (
          <>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {loadingMessages ? (
                <div className="space-y-4 max-w-3xl mx-auto">
                  <Skeleton className="h-12 w-2/3" />
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-20 w-4/5" />
                </div>
              ) : messages.length === 0 && !isStreaming ? (
                <div className="max-w-3xl mx-auto py-6 sm:py-10 space-y-6">
                  <div className="text-center space-y-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                      <Sparkles className="h-3.5 w-3.5" />
                      Source-Grounded Academic Copilot
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold font-heading text-foreground tracking-tight">
                      How can I help you today, {firstName}?
                    </h2>
                    <p className="text-sm text-muted-foreground max-w-xl mx-auto">
                      Ask about your attendance, schedule, study materials or upcoming exams.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {PROMPT_CARDS.map((card) => (
                      <button
                        key={card.title}
                        type="button"
                        onClick={() => {
                          if (card.targetTab !== 'chat') {
                            setActiveTab(card.targetTab);
                          } else {
                            void handleSendMessage(card.prompt);
                          }
                        }}
                        className="text-left p-4 rounded-xl border border-border bg-card hover:border-primary/40 hover:bg-primary/[0.03] transition-all group"
                      >
                        <div className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                          {card.title}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          {card.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="max-w-3xl mx-auto space-y-5">
                  {messages.map((m) => (
                    <ChatMessageRow
                      key={m.message_id}
                      m={m}
                      onEditResend={setComposerText}
                      onCopy={(txt) => {
                        void navigator.clipboard.writeText(txt);
                        toast({ title: 'Copied' });
                      }}
                      onRegenerate={(mid) => {
                        const idx = messages.findIndex((x) => x.message_id === mid);
                        const prevUser = [...messages.slice(0, idx)].reverse().find((x) => x.role === 'user');
                        if (prevUser) void handleSendMessage(prevUser.content);
                      }}
                      onSaveNote={handleSaveNote}
                      onFeedback={(msgItem, r) => void handleFeedback(msgItem, r)}
                      onSelectCitation={setActiveCitation}
                    />
                  ))}

                  {isStreaming && (
                    <div className="rounded-2xl rounded-tl-sm border border-primary/25 bg-card p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs text-primary font-medium">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>{streamingStatus}</span>
                      </div>
                      {streamingText && <SafeMarkdown content={streamingText} />}
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Sticky Bottom Composer */}
            <div className="p-3 sm:p-4 border-t border-border bg-card/95 backdrop-blur-xs space-y-2.5">
              <div className="max-w-3xl mx-auto space-y-2">
                {selectedDocIds.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="text-muted-foreground">Scoped notes:</span>
                    {selectedDocIds.map((id) => {
                      const doc = documents.find((d) => d.document_id === id);
                      if (!doc) return null;
                      return (
                        <Badge key={id} variant="secondary" className="gap-1 text-[11px]">
                          <FileText className="h-3 w-3" />
                          <span className="max-w-[140px] truncate">{doc.filename}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedDocIds((prev) => prev.filter((x) => x !== id))}
                            aria-label={`Remove ${doc.filename}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <Languages className="h-3.5 w-3.5 text-muted-foreground" />
                    <Select value={language} onValueChange={(v) => setLanguage(v as typeof language)}>
                      <SelectTrigger className="h-7 w-[110px] text-xs" aria-label="Language selector">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto Lang</SelectItem>
                        <SelectItem value="english">English</SelectItem>
                        <SelectItem value="hindi">Hindi</SelectItem>
                        <SelectItem value="hinglish">Hinglish</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                    <Select value={responseStyle} onValueChange={(v) => setResponseStyle(v as typeof responseStyle)}>
                      <SelectTrigger className="h-7 w-[135px] text-xs" aria-label="Response style selector">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="simple">Simple</SelectItem>
                        <SelectItem value="detailed">Detailed</SelectItem>
                        <SelectItem value="exam">Exam-Oriented</SelectItem>
                        <SelectItem value="interview">Interview Prep</SelectItem>
                        <SelectItem value="short_notes">Short Notes</SelectItem>
                        <SelectItem value="step_by_step">Step-by-Step</SelectItem>
                        <SelectItem value="viva">Viva Prep</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {isPrivilegedDemo && (
                    <Select value={retrievalMode} onValueChange={(v) => setRetrievalMode(v as typeof retrievalMode)}>
                      <SelectTrigger className="h-7 w-[110px] text-xs" aria-label="Retrieval mode">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hybrid">Hybrid RAG</SelectItem>
                        <SelectItem value="semantic">Semantic</SelectItem>
                        <SelectItem value="keyword">BM25 Keyword</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1 ml-auto"
                    onClick={() => setActiveTab('documents')}
                  >
                    <Paperclip className="h-3 w-3" />
                    Select Notes ({selectedDocIds.length})
                  </Button>
                </div>

                <div className="flex items-end gap-2">
                  <Textarea
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder="Ask about your attendance, classes, notes, or write in Hinglish..."
                    className="min-h-[44px] max-h-36 resize-none text-sm"
                    rows={1}
                    aria-label="Ask Upasthiti AI"
                  />
                  {isStreaming ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      onClick={handleStopGeneration}
                      aria-label="Stop generation"
                    >
                      <Square className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      disabled={!composerText.trim()}
                      onClick={() => void handleSendMessage()}
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* DOCUMENTS TAB */}
        {activeTab === 'documents' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            <div className="max-w-4xl mx-auto space-y-6">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Upload className="h-4 w-4 text-primary" />
                    Upload Academic Study Material
                  </CardTitle>
                  <CardDescription>
                    Supports PDF, DOCX, TXT, and Markdown up to 10 MB. Indexed locally with SentenceTransformer + FAISS + BM25.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div className="space-y-1.5">
                      <Label htmlFor="doc-subject">Subject</Label>
                      <Select value={uploadSubject} onValueChange={setUploadSubject}>
                        <SelectTrigger id="doc-subject">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DEFAULT_SUBJECTS.map((s) => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center gap-2 h-10">
                      <Checkbox
                        id="doc-sensitive"
                        checked={uploadSensitive}
                        onCheckedChange={(v) => setUploadSensitive(Boolean(v))}
                      />
                      <Label htmlFor="doc-sensitive" className="text-xs cursor-pointer flex items-center gap-1">
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                        Keep strictly local (no Gemini transfer)
                      </Label>
                    </div>
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.txt,.docx,.md"
                        className="hidden"
                        onChange={(e) => void handleUploadDocument(e.target.files?.[0])}
                      />
                      <Button
                        type="button"
                        disabled={uploadingDoc}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full gap-2"
                      >
                        {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {uploadingDoc ? 'Extracting & Embedding...' : 'Choose Document'}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-semibold">
                  Indexed Academic Corpus ({filteredDocuments.length})
                </h3>
                <Input
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Filter by filename or subject..."
                  className="max-w-xs h-8 text-xs"
                />
              </div>

              {loadingDocs ? (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : filteredDocuments.length === 0 ? (
                <Card className="p-6 text-center text-sm text-muted-foreground">
                  No documents match your filter. Upload a PDF, DOCX, TXT, or Markdown file above.
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredDocuments.map((doc) => {
                    const selected = selectedDocIds.includes(doc.document_id);
                    return (
                      <Card
                        key={doc.document_id}
                        className={cn(
                          'transition-colors',
                          selected ? 'border-primary/50 bg-primary/[0.03]' : ''
                        )}
                      >
                        <CardContent className="p-4 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <Checkbox
                              checked={selected}
                              onCheckedChange={(checked) =>
                                setSelectedDocIds((prev) =>
                                  checked
                                    ? [...prev, doc.document_id]
                                    : prev.filter((id) => id !== doc.document_id)
                                )
                              }
                              aria-label={`Select ${doc.filename}`}
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="font-semibold text-sm truncate">{doc.filename}</div>
                              <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-muted-foreground">
                                {doc.subject && <Badge variant="outline" className="text-[10px]">{doc.subject}</Badge>}
                                <span className="font-mono">{doc.chunk_count} chunks</span>
                                {doc.page_count && <span className="font-mono">• {doc.page_count} pages</span>}
                                {doc.is_synthetic_demo && <Badge variant="secondary" className="text-[10px]">Sample</Badge>}
                                {doc.is_sensitive && <Badge variant="destructive" className="text-[10px]">Local Only</Badge>}
                              </div>
                            </div>
                          </div>
                          {!doc.is_synthetic_demo && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                              onClick={() => void handleDeleteDoc(doc.document_id)}
                              aria-label={`Delete ${doc.filename}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* QUIZ STUDIO TAB */}
        {activeTab === 'quiz' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-4xl mx-auto space-y-6">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" />
                    Practice Quiz Generator
                  </CardTitle>
                  <CardDescription>
                    Generates schema-validated practice quizzes grounded in your subject notes. Practice scores never alter official grades.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="quiz-subject">Subject</Label>
                    <Select value={quizSubject} onValueChange={setQuizSubject}>
                      <SelectTrigger id="quiz-subject"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DEFAULT_SUBJECTS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quiz-topic">Topic (optional)</Label>
                    <Input
                      id="quiz-topic"
                      value={quizTopic}
                      onChange={(e) => setQuizTopic(e.target.value)}
                      placeholder="e.g. Deadlock, B-Trees"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quiz-diff">Difficulty</Label>
                    <Select value={quizDifficulty} onValueChange={(v) => setQuizDifficulty(v as typeof quizDifficulty)}>
                      <SelectTrigger id="quiz-diff"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Beginner">Beginner</SelectItem>
                        <SelectItem value="Intermediate">Intermediate</SelectItem>
                        <SelectItem value="Advanced">Advanced</SelectItem>
                        <SelectItem value="Mixed">Mixed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quiz-type">Question Type</Label>
                    <Select value={quizType} onValueChange={(v) => setQuizType(v as typeof quizType)}>
                      <SelectTrigger id="quiz-type"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="multiple_choice">Multiple Choice</SelectItem>
                        <SelectItem value="true_false">True or False</SelectItem>
                        <SelectItem value="short_answer">Short Answer</SelectItem>
                        <SelectItem value="viva">Viva Questions</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quiz-count">Number of Questions</Label>
                    <Select value={String(quizCount)} onValueChange={(v) => setQuizCount(Number(v) as 5 | 10 | 15 | 20)}>
                      <SelectTrigger id="quiz-count"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="5">5 Questions</SelectItem>
                        <SelectItem value="10">10 Questions</SelectItem>
                        <SelectItem value="15">15 Questions</SelectItem>
                        <SelectItem value="20">20 Questions</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quiz-lang">Language & Optional Timer (mins)</Label>
                    <div className="flex gap-2">
                      <Select value={quizLanguage} onValueChange={(v) => setQuizLanguage(v as typeof quizLanguage)}>
                        <SelectTrigger id="quiz-lang"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="english">English</SelectItem>
                          <SelectItem value="hindi">Hindi</SelectItem>
                          <SelectItem value="hinglish">Hinglish</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        value={quizTimed}
                        onChange={(e) => setQuizTimed(e.target.value)}
                        type="number"
                        min={1}
                        max={60}
                        placeholder="Min"
                        className="w-20"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between gap-2 flex-wrap pt-2">
                    <span className="text-xs text-muted-foreground">
                      {generatingQuiz
                        ? 'Retrieving subject notes and generating schema-validated questions...'
                        : `Grounded in ${quizDocIds.length > 0 ? `${quizDocIds.length} selected documents` : 'all matching subject notes'}`}
                    </span>
                    <Button onClick={() => void handleGenerateQuiz()} disabled={generatingQuiz} className="gap-2">
                      {generatingQuiz ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      {generatingQuiz ? 'Generating Quiz...' : 'Generate Practice Quiz'}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {quizError && (
                <Card className="border-destructive/40 bg-destructive/5">
                  <CardContent className="p-4 flex items-center justify-between gap-3 flex-wrap text-xs">
                    <div className="flex items-start gap-2 text-destructive">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Quiz generation failed</div>
                        <p className="text-muted-foreground mt-0.5">{quizError}</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleGenerateQuiz()}
                      disabled={generatingQuiz}
                      className="gap-1.5 shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  </CardContent>
                </Card>
              )}

              {activeQuiz && (
                <ResultCards
                  key={activeQuiz.quiz_id}
                  cards={[{ card_type: 'QuizPreviewCard', title: activeQuiz.subject, data: activeQuiz as unknown as Record<string, unknown> }]}
                  onOpenCitation={(c) => setActiveCitation(c)}
                  latestQuizAttempt={quizAttempts.find((a) => a.quiz_id === activeQuiz.quiz_id) ?? null}
                  onQuizSubmitted={(attempt) => {
                    setQuizAttempts((prev) => [attempt, ...prev.filter((a) => a.attempt_id !== attempt.attempt_id)]);
                  }}
                />
              )}

              {quizHistory.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Quiz History ({quizHistory.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {quizHistory.map((q) => {
                      const prevAttempt = quizAttempts.find((a) => a.quiz_id === q.quiz_id);
                      return (
                        <Button
                          key={q.quiz_id}
                          variant={activeQuiz?.quiz_id === q.quiz_id ? 'secondary' : 'outline'}
                          size="sm"
                          className="text-xs gap-1.5"
                          onClick={() => {
                            setQuizError(null);
                            setActiveQuiz(q);
                          }}
                        >
                          <span>{q.subject} ({q.question_count} Qs • {q.difficulty})</span>
                          {prevAttempt && prevAttempt.score_pct !== null && (
                            <Badge variant="default" className="text-[10px] font-mono px-1.5 py-0">
                              {prevAttempt.objective_correct}/{prevAttempt.objective_total} ({prevAttempt.score_pct}%)
                            </Badge>
                          )}
                        </Button>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* STUDY PLANNER TAB */}
        {activeTab === 'planner' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-4xl mx-auto space-y-6">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" />
                    Deterministic Personalized Study Planner
                  </CardTitle>
                  <CardDescription>
                    Allocates non-overlapping study blocks outside your timetable hours, weighted by exam proximity and weak topics.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Select Subjects & Self-Reported Confidence</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {DEFAULT_SUBJECTS.map((subj) => {
                        const checked = planSubjects.includes(subj);
                        return (
                          <div key={subj} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-border">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(v) =>
                                  setPlanSubjects((prev) =>
                                    v ? [...prev, subj] : prev.filter((x) => x !== subj)
                                  )
                                }
                              />
                              <span className="text-xs font-medium">{subj}</span>
                            </div>
                            {checked && (
                              <Select
                                value={planConfidence[subj] || 'medium'}
                                onValueChange={(val) =>
                                  setPlanConfidence((prev) => ({ ...prev, [subj]: val as 'low' | 'medium' | 'high' }))
                                }
                              >
                                <SelectTrigger className="h-7 w-24 text-[11px]"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="low">Low</SelectItem>
                                  <SelectItem value="medium">Medium</SelectItem>
                                  <SelectItem value="high">High</SelectItem>
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="plan-horizon">Plan Horizon</Label>
                      <Select value={planHorizon} onValueChange={(v) => setPlanHorizon(v as typeof planHorizon)}>
                        <SelectTrigger id="plan-horizon"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="daily">Daily Plan</SelectItem>
                          <SelectItem value="7_day">7-Day Revision</SelectItem>
                          <SelectItem value="14_day">14-Day Revision</SelectItem>
                          <SelectItem value="30_day">30-Day Preparation</SelectItem>
                          <SelectItem value="exam_focused">Exam-Focused</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="plan-hours">Daily Study Hours</Label>
                      <Input
                        id="plan-hours"
                        type="number"
                        min={1}
                        max={10}
                        value={planDailyHours}
                        onChange={(e) => setPlanDailyHours(Number(e.target.value) || 2)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="plan-slot">Preferred Timing</Label>
                      <Select value={planSlot} onValueChange={(v) => setPlanSlot(v as typeof planSlot)}>
                        <SelectTrigger id="plan-slot"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="morning">Morning</SelectItem>
                          <SelectItem value="afternoon">Afternoon</SelectItem>
                          <SelectItem value="evening">Evening</SelectItem>
                          <SelectItem value="night">Night</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="plan-weak">Weak Topics</Label>
                      <Input
                        id="plan-weak"
                        value={planWeakTopics}
                        onChange={(e) => setPlanWeakTopics(e.target.value)}
                        placeholder="Comma separated"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button onClick={() => void handleGenerateStudyPlan()} disabled={generatingPlan} className="gap-2">
                      {generatingPlan ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
                      Generate Study Plan
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {activePlan && (
                <ResultCards
                  cards={[{ card_type: 'StudyPlanCard', title: 'Study Plan', data: activePlan as unknown as Record<string, unknown> }]}
                />
              )}

              {studyPlans.length > 1 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Saved Study Plans</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {studyPlans.map((p) => (
                      <Button
                        key={p.plan_id}
                        variant={activePlan?.plan_id === p.plan_id ? 'secondary' : 'outline'}
                        size="sm"
                        className="text-xs"
                        onClick={() => setActivePlan(p)}
                      >
                        {p.horizon} • {p.days_count} days ({p.completion_pct}%)
                      </Button>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* AI LAB & EVALUATION TAB (Restricted to Faculty/Admin View) */}
        {activeTab === 'lab' && isPrivilegedDemo && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-5xl mx-auto space-y-6">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold flex items-center gap-2">
                    <FlaskConical className="h-5 w-5 text-primary" />
                    Upasthiti AI Lab — RAG Retrieval & Academic Evaluation
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Live comparison of BM25 Keyword, Dense SentenceTransformer (FAISS), and Hybrid RRF over 105 test queries.
                  </p>
                </div>
                <Button onClick={() => void handleRunEvaluation()} disabled={runningEval} className="gap-2">
                  {runningEval ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />}
                  {runningEval ? 'Running 105-Query Benchmark...' : 'Run Live Evaluation Benchmark'}
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Embedding Model</div>
                  <div className="text-xs font-semibold mt-1 truncate" title={health?.embedding_model}>
                    {health?.embedding_model || 'paraphrase-multilingual-MiniLM-L12-v2'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Indexed Docs / Chunks</div>
                  <div className="text-lg font-bold font-mono mt-0.5">
                    {health?.index_stats?.documents ?? documents.length} / {health?.index_stats?.chunks ?? '—'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">LLM Provider</div>
                  <div className="text-xs font-semibold mt-1">
                    {health?.gemini_configured ? `Gemini (${health.model})` : 'Gemini Key Not Set (Local RAG)'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-muted-foreground">Synthetic Dataset</div>
                  <div className="text-xs font-semibold mt-1">
                    {health?.synthetic_dataset_ready ? '500 Students Ready' : 'Click Run Benchmark'}
                  </div>
                </Card>
              </div>

              {evalResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Card className="p-4">
                      <div className="text-xs text-muted-foreground">Intent Classification Accuracy</div>
                      <div className="text-2xl font-bold font-mono mt-1">
                        {(evalResult.intent_classification_accuracy * 100).toFixed(1)}%
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-xs text-muted-foreground">Attendance Math Accuracy</div>
                      <div className="text-2xl font-bold font-mono mt-1">
                        {(evalResult.attendance_calculation_accuracy * 100).toFixed(1)}%
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-xs text-muted-foreground">Unanswerable Abstention Rate</div>
                      <div className="text-2xl font-bold font-mono mt-1">
                        {(evalResult.unanswerable_abstention_rate * 100).toFixed(1)}%
                      </div>
                    </Card>
                  </div>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Retrieval Method Comparison (%)</CardTitle>
                    </CardHeader>
                    <CardContent className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={evalChartData}>
                          <XAxis dataKey="method" tick={{ fontSize: 12 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <RechartsTooltip />
                          <Legend />
                          <Bar dataKey="Precision" fill="#6366f1" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Recall" fill="#10b981" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="MRR" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="HitRate" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        Quantitative Benchmark Table ({evalResult.total_evaluation_questions} Questions)
                      </CardTitle>
                      <CardDescription>
                        Synthetic academic evaluation dataset comparing BM25 keyword, dense SentenceTransformer FAISS, and Hybrid RRF.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="overflow-x-auto text-xs">
                      <table className="w-full text-left">
                        <thead className="border-b border-border text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-4">Retriever</th>
                            <th className="py-2 pr-4">Precision@{evalResult.top_k}</th>
                            <th className="py-2 pr-4">Recall@{evalResult.top_k}</th>
                            <th className="py-2 pr-4">MRR</th>
                            <th className="py-2 pr-4">Hit Rate@{evalResult.top_k}</th>
                            <th className="py-2">Avg Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {Object.entries(evalResult.retrieval_comparison).map(([k, val]) => (
                            <tr key={k}>
                              <td className="py-2 pr-4 font-semibold uppercase">{k}</td>
                              <td className="py-2 pr-4 font-mono">{((Number(val[`precision_at_${evalResult.top_k}`]) || 0) * 100).toFixed(1)}%</td>
                              <td className="py-2 pr-4 font-mono">{((Number(val[`recall_at_${evalResult.top_k}`]) || 0) * 100).toFixed(1)}%</td>
                              <td className="py-2 pr-4 font-mono">{val.mrr.toFixed(3)}</td>
                              <td className="py-2 pr-4 font-mono">{((Number(val[`hit_rate_at_${evalResult.top_k}`]) || 0) * 100).toFixed(1)}%</td>
                              <td className="py-2 font-mono">{val.avg_retrieval_latency_ms} ms</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {evalResult.not_evaluated_metrics.length > 0 && (
                        <div className="mt-4 p-3 rounded-lg bg-muted/40 text-[11px] space-y-1">
                          <div className="font-semibold">Explicitly Not Evaluated (Honesty Disclosure):</div>
                          <ul className="list-disc pl-4 text-muted-foreground">
                            {evalResult.not_evaluated_metrics.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {demoSummary && (
                <Card className="p-4 text-xs">
                  <div className="font-semibold mb-1">Synthetic Demonstration Corpus Disclosure</div>
                  <p className="text-muted-foreground">
                    All names, roll numbers, schedules, and attendance histories inside the demo dataset are algorithmically synthesized using Faker/NumPy (no real student PII).
                  </p>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Citation Reader Modal */}
      <Dialog open={Boolean(activeCitation)} onOpenChange={(open) => !open && setActiveCitation(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" />
              [{activeCitation?.index}] {activeCitation?.filename}
            </DialogTitle>
            <DialogDescription>
              {activeCitation?.subject ? `${activeCitation.subject} • ` : ''}
              {activeCitation?.page ? `Page ${activeCitation.page} • ` : 'Unpaginated source • '}
              Relevance score: {activeCitation?.score?.toFixed(3)}
            </DialogDescription>
          </DialogHeader>
          <div className="p-3.5 rounded-lg border border-border bg-muted/30 text-sm leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
            {activeCitation?.excerpt}
          </div>
        </DialogContent>
      </Dialog>

      {/* Saved Notes Modal */}
      <Dialog open={showSavedNotesDialog} onOpenChange={setShowSavedNotesDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Saved AI Study Notes ({savedNotes.length})</DialogTitle>
            <DialogDescription>Stored locally in your browser for quick revision.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {savedNotes.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No saved responses yet.</p>
            ) : (
              savedNotes.map((note) => (
                <Card key={note.id} className="p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{new Date(note.savedAt).toLocaleString()}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = savedNotes.filter((x) => x.id !== note.id);
                        setSavedNotes(next);
                        localStorage.setItem('upasthiti_ai_saved_notes', JSON.stringify(next));
                      }}
                      className="hover:text-destructive"
                    >
                      Remove
                    </button>
                  </div>
                  <SafeMarkdown content={note.content} />
                </Card>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
