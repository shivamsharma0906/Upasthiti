import React, { useState, useEffect, useRef } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  Calendar,
  Clock,
  MapPin,
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  BookOpen,
  Award,
  Sparkles,
  Download,
  RotateCcw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { AIQuizPayload, AIStudyPlanPayload, CitationItem, QuizSubmitAttempt, StructuredCard, submitAiQuiz, toggleAiStudyTask } from '@/lib/aiApi';
import { toast } from '@/hooks/use-toast';

interface ResultCardsProps {
  cards: StructuredCard[];
  onOpenCitation?: (citation: CitationItem) => void;
  onQuizSubmitted?: (attempt: QuizSubmitAttempt) => void;
  latestQuizAttempt?: QuizSubmitAttempt | null;
}

interface SubjectRow {
  subject: string;
  subjectCode?: string;
  attended: number;
  total: number;
  percentage: number | null;
  status?: string;
  missable?: number;
  needed_for_required?: number | null;
}

const InteractiveQuizCard: React.FC<{
  quiz: AIQuizPayload;
  initialAttempt?: QuizSubmitAttempt | null;
  onQuizSubmitted?: (attempt: QuizSubmitAttempt) => void;
}> = ({ quiz, initialAttempt = null, onQuizSubmitted }) => {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [attempt, setAttempt] = useState<QuizSubmitAttempt | null>(initialAttempt);
  const [retryIncorrectOnly, setRetryIncorrectOnly] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(
    quiz.timed_minutes ? quiz.timed_minutes * 60 : null
  );

  useEffect(() => {
    setIdx(0);
    setAnswers({});
    setAttempt(initialAttempt);
    setRetryIncorrectOnly(false);
    setSecondsLeft(quiz.timed_minutes ? quiz.timed_minutes * 60 : null);
    submittingRef.current = false;
  }, [quiz.quiz_id, quiz.timed_minutes, initialAttempt]);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || attempt) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, attempt]);

  const activeQuestions = retryIncorrectOnly && attempt
    ? quiz.questions.filter((q) =>
        attempt.results.some((r) => r.question_id === q.question_id && r.is_correct === false)
      )
    : quiz.questions;

  const currentQ = activeQuestions[Math.min(idx, Math.max(0, activeQuestions.length - 1))];

  const handleSubmitQuiz = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitAiQuiz(quiz.quiz_id, answers);
      setAttempt(res.attempt);
      onQuizSubmitted?.(res.attempt);
    } catch (err) {
      toast({
        title: 'Quiz Submission Failed',
        description: err instanceof Error ? err.message : 'Unable to grade quiz.',
        variant: 'destructive',
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (attempt && !retryIncorrectOnly) {
    const incorrectCount = attempt.results.filter((r) => r.is_correct === false).length;
    return (
      <Card className="border-primary/25 bg-card">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-sm flex items-center gap-2">
              <Award className="h-4 w-4 text-primary" />
              Quiz Results — {quiz.subject}
            </CardTitle>
            {attempt.score_pct !== null && (
              <Badge variant={attempt.score_pct >= 75 ? 'default' : 'secondary'} className="font-mono">
                Score: {attempt.objective_correct}/{attempt.objective_total} ({attempt.score_pct}%)
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">{attempt.disclaimer}</p>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {attempt.topic_breakdown.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attempt.topic_breakdown.map((tb) => (
                <Badge key={tb.topic} variant="outline" className="text-[11px]">
                  {tb.topic}: {tb.correct}/{tb.total}
                </Badge>
              ))}
            </div>
          )}

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {attempt.results.map((r, i) => (
              <div
                key={r.question_id}
                className={cn(
                  'p-3 rounded-lg border',
                  r.is_correct === true
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : r.is_correct === false
                    ? 'border-rose-500/30 bg-rose-500/5'
                    : 'border-border bg-muted/30'
                )}
              >
                <div className="flex items-start gap-2">
                  {r.is_correct === true ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : r.is_correct === false ? (
                    <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      {i + 1}. {r.question}
                    </p>
                    <p className="text-muted-foreground">
                      Your answer: <span className="font-medium text-foreground">{r.user_answer}</span> • Expected:{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{r.correct_answer}</span>
                    </p>
                    {r.advisory_feedback && (
                      <p className="text-primary font-medium">{r.advisory_feedback}</p>
                    )}
                    <p className="text-[11px] text-muted-foreground">{r.explanation}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {incorrectCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setRetryIncorrectOnly(true);
                setAttempt(null);
                setIdx(0);
              }}
              className="gap-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Incorrect Questions ({incorrectCount})
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!currentQ) return null;

  return (
    <Card className="border-primary/25 bg-card">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            {quiz.subject} ({quiz.difficulty})
          </CardTitle>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            {secondsLeft !== null && (
              <Badge variant="outline">
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </Badge>
            )}
            <Badge variant="secondary">
              Q {idx + 1} / {activeQuestions.length}
            </Badge>
          </div>
        </div>
        <Progress value={((idx + 1) / Math.max(1, activeQuestions.length)) * 100} className="h-1.5 mt-2" />
      </CardHeader>
      <CardContent className="space-y-3 text-xs pt-2">
        <p className="font-semibold text-foreground text-sm">{currentQ.question}</p>

        {currentQ.options && currentQ.options.length > 0 ? (
          <div className="space-y-1.5">
            {currentQ.options.map((opt) => {
              const selected = answers[currentQ.question_id] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.question_id]: opt }))}
                  className={cn(
                    'w-full text-left px-3 py-2 rounded-lg border transition-all text-xs font-medium',
                    selected
                      ? 'border-primary bg-primary/10 text-primary font-semibold'
                      : 'border-border hover:bg-muted/60 text-foreground'
                  )}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        ) : (
          <Input
            value={answers[currentQ.question_id] || ''}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [currentQ.question_id]: e.target.value }))}
            placeholder="Type your response..."
            className="text-xs h-9"
          />
        )}

        <div className="flex items-center justify-between pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={idx === 0}
            onClick={() => setIdx((p) => Math.max(0, p - 1))}
            className="text-xs h-8"
          >
            Previous
          </Button>
          {idx < activeQuestions.length - 1 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setIdx((p) => Math.min(activeQuestions.length - 1, p + 1))}
              className="text-xs h-8"
            >
              Next
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={submitting}
              onClick={() => void handleSubmitQuiz()}
              className="text-xs h-8"
            >
              {submitting ? 'Grading...' : 'Submit Quiz'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const InteractiveStudyPlanCard: React.FC<{ initialPlan: AIStudyPlanPayload }> = ({ initialPlan }) => {
  const [plan, setPlan] = useState<AIStudyPlanPayload>(initialPlan);

  const handleToggle = async (taskId: string, current: boolean) => {
    try {
      const res = await toggleAiStudyTask(plan.plan_id, taskId, !current);
      setPlan(res.plan);
    } catch (err) {
      toast({
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Unable to update study task.',
        variant: 'destructive',
      });
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <Card className="border-primary/20 bg-card">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" />
            Study Plan ({plan.horizon.replace('_', ' ')} • {plan.daily_study_hours}h/day)
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono text-[11px]">
              {plan.completion_pct}% Complete
            </Badge>
            <Button size="sm" variant="outline" onClick={handlePrintPdf} className="h-7 text-[11px] gap-1">
              <Download className="h-3 w-3" />
              Export PDF
            </Button>
          </div>
        </div>
        {plan.confidence_note && (
          <p className="text-[11px] text-muted-foreground">{plan.confidence_note}</p>
        )}
        <Progress value={plan.completion_pct} className="h-1.5 mt-1" />
      </CardHeader>
      <CardContent className="space-y-2 max-h-72 overflow-y-auto pt-2 text-xs">
        {plan.tasks.slice(0, 14).map((task) => (
          <label
            key={task.task_id}
            className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-border/80 hover:bg-muted/40 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={task.completed}
                onChange={() => void handleToggle(task.task_id, task.completed)}
                className="h-4 w-4 rounded accent-primary"
              />
              <div className="min-w-0">
                <div className={cn('font-semibold truncate', task.completed && 'line-through text-muted-foreground')}>
                  {task.subject} — {task.focus}
                </div>
                <div className="text-[11px] text-muted-foreground font-mono">
                  {task.date} ({task.day}) • {task.start_time}–{task.end_time}
                </div>
              </div>
            </div>
            <Badge variant="outline" className="text-[10px] capitalize shrink-0">
              Conf: {task.user_confidence}
            </Badge>
          </label>
        ))}
      </CardContent>
    </Card>
  );
};

export const ResultCards: React.FC<ResultCardsProps> = ({
  cards,
  onOpenCitation,
  onQuizSubmitted,
  latestQuizAttempt = null,
}) => {
  if (!cards || cards.length === 0) return null;

  return (
    <div className="space-y-3 mt-3">
      {cards.map((card, i) => {
        const d = card.data || {};

        if (card.card_type === 'AttendanceSummaryCard' || card.card_type === 'SubjectAttendanceTable') {
          const subjects = (d.subjects as SubjectRow[]) || [];
          const overallPct = d.overall_percentage as number | null | undefined;
          const chartData = subjects.map((s) => ({
            name: s.subjectCode || s.subject.slice(0, 8),
            pct: s.percentage ?? 0,
          }));

          return (
            <Card key={i} className="border-primary/20 bg-card/90">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">{card.title}</CardTitle>
                  {typeof overallPct === 'number' && (
                    <Badge variant={overallPct >= 75 ? 'default' : 'destructive'} className="font-mono">
                      Overall: {overallPct}%
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {chartData.length > 0 && (
                  <div className="h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <RechartsTooltip />
                        <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
                          {chartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.pct >= 75 ? '#4f46e5' : '#e11d48'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                {subjects.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>
                          <th className="text-left px-2.5 py-1.5">Subject</th>
                          <th className="text-right px-2.5 py-1.5">Ratio</th>
                          <th className="text-right px-2.5 py-1.5">%</th>
                          <th className="text-right px-2.5 py-1.5">Missable</th>
                          <th className="text-right px-2.5 py-1.5">Need 75%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {subjects.map((s) => (
                          <tr key={s.subject}>
                            <td className="px-2.5 py-1.5 font-medium">{s.subject}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono">{s.attended}/{s.total}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono font-semibold">
                              {s.percentage !== null ? `${s.percentage}%` : '--'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono">{s.missable ?? 0}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono">{s.needed_for_required ?? '--'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'AttendanceProjectionCard') {
          const ov = (d.overall as Record<string, unknown>) || {};
          const falling = (d.subjects_falling_below_target as Array<Record<string, unknown>>) || [];
          return (
            <Card key={i} className="border-amber-500/30 bg-card/90">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  {card.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                    <div className="text-[10px] text-muted-foreground">Current</div>
                    <div className="font-mono font-bold text-sm">
                      {ov.current_percentage !== null ? `${String(ov.current_percentage)}%` : '--'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                    <div className="text-[10px] text-muted-foreground">Projected</div>
                    <div className="font-mono font-bold text-sm">
                      {ov.projected_percentage !== null ? `${String(ov.projected_percentage)}%` : '--'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                    <div className="text-[10px] text-muted-foreground">Can Miss</div>
                    <div className="font-mono font-bold text-sm">{String(ov.missable_classes ?? 0)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border">
                    <div className="text-[10px] text-muted-foreground">Classes Required</div>
                    <div className="font-mono font-bold text-sm">{String(ov.classes_needed_for_target ?? '--')}</div>
                  </div>
                </div>
                {falling.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive">
                    At risk below target: {falling.map((f) => `${String(f.subject)} (${String(f.projected_percentage)}%)`).join(', ')}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'UpcomingClassCard') {
          const nc = d.next_class as Record<string, string> | null;
          return (
            <Card key={i} className="border-primary/20">
              <CardContent className="p-4 text-xs flex items-center justify-between gap-3">
                {nc ? (
                  <>
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-foreground">{nc.subject}</div>
                      <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-primary" /> {String(d.day)} {nc.startTime}–{nc.endTime}</span>
                        <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-primary" /> {nc.room || 'Room'}</span>
                      </div>
                    </div>
                    <Badge variant="secondary" className="font-mono">{nc.subjectCode}</Badge>
                  </>
                ) : (
                  <span className="text-muted-foreground">{String(d.message || 'No upcoming classes found.')}</span>
                )}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'WeeklyScheduleCard') {
          const days = (d.days as Record<string, Array<Record<string, string>>>) || {};
          return (
            <Card key={i} className="border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-primary" />
                  {card.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {Object.entries(days).map(([dayName, list]) => (
                  <div key={dayName} className="p-2.5 rounded-lg border border-border bg-muted/20 space-y-1.5">
                    <div className="font-bold text-primary">{dayName}</div>
                    {list.length === 0 ? (
                      <div className="text-muted-foreground">No classes scheduled</div>
                    ) : (
                      list.map((c, idx) => (
                        <div key={idx} className="flex justify-between gap-2 text-[11px]">
                          <span className="font-medium truncate">{c.subject}</span>
                          <span className="font-mono text-muted-foreground shrink-0">{c.startTime}–{c.endTime}</span>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'AssignmentDeadlineCard') {
          const items = (d.assignments as Array<Record<string, string>>) || (d.exams as Array<Record<string, string>>) || [];
          return (
            <Card key={i} className="border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{card.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {items.map((item, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg border border-border flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-foreground">{item.title || item.subject}</div>
                      <div className="text-[11px] text-muted-foreground">{item.subject} {item.examType ? `• ${item.examType}` : ''}</div>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">{item.dueDate || item.date}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'FacultyAnalyticsCard') {
          const classes = (d.classes as Array<Record<string, unknown>>) || [];
          return (
            <Card key={i} className="border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{card.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {classes.map((c, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg border border-border flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-foreground">{String(c.subject)} ({String(c.subjectCode)})</div>
                      <div className="text-[11px] text-muted-foreground">{String(c.section)} • {String(c.sessions_conducted)} sessions</div>
                    </div>
                    <Badge variant="secondary" className="font-mono">
                      {c.average_attendance_pct !== null && c.average_attendance_pct !== undefined
                        ? `${String(c.average_attendance_pct)}%`
                        : `${String(c.total_checkins)} scans`}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        }

        if (card.card_type === 'DocumentCitationCard') {
          const cits = (d.citations as CitationItem[]) || [];
          return (
            <div key={i} className="flex flex-wrap gap-2">
              {cits.map((c) => (
                <button
                  key={`${c.chunk_id}-${c.index}`}
                  type="button"
                  onClick={() => onOpenCitation?.(c)}
                  className="text-left px-3 py-2 rounded-lg border border-primary/25 bg-primary/5 hover:bg-primary/10 transition-colors text-xs max-w-xs"
                >
                  <div className="font-semibold text-primary flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      [{c.index}] {c.filename}{c.page ? ` • p.${c.page}` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{c.excerpt}</p>
                </button>
              ))}
            </div>
          );
        }

        if (card.card_type === 'QuizPreviewCard') {
          const qData = d as unknown as AIQuizPayload;
          return (
            <InteractiveQuizCard
              key={`${qData.quiz_id || i}`}
              quiz={qData}
              initialAttempt={latestQuizAttempt && latestQuizAttempt.quiz_id === qData.quiz_id ? latestQuizAttempt : null}
              onQuizSubmitted={onQuizSubmitted}
            />
          );
        }

        if (card.card_type === 'StudyPlanCard') {
          return <InteractiveStudyPlanCard key={i} initialPlan={d as unknown as AIStudyPlanPayload} />;
        }

        return null;
      })}
    </div>
  );
};
