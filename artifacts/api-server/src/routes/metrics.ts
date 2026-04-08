import { Router } from "express";
import { db } from "@workspace/db";
import {
  messagesTable,
  conversationsTable,
  userAccessTable,
  tenderDocumentsTable,
  documentChunksTable,
  queryLogsTable,
} from "@workspace/db/schema";
import { sql, eq, gte, count, avg, desc } from "drizzle-orm";
import { requireAdmin } from "../middlewares/requireAuth";

const router = Router();

function getDaysParam(req: { query: { days?: string } }): number {
  const d = parseInt(req.query.days as string, 10);
  return [7, 30, 90].includes(d) ? d : 30;
}

function getStartDate(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d;
}

router.get("/admin/metrics/usage-over-time", requireAdmin, async (req, res): Promise<void> => {
  const days = getDaysParam(req);
  const startDate = getStartDate(days);

  const questionsPerDay = await db.execute<{ date: string; count: string }>(sql`
    SELECT DATE(m.created_at) as date, COUNT(*)::text as count
    FROM messages m
    WHERE m.role = 'user' AND m.created_at >= ${startDate}
    GROUP BY DATE(m.created_at)
    ORDER BY date
  `);

  const activeUsersPerDay = await db.execute<{ date: string; count: string }>(sql`
    SELECT DATE(m.created_at) as date, COUNT(DISTINCT c.user_id)::text as count
    FROM messages m
    INNER JOIN conversations c ON c.id = m.conversation_id
    WHERE m.role = 'user' AND m.created_at >= ${startDate}
    GROUP BY DATE(m.created_at)
    ORDER BY date
  `);

  const conversationsPerDay = await db.execute<{ date: string; count: string }>(sql`
    SELECT DATE(created_at) as date, COUNT(*)::text as count
    FROM conversations
    WHERE created_at >= ${startDate}
    GROUP BY DATE(created_at)
    ORDER BY date
  `);

  const [avgQuestionsResult] = (await db.execute<{ avg: string }>(sql`
    SELECT COALESCE(AVG(q.cnt), 0)::text as avg
    FROM (
      SELECT conversation_id, COUNT(*)::numeric as cnt
      FROM messages
      WHERE role = 'user' AND created_at >= ${startDate}
      GROUP BY conversation_id
    ) q
  `)).rows;

  res.json({
    questionsPerDay: questionsPerDay.rows.map(r => ({ date: r.date, count: parseInt(r.count, 10) })),
    activeUsersPerDay: activeUsersPerDay.rows.map(r => ({ date: r.date, count: parseInt(r.count, 10) })),
    conversationsPerDay: conversationsPerDay.rows.map(r => ({ date: r.date, count: parseInt(r.count, 10) })),
    avgQuestionsPerConversation: parseFloat(avgQuestionsResult?.avg || "0"),
  });
});

router.get("/admin/metrics/top-users", requireAdmin, async (req, res): Promise<void> => {
  const days = getDaysParam(req);
  const startDate = getStartDate(days);

  const topUsers = await db.execute<{
    user_id: number;
    email: string;
    first_name: string | null;
    last_name: string | null;
    question_count: string;
  }>(sql`
    SELECT u.id as user_id, u.email, u.first_name, u.last_name, COUNT(m.id)::text as question_count
    FROM messages m
    INNER JOIN conversations c ON c.id = m.conversation_id
    INNER JOIN user_access u ON u.id = c.user_id
    WHERE m.role = 'user' AND m.created_at >= ${startDate}
    GROUP BY u.id, u.email, u.first_name, u.last_name
    ORDER BY COUNT(m.id) DESC
    LIMIT 10
  `);

  res.json(topUsers.rows.map(r => ({
    userId: r.user_id,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    questionCount: parseInt(r.question_count, 10),
  })));
});

router.get("/admin/metrics/top-documents", requireAdmin, async (req, res): Promise<void> => {
  const days = getDaysParam(req);
  const startDate = getStartDate(days);

  const topDocs = await db.execute<{
    document_id: number;
    title: string;
    file_name: string;
    chapter_number: string | null;
    chapter_title: string | null;
    reference_count: string;
  }>(sql`
    SELECT td.id as document_id, td.title, td.file_name, td.chapter_number, td.chapter_title,
           COUNT(ql.id)::text as reference_count
    FROM query_logs ql
    INNER JOIN document_chunks dc ON dc.id = ql.chunk_id
    INNER JOIN tender_documents td ON td.id = dc.document_id
    WHERE ql.created_at >= ${startDate}
    GROUP BY td.id, td.title, td.file_name, td.chapter_number, td.chapter_title
    ORDER BY COUNT(ql.id) DESC
    LIMIT 10
  `);

  res.json(topDocs.rows.map(r => ({
    documentId: r.document_id,
    title: r.title,
    fileName: r.file_name,
    chapterNumber: r.chapter_number,
    chapterTitle: r.chapter_title,
    referenceCount: parseInt(r.reference_count, 10),
  })));
});

router.get("/admin/metrics/documents-by-type", requireAdmin, async (req, res): Promise<void> => {
  const days = getDaysParam(req);
  const startDate = getStartDate(days);

  const docsByType = await db.execute<{ file_type: string; count: string }>(sql`
    SELECT LOWER(
      CASE
        WHEN file_name LIKE '%.pdf' THEN 'pdf'
        WHEN file_name LIKE '%.docx' THEN 'docx'
        WHEN file_name LIKE '%.xlsx' THEN 'xlsx'
        WHEN file_name LIKE '%.zip' THEN 'zip'
        ELSE 'other'
      END
    ) as file_type, COUNT(*)::text as count
    FROM tender_documents
    WHERE created_at >= ${startDate}
    GROUP BY file_type
    ORDER BY COUNT(*) DESC
  `);

  res.json(docsByType.rows.map(r => ({
    fileType: r.file_type,
    count: parseInt(r.count, 10),
  })));
});

router.get("/admin/metrics/ai-performance", requireAdmin, async (req, res): Promise<void> => {
  const days = getDaysParam(req);
  const startDate = getStartDate(days);

  const [avgResponseTime] = (await db.execute<{ avg: string }>(sql`
    SELECT COALESCE(AVG(response_time_ms), 0)::text as avg
    FROM messages
    WHERE role = 'assistant' AND response_time_ms IS NOT NULL AND created_at >= ${startDate}
  `)).rows;

  const tokensPerDay = await db.execute<{
    date: string;
    prompt_tokens: string;
    completion_tokens: string;
    total_tokens: string;
  }>(sql`
    SELECT DATE(created_at) as date,
           COALESCE(SUM((token_usage->>'prompt')::int), 0)::text as prompt_tokens,
           COALESCE(SUM((token_usage->>'completion')::int), 0)::text as completion_tokens,
           COALESCE(SUM((token_usage->>'total')::int), 0)::text as total_tokens
    FROM messages
    WHERE role = 'assistant' AND token_usage IS NOT NULL AND created_at >= ${startDate}
    GROUP BY DATE(created_at)
    ORDER BY date
  `);

  const [noContextQueries] = (await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text as count
    FROM messages m
    WHERE m.role = 'assistant'
      AND m.created_at >= ${startDate}
      AND NOT EXISTS (
        SELECT 1 FROM query_logs ql WHERE ql.message_id = m.id
      )
  `)).rows;

  const [totalQueries] = (await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text as count
    FROM messages
    WHERE role = 'user' AND created_at >= ${startDate}
  `)).rows;

  res.json({
    avgResponseTimeMs: parseFloat(avgResponseTime?.avg || "0"),
    tokensPerDay: tokensPerDay.rows.map(r => ({
      date: r.date,
      promptTokens: parseInt(r.prompt_tokens, 10),
      completionTokens: parseInt(r.completion_tokens, 10),
      totalTokens: parseInt(r.total_tokens, 10),
    })),
    noContextCount: parseInt(noContextQueries?.count || "0", 10),
    totalQueries: parseInt(totalQueries?.count || "0", 10),
  });
});

router.get("/admin/metrics/recent-questions", requireAdmin, async (_req, res): Promise<void> => {
  const recentQuestions = await db.execute<{
    id: number;
    content: string;
    user_email: string;
    first_name: string | null;
    last_name: string | null;
    created_at: string;
    conversation_title: string | null;
  }>(sql`
    SELECT m.id, m.content, u.email as user_email, u.first_name, u.last_name,
           m.created_at::text as created_at, c.title as conversation_title
    FROM messages m
    INNER JOIN conversations c ON c.id = m.conversation_id
    INNER JOIN user_access u ON u.id = c.user_id
    WHERE m.role = 'user'
    ORDER BY m.created_at DESC
    LIMIT 10
  `);

  res.json(recentQuestions.rows.map(r => ({
    id: r.id,
    content: r.content,
    userEmail: r.user_email,
    firstName: r.first_name,
    lastName: r.last_name,
    createdAt: r.created_at,
    conversationTitle: r.conversation_title,
  })));
});

export default router;
