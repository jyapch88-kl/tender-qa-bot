import { integer, pgTable, serial, real, timestamp } from "drizzle-orm/pg-core";
import { conversationsTable } from "./conversations";
import { messagesTable } from "./messages";
import { documentChunksTable } from "./documentChunks";

export const queryLogsTable = pgTable("query_logs", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id")
    .notNull()
    .references(() => conversationsTable.id, { onDelete: "cascade" }),
  messageId: integer("message_id")
    .references(() => messagesTable.id, { onDelete: "cascade" }),
  chunkId: integer("chunk_id")
    .notNull()
    .references(() => documentChunksTable.id, { onDelete: "cascade" }),
  rankScore: real("rank_score").notNull(),
  rankPosition: integer("rank_position").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type QueryLog = typeof queryLogsTable.$inferSelect;
