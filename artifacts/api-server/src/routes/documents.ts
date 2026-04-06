import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { tenderDocumentsTable, documentChunksTable } from "@workspace/db/schema";
import { eq, sql, isNull } from "drizzle-orm";
import { requireAdmin } from "../middlewares/requireAuth";
import { parseUploadedFile, createChunks } from "../lib/fileParser";
import { logger } from "../lib/logger";
import { generateEmbeddings } from "../lib/embeddings";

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
          let embeddings: number[][] = [];
          try {
            embeddings = await generateEmbeddings(chunks.map((c) => c.content));
          } catch (err) {
            logger.error({ err, fileName }, "Failed to generate embeddings during upload, inserting without them");
          }

          for (let i = 0; i < chunks.length; i++) {
            const c = chunks[i];
            const embeddingVal = embeddings[i]
              ? `[${embeddings[i].join(",")}]`
              : null;

            await db.execute(sql`
              INSERT INTO document_chunks (document_id, chunk_index, content, chapter_number, chapter_title, search_vector, embedding)
              VALUES (
                ${doc.id},
                ${c.chunkIndex},
                ${c.content},
                ${chapterNumber},
                ${chapterTitle},
                to_tsvector('english', ${c.content}),
                ${embeddingVal}::vector
              )
            `);
          }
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
    const chunks = await db.execute<{ id: number; content: string }>(sql`
      SELECT id, content FROM document_chunks WHERE embedding IS NULL ORDER BY id
    `);

    const rows = extractRows<{ id: number; content: string }>(chunks);

    if (rows.length === 0) {
      res.json({ processed: 0, total: 0, message: "All chunks already have embeddings" });
      return;
    }

    const BATCH_SIZE = 100;
    let processed = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const texts = batch.map((r: { content: string }) => r.content);

      const embeddings = await generateEmbeddings(texts);

      for (let j = 0; j < batch.length; j++) {
        const embeddingStr = `[${embeddings[j].join(",")}]`;
        await db.execute(sql`
          UPDATE document_chunks SET embedding = ${embeddingStr}::vector WHERE id = ${batch[j].id}
        `);
      }

      processed += batch.length;
      logger.info({ processed, total: rows.length }, "Embedding backfill progress");
    }

    logger.info({ processed, total: rows.length }, "Embedding backfill complete");
    res.json({ processed, total: rows.length, message: `Generated embeddings for ${processed} chunks` });
  } catch (err: unknown) {
    logger.error({ err }, "Embedding backfill failed");
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: message });
  }
});

router.delete("/documents/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
  await db.delete(tenderDocumentsTable).where(eq(tenderDocumentsTable.id, id));
  res.status(204).end();
});

export default router;
