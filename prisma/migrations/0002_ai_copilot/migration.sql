-- Upasthiti 3.0 AI Copilot Schema Migration (Phase 17)
-- Matches prisma/schema.prisma

CREATE TABLE "AIConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "intent" TEXT,
    "sourceKind" TEXT,
    "toolsInvoked" JSONB,
    "structuredCards" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIDocument" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "ownerRole" "Role" NOT NULL,
    "department" TEXT,
    "subject" TEXT,
    "filename" TEXT NOT NULL,
    "fileExt" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "pageCount" INTEGER,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "isSyntheticDemo" BOOLEAN NOT NULL DEFAULT true,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "isSharedAcademic" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIDocument_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIDocument_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DocumentChunk" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "vectorIdx" INTEGER NOT NULL,
    "page" INTEGER,
    "text" TEXT NOT NULL,
    "tokenCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentChunk_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DocumentChunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "AIDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AICitation" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,
    "page" INTEGER,
    "score" DOUBLE PRECISION NOT NULL,
    "excerpt" TEXT NOT NULL,
    CONSTRAINT "AICitation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AICitation_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AIMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AICitation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "AIDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AICitation_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "DocumentChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIQuiz" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "questionType" TEXT NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'english',
    "isAssessmentMode" BOOLEAN NOT NULL DEFAULT true,
    "questionsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIQuiz_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIQuiz_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIQuizAttempt" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "answersJson" JSONB NOT NULL,
    "resultsJson" JSONB NOT NULL,
    "objectiveCorrect" INTEGER NOT NULL DEFAULT 0,
    "objectiveTotal" INTEGER NOT NULL DEFAULT 0,
    "scorePct" DOUBLE PRECISION,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIQuizAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIQuizAttempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "AIQuiz"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AIQuizAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIStudyPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "horizon" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "daysCount" INTEGER NOT NULL,
    "dailyStudyHours" DOUBLE PRECISION NOT NULL,
    "preferredSlot" TEXT NOT NULL,
    "subjectsJson" JSONB NOT NULL,
    "completionPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIStudyPlan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIStudyPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIStudyTask" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    "userConfidence" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "AIStudyTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIStudyTask_planId_fkey" FOREIGN KEY ("planId") REFERENCES "AIStudyPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "rating" TEXT NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIFeedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AIFeedback_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AIMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AIUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIUsage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AIUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AIConversation_userId_pinned_updatedAt_idx" ON "AIConversation"("userId", "pinned", "updatedAt");
CREATE INDEX "AIMessage_conversationId_createdAt_idx" ON "AIMessage"("conversationId", "createdAt");
CREATE UNIQUE INDEX "AIDocument_ownerId_fileHash_key" ON "AIDocument"("ownerId", "fileHash");
CREATE INDEX "AIDocument_ownerId_subject_idx" ON "AIDocument"("ownerId", "subject");
CREATE INDEX "DocumentChunk_documentId_page_idx" ON "DocumentChunk"("documentId", "page");
CREATE INDEX "AICitation_messageId_idx" ON "AICitation"("messageId");
CREATE INDEX "AIQuiz_userId_createdAt_idx" ON "AIQuiz"("userId", "createdAt");
CREATE INDEX "AIQuizAttempt_userId_quizId_idx" ON "AIQuizAttempt"("userId", "quizId");
CREATE INDEX "AIStudyPlan_userId_createdAt_idx" ON "AIStudyPlan"("userId", "createdAt");
CREATE INDEX "AIStudyTask_planId_date_idx" ON "AIStudyTask"("planId", "date");
CREATE INDEX "AIFeedback_userId_messageId_idx" ON "AIFeedback"("userId", "messageId");
CREATE INDEX "AIUsage_userId_createdAt_idx" ON "AIUsage"("userId", "createdAt");
