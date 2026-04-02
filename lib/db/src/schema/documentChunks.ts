import { pgTable, serial, text, integer, customType } from "drizzle-orm/pg-core";
import { tenderDocumentsTable } from "./tenderDocuments";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const documentChunksTable = pgTable("document_chunks", {
  id: serial("id").primaryKey(),
  documentId: integer("document_id")
    .notNull()
    .references(() => tenderDocumentsTable.id, { onDelete: "cascade" }),
  chunkIndex: integer("chunk_index").notNull(),
  content: text("content").notNull(),
  chapterNumber: text("chapter_number"),
  chapterTitle: text("chapter_title"),
  searchVector: tsvector("search_vector"),
});

export const insertDocumentChunkSchema = createInsertSchema(documentChunksTable).omit({
  id: true,
  searchVector: true,
});

export type InsertDocumentChunk = z.infer<typeof insertDocumentChunkSchema>;
export type DocumentChunk = typeof documentChunksTable.$inferSelect;
