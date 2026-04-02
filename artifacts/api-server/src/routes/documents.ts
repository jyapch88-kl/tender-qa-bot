import { Router } from "express";
import multer from "multer";
import { db } from "@workspace/db";
import { tenderDocumentsTable, documentChunksTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin, requireApproved } from "../middlewares/requireAuth";
import { parseUploadedFile, createChunks } from "../lib/fileParser";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

router.get("/documents", requireApproved, async (_req, res): Promise<void> => {
  const docs = await db
    .select()
    .from(tenderDocumentsTable)
    .orderBy(tenderDocumentsTable.createdAt);
  res.json(docs);
});

router.post(
  "/documents",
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

      const insertedDocs: { id: number; fileName: string; chunkCount: number }[] = [];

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
          await db.insert(documentChunksTable).values(
            chunks.map((c) => ({
              documentId: doc.id,
              chunkIndex: c.chunkIndex,
              content: c.content,
              chapterNumber: chapterNumber ?? null,
              chapterTitle: chapterTitle ?? null,
            })),
          );
        }

        insertedDocs.push({ id: doc.id, fileName, chunkCount: chunks.length });
      }

      res.json({
        message: `${insertedDocs.length} file(s) processed`,
        documents: insertedDocs,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      res.status(400).json({ error: message });
    }
  },
);

router.delete("/documents/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  await db.delete(tenderDocumentsTable).where(eq(tenderDocumentsTable.id, id));
  res.json({ success: true });
});

export default router;
