import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const tenderDocumentsTable = pgTable("tender_documents", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  chapterNumber: text("chapter_number"),
  chapterTitle: text("chapter_title"),
  fileName: text("file_name").notNull(),
  chunkCount: integer("chunk_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertTenderDocumentSchema = createInsertSchema(tenderDocumentsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertTenderDocument = z.infer<typeof insertTenderDocumentSchema>;
export type TenderDocument = typeof tenderDocumentsTable.$inferSelect;
