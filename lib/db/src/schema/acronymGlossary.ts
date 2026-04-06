import { pgTable, serial, text, integer, timestamp, boolean, unique } from "drizzle-orm/pg-core";
import { tenderDocumentsTable } from "./tenderDocuments";

export const acronymGlossaryTable = pgTable("acronym_glossary", {
  id: serial("id").primaryKey(),
  acronym: text("acronym").notNull().unique(),
  fullForm: text("full_form").notNull(),
  seeded: boolean("seeded").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const acronymDocumentSourcesTable = pgTable(
  "acronym_document_sources",
  {
    id: serial("id").primaryKey(),
    glossaryId: integer("glossary_id")
      .notNull()
      .references(() => acronymGlossaryTable.id, { onDelete: "cascade" }),
    documentId: integer("document_id")
      .notNull()
      .references(() => tenderDocumentsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("acronym_document_sources_glossary_document_unique").on(
      table.glossaryId,
      table.documentId,
    ),
  ],
);

export type AcronymGlossaryEntry = typeof acronymGlossaryTable.$inferSelect;
export type AcronymDocumentSource = typeof acronymDocumentSourcesTable.$inferSelect;
