import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { tenderDocumentsTable, documentChunksTable } from "@workspace/db/schema";
import { eq, sql, isNull } from "drizzle-orm";
import { requireAdmin } from "../middlewares/requireAuth";
import { parseUploadedFile, createChunks } from "../lib/fileParser";
import { generateEmbedding, generateEmbeddings } from "../lib/embeddings";
import { extractAcronymsFromChunks } from "../lib/acronymExtractor";
import { upsertAcronymsForDocument, removeAcronymsForDocument } from "../lib/acronymGlossary";
import { logger } from "../lib/logger";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: T[] }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

const CHAPTER_FILENAME_REGEX = /Chapter\s+(\d+(?:[A-Za-z]|\.\d+)*)\s*[-–—]\s*(.+?)(?:_v\d+)?\.(?:pdf|xlsx|docx)$/i;

function extractChapterFromFilename(fileName: string): { chapterNumber: string; chapterTitle: string } | null {
  const match = fileName.match(CHAPTER_FILENAME_REGEX);
  if (!match) return null;
  return { chapterNumber: match[1], chapterTitle: match[2].trim() };
}

router.get("/documents", requireAdmin, async (_req, res): Promise<void> => {
  const docs = await db
    .select()
    .from(tenderDocumentsTable)
    .orderBy(tenderDocumentsTable.createdAt);
  res.json(docs);
});

router.post(
  "/documents/upload",
  requireAdmin,
  upload.single("file"),
  async (req, res): Promise<void> => {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

    const { chapterNumber: manualChapterNum, chapterTitle: manualChapterTitle } = req.body as {
      chapterNumber?: string;
      chapterTitle?: string;
    };

    try {
      const parsed = await parseUploadedFile(req.file.buffer, req.file.originalname);

      if (parsed.length === 0) {
        res.status(400).json({ error: "No supported files found in upload" });
        return;
      }

      const insertedDocs: typeof tenderDocumentsTable.$inferSelect[] = [];

      for (const { fileName, text } of parsed) {
        const chunks = createChunks(text);

        const extracted = extractChapterFromFilename(fileName);
        const chapterNumber = manualChapterNum || extracted?.chapterNumber || null;
        const chapterTitle = manualChapterTitle || extracted?.chapterTitle || null;

        const [doc] = await db
          .insert(tenderDocumentsTable)
          .values({
            title: chapterTitle ?? fileName,
            chapterNumber,
            chapterTitle,
            fileName,
            chunkCount: chunks.length,
          })
          .returning();

        if (chunks.length > 0) {
          const chunkIds: number[] = [];
          for (let i = 0; i < chunks.length; i++) {
            const c = chunks[i];
            const insertResult = await db.execute<{ id: number }>(sql`
              INSERT INTO document_chunks (document_id, chunk_index, content, chapter_number, chapter_title, search_vector)
              VALUES (
                ${doc.id},
                ${c.chunkIndex},
                ${c.content},
                ${chapterNumber},
                ${chapterTitle},
                to_tsvector('english', ${c.content})
              )
              RETURNING id
            `);
            const rows = extractRows<{ id: number }>(insertResult);
            if (rows.length > 0) chunkIds.push(rows[0].id);
          }

          try {
            const texts = chunks.map(c => c.content);
            const embeddings = await generateEmbeddings(texts);
            for (let i = 0; i < chunkIds.length && i < embeddings.length; i++) {
              const vecStr = `[${embeddings[i].join(",")}]`;
              await db.execute(sql`
                UPDATE document_chunks SET embedding = ${vecStr}::vector WHERE id = ${chunkIds[i]}
              `);
            }
            logger.info({ docId: doc.id, embeddingsGenerated: embeddings.length }, "Embeddings generated for uploaded document");
          } catch (embErr) {
            logger.warn({ err: embErr, docId: doc.id }, "Failed to generate embeddings during upload, FTS still available");
          }
        }

        try {
          const acronyms = extractAcronymsFromChunks(chunks);
          if (acronyms.size > 0) {
            await upsertAcronymsForDocument(acronyms, doc.id);
            logger.info({ docId: doc.id, acronymsFound: acronyms.size }, "Acronyms extracted from uploaded document");
          }
        } catch (acronymErr) {
          logger.warn({ err: acronymErr, docId: doc.id }, "Failed to extract acronyms from document");
        }

        insertedDocs.push(doc);
      }

      res.status(201).json({
        filesProcessed: insertedDocs.length,
        documents: insertedDocs,
        message: `${insertedDocs.length} file(s) processed successfully`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      res.status(400).json({ error: message });
    }
  },
);

router.post("/admin/documents/backfill-chapters", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const docs = await db
      .select()
      .from(tenderDocumentsTable)
      .where(isNull(tenderDocumentsTable.chapterNumber));

    let updated = 0;

    for (const doc of docs) {
      const extracted = extractChapterFromFilename(doc.fileName);
      if (!extracted) continue;

      await db
        .update(tenderDocumentsTable)
        .set({
          chapterNumber: extracted.chapterNumber,
          chapterTitle: extracted.chapterTitle,
          title: extracted.chapterTitle,
        })
        .where(eq(tenderDocumentsTable.id, doc.id));

      await db
        .update(documentChunksTable)
        .set({
          chapterNumber: extracted.chapterNumber,
          chapterTitle: extracted.chapterTitle,
        })
        .where(eq(documentChunksTable.documentId, doc.id));

      updated++;
    }

    logger.info({ updated, total: docs.length }, "Chapter metadata backfill complete");
    res.json({ updated, total: docs.length, message: `Updated ${updated} of ${docs.length} documents` });
  } catch (err: unknown) {
    logger.error({ err }, "Chapter backfill failed");
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: message });
  }
});

router.post("/admin/documents/backfill-embeddings", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const chunksResult = await db.execute<{ id: number; content: string }>(sql`
      SELECT id, content FROM document_chunks WHERE embedding IS NULL
    `);
    const chunks = extractRows<{ id: number; content: string }>(chunksResult);

    if (chunks.length === 0) {
      res.json({ processed: 0, total: 0, message: "All chunks already have embeddings" });
      return;
    }

    const texts = chunks.map(c => c.content);
    const embeddings = await generateEmbeddings(texts);

    let processed = 0;
    for (let i = 0; i < chunks.length && i < embeddings.length; i++) {
      const vecStr = `[${embeddings[i].join(",")}]`;
      await db.execute(sql`
        UPDATE document_chunks SET embedding = ${vecStr}::vector WHERE id = ${chunks[i].id}
      `);
      processed++;
    }

    logger.info({ processed, total: chunks.length }, "Embedding backfill complete");
    res.json({ processed, total: chunks.length, message: `Generated embeddings for ${processed} of ${chunks.length} chunks` });
  } catch (err: unknown) {
    logger.error({ err }, "Embedding backfill failed");
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: message });
  }
});

router.delete("/documents/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  await removeAcronymsForDocument(id);
  await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
  await db.delete(tenderDocumentsTable).where(eq(tenderDocumentsTable.id, id));
  res.status(204).end();
});

export default router;
