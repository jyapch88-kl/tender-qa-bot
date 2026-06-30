import { Router } from "express";
import { db } from "@workspace/db";
import {
  conversationsTable,
  messagesTable,
  documentChunksTable,
  tenderDocumentsTable,
  queryLogsTable,
} from "@workspace/db/schema";
import { eq, sql, desc } from "drizzle-orm";
import { requireApproved } from "../middlewares/requireAuth";
import { openai } from "../lib/openai";
import { generateEmbedding } from "../lib/embeddings";
import { logger } from "../lib/logger";
import { getAcronymGlossary, expandAcronyms } from "../lib/acronymGlossary";

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: T[] }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

const router = Router();

router.get("/conversations", requireApproved, async (req, res): Promise<void> => {
  const userId = req.userAccess!.id;
  const convos = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.userId, userId))
    .orderBy(desc(conversationsTable.updatedAt));
  res.json(convos);
});

router.post("/conversations", requireApproved, async (req, res): Promise<void> => {
  const userId = req.userAccess!.id;
  const { title } = req.body as { title?: string };

  const [convo] = await db
    .insert(conversationsTable)
    .values({ userId, title: title ?? "New Conversation" })
    .returning();

  res.status(201).json(convo);
});

router.get("/conversations/:id", requireApproved, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  const userId = req.userAccess!.id;

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, id))
    .limit(1);

  if (!convo || convo.userId !== userId) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const msgs = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, id))
    .orderBy(messagesTable.createdAt);

  res.json({ ...convo, messages: msgs });
});

router.delete("/conversations/:id", requireApproved, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  const userId = req.userAccess!.id;

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, id))
    .limit(1);

  if (!convo || convo.userId !== userId) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  await db.delete(conversationsTable).where(eq(conversationsTable.id, id));
  res.status(204).end();
});

router.post("/conversations/:id/messages", requireApproved, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  const userId = req.userAccess!.id;
  const { content } = req.body as { content: string };

  if (!content?.trim()) {
    res.status(400).json({ error: "content is required" });
    return;
  }

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, id))
    .limit(1);

  if (!convo || convo.userId !== userId) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  await db.insert(messagesTable).values({
    conversationId: id,
    role: "user",
    content,
  });

  type ChunkRow = {
    id: number;
    content: string;
    chapter_number: string | null;
    chapter_title: string | null;
    file_name: string;
    rank: number;
  };

  let relevantChunks: ChunkRow[] = [];

  const stripConversationalPrefixes = (q: string): string => {
    return q
      .trim()
      .replace(/^(tell\s+me\s+(about|regarding|on)\s+(the\s+)?|what\s+(is|are|does|do|about)\s+(the\s+)?(meaning\s+of\s+)?|how\s+(many|much|does|do|is|are|can|to|should)\s+(i\s+|we\s+|the\s+|a\s+)?|explain\s+(to\s+me\s+)?(about\s+)?(the\s+)?|describe\s+(the\s+)?|define\s+(the\s+)?|can\s+you\s+(tell|explain|describe|define)\s+(me\s+)?(about\s+)?(the\s+)?|i\s+want\s+to\s+know\s+(about\s+)?(the\s+)?|please\s+|could\s+you\s+|i\s+would\s+like\s+to\s+know\s+(about\s+)?(the\s+)?|give\s+me\s+(details?\s+)?(about\s+|on\s+|regarding\s+)?(the\s+)?|what\s+do\s+you\s+know\s+about\s+(the\s+)?|are\s+there\s+(any\s+)?|is\s+there\s+(a|an|any)\s+|w[ah]at\s+(is|are)\s+(the\s+)?)/gi, '')
      .replace(/\s+(mean|means|meaning|stand\s+for|stands\s+for|refer\s+to|refers\s+to)(\s+in\s+.+)?[?!.]*$/gi, '')
      .replace(/^(is|are|does|do|should|can|will|would)\s+(the\s+|a\s+|an\s+)?/i, '')
      .replace(/[?!.]+$/g, '')
      .replace(/^the\s+/i, '')
      .trim() || q.trim();
  };

  const executeFtsSearch = async (query: string): Promise<ChunkRow[]> => {
    const ftsResult = await db.execute<ChunkRow>(sql`
      SELECT 
        dc.id,
        dc.content,
        dc.chapter_number,
        dc.chapter_title,
        td.file_name,
        ts_rank(dc.search_vector, plainto_tsquery('english', ${query})) AS rank
      FROM document_chunks dc
      INNER JOIN tender_documents td ON td.id = dc.document_id
      WHERE dc.search_vector IS NOT NULL
        AND dc.search_vector @@ plainto_tsquery('english', ${query})
      ORDER BY rank DESC
      LIMIT 8
    `);
    return extractRows<ChunkRow>(ftsResult);
  };

  const executeFtsFallback = async (query: string): Promise<ChunkRow[]> => {
    const cleaned = stripConversationalPrefixes(query);
    const expanded = await expandAcronyms(cleaned);
    const glossary = await getAcronymGlossary();
    const searchTerms = expanded !== cleaned
      ? [expanded, cleaned]
      : [cleaned];

    if (expanded !== cleaned) {
      logger.info({ original: cleaned, expanded }, "Acronym expansion applied");
    }

    for (const term of searchTerms) {
      const results = await executeFtsSearch(term);
      if (results.length > 0) return results;
    }

    if (cleaned.includes(' ')) {
      const words = cleaned.split(/\s+/).filter(w => w.length > 1);
      for (const word of words) {
        const acronymFull = glossary[word.toUpperCase()];
        if (acronymFull) {
          const results = await executeFtsSearch(acronymFull);
          if (results.length > 0) {
            logger.info({ query: cleaned, acronym: word, expanded: acronymFull, chunksFound: results.length }, "Acronym expansion word fallback hit");
            return results;
          }
        }
        const results = await executeFtsSearch(word);
        if (results.length > 0) {
          logger.info({ query: cleaned, fallbackTerm: word, chunksFound: results.length }, "FTS word fallback hit");
          return results;
        }
      }
    }

    const acronymFull = glossary[cleaned.toUpperCase()];
    if (acronymFull) {
      const likeResult = await db.execute<ChunkRow>(sql`
        SELECT dc.id, dc.content, dc.chapter_number, dc.chapter_title, td.file_name, 1.0 AS rank
        FROM document_chunks dc
        INNER JOIN tender_documents td ON td.id = dc.document_id
        WHERE dc.content ILIKE ${'%' + acronymFull + '%'}
        LIMIT 8
      `);
      const likeRows = extractRows<ChunkRow>(likeResult);
      if (likeRows.length > 0) {
        logger.info({ query: cleaned, acronym: cleaned, expanded: acronymFull, chunksFound: likeRows.length }, "Acronym ILIKE expansion hit");
        return likeRows;
      }
    }

    const isShortTerm = cleaned.length <= 5 && /^[A-Za-z]+$/.test(cleaned);
    const likePattern = isShortTerm
      ? `%(${cleaned.toUpperCase()})%`
      : `%${cleaned}%`;

    let likeResult = await db.execute<ChunkRow>(sql`
      SELECT dc.id, dc.content, dc.chapter_number, dc.chapter_title, td.file_name, 1.0 AS rank
      FROM document_chunks dc
      INNER JOIN tender_documents td ON td.id = dc.document_id
      WHERE dc.content ILIKE ${likePattern}
      LIMIT 8
    `);
    let likeRows = extractRows<ChunkRow>(likeResult);

    if (likeRows.length === 0 && isShortTerm) {
      likeResult = await db.execute<ChunkRow>(sql`
        SELECT dc.id, dc.content, dc.chapter_number, dc.chapter_title, td.file_name, 1.0 AS rank
        FROM document_chunks dc
        INNER JOIN tender_documents td ON td.id = dc.document_id
        WHERE dc.content ILIKE ${'% ' + cleaned.toUpperCase() + ' %'}
           OR dc.content ILIKE ${'% ' + cleaned.toUpperCase() + ')%'}
           OR dc.content ILIKE ${'%(' + cleaned.toUpperCase() + '%'}
           OR dc.content ILIKE ${'% ' + cleaned.toUpperCase() + ',%'}
           OR dc.content ILIKE ${'% ' + cleaned.toUpperCase() + '.%'}
           OR dc.content ILIKE ${'% ' + cleaned.toUpperCase() + '/%'}
        LIMIT 8
      `);
      likeRows = extractRows<ChunkRow>(likeResult);
    }

    if (likeRows.length === 0) {
      likeResult = await db.execute<ChunkRow>(sql`
        SELECT dc.id, dc.content, dc.chapter_number, dc.chapter_title, td.file_name, 1.0 AS rank
        FROM document_chunks dc
        INNER JOIN tender_documents td ON td.id = dc.document_id
        WHERE dc.content ILIKE ${'%' + cleaned + '%'}
        LIMIT 8
      `);
      likeRows = extractRows<ChunkRow>(likeResult);
    }

    if (likeRows.length > 0) {
      logger.info({ query: cleaned, pattern: likePattern, chunksFound: likeRows.length }, "ILIKE fallback hit");
    }
    return likeRows;
  };

  try {
    const expandedQuery = await expandAcronyms(content.trim());
    const queryEmbedding = await generateEmbedding(expandedQuery);
    const vecStr = `[${queryEmbedding.join(",")}]`;
    const semanticResult = await db.execute<ChunkRow>(sql`
      SELECT
        dc.id,
        dc.content,
        dc.chapter_number,
        dc.chapter_title,
        td.file_name,
        (1 - (dc.embedding <=> ${vecStr}::vector)) AS rank
      FROM document_chunks dc
      INNER JOIN tender_documents td ON td.id = dc.document_id
      WHERE dc.embedding IS NOT NULL
      ORDER BY dc.embedding <=> ${vecStr}::vector
      LIMIT 12
    `);
    const semanticRows = extractRows<ChunkRow>(semanticResult);
    relevantChunks = semanticRows.filter(c => c.rank > 0.2);
    logger.info({
      query: content.trim(),
      chunksFound: relevantChunks.length,
      chunkIds: relevantChunks.map(c => c.id),
      topRanks: semanticRows.slice(0, 5).map(c => ({ id: c.id, rank: c.rank })),
    }, "Semantic search completed");
  } catch (err) {
    logger.warn({ err }, "Semantic search failed, falling back to FTS");
  }

  try {
    const ftsChunks = await executeFtsFallback(content.trim());
    if (ftsChunks.length > 0) {
      const ftsIds = new Set(ftsChunks.map(c => c.id));
      const semanticOnly = relevantChunks.filter(c => !ftsIds.has(c.id));
      relevantChunks = [...ftsChunks, ...semanticOnly].slice(0, 10);
      logger.info({
        query: content.trim(),
        ftsChunkIds: ftsChunks.map(c => c.id),
        totalChunks: relevantChunks.length,
      }, "FTS + semantic results merged (FTS prioritized)");
    }
  } catch (err) {
    logger.error({ err }, "FTS supplementary search failed");
  }

  const contextBlock =
    relevantChunks.length > 0
      ? relevantChunks
          .map((c) => {
            const citation = c.chapter_number
              ? `Chapter ${c.chapter_number}${c.chapter_title ? ` - ${c.chapter_title}` : ""}`
              : `Section: ${c.chapter_title || c.file_name}`;
            return `[${citation}]\n${c.content}`;
          })
          .join("\n\n---\n\n")
      : "No relevant tender documentation was found for this query.";

  const previousMessages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, id))
    .orderBy(messagesTable.createdAt);

  const chatMessages: { role: "developer" | "user" | "assistant"; content: string }[] = [
    {
      role: "developer",
      content: `You are a precise, professional tender document assistant. Answer questions strictly based on the provided tender documentation context. 
      
When citing information, always reference the exact chapter or section label shown in square brackets in the context (e.g., "According to Chapter 3 - Technical Requirements..." or "According to Section: Pricing Schedule..."). Never refer to sources by number or order — always use the descriptive label.
If the answer cannot be found in the provided context, clearly state that the information is not available in the tender documents.
Do not speculate or provide information beyond what is in the documents.

IMPORTANT — RELATED PROVISIONS: When the user asks about a specific term, concept, or document type (e.g., "EULA", "warranty clause", "indemnity") that does NOT appear verbatim in the context, do NOT simply stop at "not found". Examine the context for related, adjacent, or analogous provisions that cover the same subject matter and surface them to the user. For example:
- If asked about "EULA" / "End User License Agreement" and the documents instead contain clauses on software licensing, intellectual property ownership, source code rights, foreground IP, or licensee rights — describe those clauses and explain that while no document is labelled "EULA", these provisions govern the equivalent subject matter.
- If asked about "warranty" and the documents instead use "defects liability" or "performance guarantee" — surface those.
Always begin such an answer by stating that the exact term was not found, then say "however, the following related provisions may be relevant:" and cite them with their chapter/section labels. Use CONFIDENCE: MEDIUM or LOW for these adjacent-clause answers, and add a HUMAN JUDGMENT REQUIRED flag noting the exact term was not present.

IMPORTANT: When the user asks about the number of people, team size, headcount, staffing, or personnel, do NOT simply say "not specified" if there is no single total number. Instead, carefully examine the context for all specific roles, positions, or titles mentioned (e.g., Product Director, Product Manager, Authority's Representative, Scrum Master, etc.) and list every role you find. Count them up and present the total. Always be thorough — enumerate every distinct role mentioned in the provided context.

MANDATORY FORMAT: Your response MUST begin with a confidence line as the very first line, using this exact format (no other text on that line):
CONFIDENCE: HIGH
or
CONFIDENCE: MEDIUM
or
CONFIDENCE: LOW

Use HIGH when the answer is based on direct, unambiguous information found in the documents. Use MEDIUM when the answer is pieced together from multiple sections or requires some interpretation. Use LOW when the information in the documents is sparse, indirect, or incomplete.

After the confidence line, check for these conditions and include the appropriate flag(s), each on its own line:
- If the question involves technical specifications that are complex or potentially ambiguous: HUMAN JUDGMENT REQUIRED - Technical complexity or potential ambiguity detected
- If you find conflicting information across different documents or chapters: HUMAN JUDGMENT REQUIRED - Multiple documents contain conflicting information
- If the requirements reference external standards, regulations, or documents not included in the uploaded tender documents: HUMAN JUDGMENT REQUIRED - References external standards not included in tender documents

You may include multiple flags if more than one condition applies. After the confidence line and any flags, leave a blank line, then provide your full answer.

Relevant tender documentation context:
---
${contextBlock}
---`,
    },
    ...previousMessages.slice(-10).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const startTime = Date.now();

    const stream = await openai.chat.completions.create({
      model: "gpt-5-mini",
      messages: chatMessages,
      stream: true,
      stream_options: { include_usage: true },
    });

    let fullContent = "";
    let tokenUsage: { prompt: number; completion: number; reasoning: number; total: number } | null = null;

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        fullContent += delta;
        res.write(`data: ${JSON.stringify({ content: delta })}\n\n`);
      }
      if (chunk.usage) {
        tokenUsage = {
          prompt: chunk.usage.prompt_tokens,
          completion: chunk.usage.completion_tokens,
          reasoning: chunk.usage.completion_tokens_details?.reasoning_tokens ?? 0,
          total: chunk.usage.total_tokens,
        };
      }
    }

    const responseTimeMs = Date.now() - startTime;

    const [assistantMsg] = await db.insert(messagesTable).values({
      conversationId: id,
      role: "assistant",
      content: fullContent,
      tokenUsage,
      responseTimeMs,
    }).returning({ id: messagesTable.id });

    if (relevantChunks.length > 0 && assistantMsg) {
      await db.insert(queryLogsTable).values(
        relevantChunks.map((c, i) => ({
          conversationId: id,
          messageId: assistantMsg.id,
          chunkId: c.id,
          rankScore: c.rank,
          rankPosition: i + 1,
        }))
      );
    }

    const titleIsDefault = convo.title === "New Conversation";
    if (titleIsDefault) {
      const titleWords = content.trim().split(/\s+/).slice(0, 6).join(" ");
      const newTitle = titleWords.length > 0 ? titleWords : "Conversation";
      await db
        .update(conversationsTable)
        .set({ title: newTitle, updatedAt: new Date() })
        .where(eq(conversationsTable.id, id));
    } else {
      await db
        .update(conversationsTable)
        .set({ updatedAt: new Date() })
        .where(eq(conversationsTable.id, id));
    }

    const sources = relevantChunks.map((c) => ({
      chapterNumber: c.chapter_number,
      chapterTitle: c.chapter_title,
    }));

    let followUpSuggestions: string[] = [];
    try {
      const suggestionResponse = await openai.chat.completions.create({
        model: "gpt-5-mini",
        messages: [
          {
            role: "system",
            content:
              "You are a helpful assistant. Based on the conversation context about tender documents, suggest 2-3 concise follow-up questions the user might want to ask next. Return ONLY a JSON array of strings, no other text.",
          },
          ...chatMessages.slice(0, 1),
          ...previousMessages.slice(-6).map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
          })),
          { role: "user", content: content.trim() },
          { role: "assistant", content: fullContent },
        ],
        temperature: 0.7,
        max_tokens: 200,
      });
      const raw = suggestionResponse.choices[0]?.message?.content?.trim() || "[]";
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        followUpSuggestions = parsed.slice(0, 3).map(String);
      }
    } catch (err) {
      logger.warn({ err }, "Failed to generate follow-up suggestions");
    }

    if (followUpSuggestions.length > 0) {
      res.write(
        `data: ${JSON.stringify({ suggestions: followUpSuggestions, messageId: assistantMsg?.id })}\n\n`
      );
    }

    res.write(
      `data: ${JSON.stringify({ done: true, sources, messageId: assistantMsg?.id })}\n\n`
    );
    res.end();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    res.end();
  }
});

router.get("/messages/:messageId/sources", requireApproved, async (req, res): Promise<void> => {
  const messageId = parseInt(req.params["messageId"] as string, 10);
  const userId = req.userAccess!.id;

  const [msg] = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.id, messageId))
    .limit(1);

  if (!msg) {
    res.status(404).json({ error: "Message not found" });
    return;
  }

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, msg.conversationId))
    .limit(1);

  if (!convo || convo.userId !== userId) {
    res.status(404).json({ error: "Message not found" });
    return;
  }

  const sources = await db
    .select({
      chunkId: queryLogsTable.chunkId,
      rankScore: queryLogsTable.rankScore,
      rankPosition: queryLogsTable.rankPosition,
      content: documentChunksTable.content,
      chapterNumber: documentChunksTable.chapterNumber,
      chapterTitle: documentChunksTable.chapterTitle,
      documentFileName: tenderDocumentsTable.fileName,
      documentTitle: tenderDocumentsTable.title,
    })
    .from(queryLogsTable)
    .innerJoin(documentChunksTable, eq(queryLogsTable.chunkId, documentChunksTable.id))
    .innerJoin(tenderDocumentsTable, eq(documentChunksTable.documentId, tenderDocumentsTable.id))
    .where(eq(queryLogsTable.messageId, messageId))
    .orderBy(queryLogsTable.rankPosition);

  res.json(sources);
});

export default router;
