import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { tenderDocumentsTable, documentChunksTable } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "../middlewares/requireAuth";
import { parseUploadedFile, createChunks } from "../lib/fileParser";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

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

    const { chapterNumber, chapterTitle } = req.body as {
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

        const [doc] = await db
          .insert(tenderDocumentsTable)
          .values({
            title: chapterTitle ?? fileName,
            chapterNumber: chapterNumber ?? null,
            chapterTitle: chapterTitle ?? null,
            fileName,
            chunkCount: chunks.length,
          })
          .returning();

        if (chunks.length > 0) {
          for (const c of chunks) {
            await db.execute(sql`
              INSERT INTO document_chunks (document_id, chunk_index, content, chapter_number, chapter_title, search_vector)
              VALUES (
                ${doc.id},
                ${c.chunkIndex},
                ${c.content},
                ${chapterNumber ?? null},
                ${chapterTitle ?? null},
                to_tsvector('english', ${c.content})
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

router.delete("/documents/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  await db.delete(documentChunksTable).where(eq(documentChunksTable.documentId, id));
  await db.delete(tenderDocumentsTable).where(eq(tenderDocumentsTable.id, id));
  res.status(204).end();
});

export default router;
