import { pgTable, serial, text, integer, customType } from "drizzle-orm/pg-core";
import { tenderDocumentsTable } from "./tenderDocuments";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

const vector = customType<{ data: number[] }>({
  dataType() {
    return "vector(1536)";
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: unknown): number[] {
    if (typeof value === "string") {
      return value
        .replace(/^\[/, "")
        .replace(/\]$/, "")
        .split(",")
        .map(Number);
    }
    return value as number[];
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
  embedding: vector("embedding"),
});

export const insertDocumentChunkSchema = createInsertSchema(documentChunksTable).omit({
  id: true,
  searchVector: true,
  embedding: true,
});

export type InsertDocumentChunk = z.infer<typeof insertDocumentChunkSchema>;
export type DocumentChunk = typeof documentChunksTable.$inferSelect;
