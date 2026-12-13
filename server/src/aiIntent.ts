/**
 * Lightweight deterministic pre-router used in Express BEFORE building or reading any academic datasets.
 * Never logs prompt contents and never loads large JSON tables for greetings, math, date/time, or document queries.
 */

export type ContextRequirement =
  | 'none'
  | 'attendance_only'
  | 'attendance_and_timetable'
  | 'timetable_only'
  | 'assignments_only'
  | 'exams_only'
  | 'leaves_and_announcements'
  | 'study_plan'
  | 'faculty_analytics';

const ACADEMIC_WORDS = new Set([
  'attendance',
  'attend',
  'miss',
  'bunk',
  'chutti',
  'absent',
  'present',
  'lecture',
  'lectures',
  'class',
  'classes',
  'timetable',
  'routine',
  'schedule',
  'subject',
  'subjects',
  'syllabus',
  'exam',
  'exams',
  'datesheet',
  'midsem',
  'endsem',
  'marks',
  'assignment',
  'assignments',
  'homework',
  'deadline',
  'submission',
  'quiz',
  'mcq',
  'mcqs',
  'viva',
  'notes',
  'document',
  'pdf',
  'deadlock',
  'fcfs',
  'sstf',
  'normalization',
  'semester',
  'faculty',
]);

const SIMPLE_GREETING_RE =
  /^(?:hi+|hello+|hey+|hii+|namaste|good\s*(?:morning|afternoon|evening)|kaise\s*ho|kya\s*haal(?:\s*hai)?|thanks?|thank\s*you|shukriya|dhanyawad|bye+|goodbye|see\s*you|alvida|who\s*are\s*you|what\s*can\s*you\s*do|help)[!.,\s]*$/i;

export function inferContextRequirement(message: string, hasSelectedDocuments: boolean): ContextRequirement {
  const ql = (message || '').trim().toLowerCase();
  if (!ql) return 'none';

  // Greetings, farewells, thanks -> zero academic reads
  if (SIMPLE_GREETING_RE.test(ql)) {
    return 'none';
  }

  const tokens = ql.match(/[a-z]+/g) || [];
  const hasAcademicWord = tokens.some((t) => ACADEMIC_WORDS.has(t));

  // Pure date/time queries -> zero academic reads
  if (
    !hasAcademicWord &&
    /\b(today'?s date|current date|what date|what time|time is it|aaj ki date|time kya)\b/i.test(ql)
  ) {
    return 'none';
  }

  // Standalone math / percentage queries (without academic terms) -> zero academic reads
  if (!hasAcademicWord && /[\d+\-*/^%()]/.test(ql)) {
    const looksLikeMath =
      /\d+\s*(?:\+|plus|-|minus|\*|x|times|into|\/|divided\s+by|\^|%)\s*\d+/i.test(ql) ||
      /\b(?:percent|percentage|square\s+root|sqrt)\b/i.test(ql) ||
      /\b\d+\s*ka\s*\d+\s*(?:%|percent)/i.test(ql);
    if (looksLikeMath) {
      return 'none';
    }
  }

  // Quiz generation -> RAG / documents only, zero 210k attendance reads
  if (/\b(quiz|mcq|mcqs|practice\s+questions|viva\s+question|test\s+me)\b/i.test(ql)) {
    return 'none';
  }

  // Document summary / document RAG questions -> FAISS/BM25 only, zero attendance reads
  if (
    hasSelectedDocuments ||
    /\b(summarize|summary)\b.*\b(note|notes|document|pdf|material|unit|syllabus)\b/i.test(ql) ||
    /\b(from my notes|in the document|uploaded pdf|according to the notes|study material|fcfs|sstf|round robin|deadlock|normalization|acid|bcnf|inheritance|polymorphism|backpropagation|gradient descent|convolutional neural|cnn|dijkstra|coffman)\b/i.test(
      ql
    )
  ) {
    return 'none';
  }

  // Study plan -> timetable + exams + assignments only
  if (/\b(study\s+plan|revision\s+plan|schedule\s+my\s+study|prepare\s+for\s+exam|revise\s+first|study\s+schedule|padhai\s+plan)\b/i.test(ql)) {
    return 'study_plan';
  }

  // Attendance simulation (what-if miss tomorrow / next class) -> attendance + timetable only
  if (
    /\b(if i miss|miss tomorrow|take leave|skip tomorrow|can i miss|classes can i miss|classes can i skip|must i attend|need to attend|fall below|after attending|miss the next|kitni chutti|bunk)\b/i.test(
      ql
    )
  ) {
    return 'attendance_and_timetable';
  }

  // Faculty analytics -> teacher's own classes & sessions only
  if (
    /\b(assigned class|class attendance summary|classroom report|faculty analytics|my section attendance|lesson outline|assignment draft)\b/i.test(
      ql
    )
  ) {
    return 'faculty_analytics';
  }

  // Attendance summary / subject attendance -> attendance + sessions ONLY
  if (/\b(attendance|below 75|below minimum|lowest attendance)\b/i.test(ql)) {
    return 'attendance_only';
  }

  // Timetable / next class -> timetable ONLY
  if (
    /\b(next class|upcoming class|upcoming lecture|agla class|next lecture|timetable|routine|classes today|classes tomorrow|schedule|laboratory tomorrow|lab tomorrow|kaunsi classes|kal meri)\b/i.test(
      ql
    )
  ) {
    return 'timetable_only';
  }

  // Assignments -> assignments & user's submissions ONLY
  if (/\b(assignment|assignments|homework|deadline|deadlines|due this week|coursework|submission)\b/i.test(ql)) {
    return 'assignments_only';
  }

  // Exams -> exams ONLY
  if (/\b(exam|exams|mid-?sem|end-?sem|datesheet|examination)\b/i.test(ql)) {
    return 'exams_only';
  }

  // Leave / announcements -> leaves + announcements ONLY
  if (/\b(leave|leaves|announcement|announcements|notice|holiday)\b/i.test(ql)) {
    return 'leaves_and_announcements';
  }

  // General explanation / conversational queries -> zero 210k academic JSON reads!
  return 'none';
}
