import { Router } from "express";
import { db } from "@workspace/db";
import {
  bookmarksTable,
  messagesTable,
  conversationsTable,
} from "@workspace/db/schema";
import { eq, and, desc, lt } from "drizzle-orm";
import { requireApproved } from "../middlewares/requireAuth";

const router = Router();

router.get("/bookmarks", requireApproved, async (req, res): Promise<void> => {
  const userId = req.userAccess!.id;

  const bookmarks = await db
    .select({
      id: bookmarksTable.id,
      messageId: bookmarksTable.messageId,
      conversationId: bookmarksTable.conversationId,
      createdAt: bookmarksTable.createdAt,
      messageContent: messagesTable.content,
      messageRole: messagesTable.role,
      conversationTitle: conversationsTable.title,
    })
    .from(bookmarksTable)
    .innerJoin(messagesTable, eq(bookmarksTable.messageId, messagesTable.id))
    .innerJoin(conversationsTable, eq(bookmarksTable.conversationId, conversationsTable.id))
    .where(eq(bookmarksTable.userId, userId))
    .orderBy(desc(bookmarksTable.createdAt));

  const enriched = await Promise.all(
    bookmarks.map(async (bm) => {
      const [userMsg] = await db
        .select({ content: messagesTable.content })
        .from(messagesTable)
        .where(
          and(
            eq(messagesTable.conversationId, bm.conversationId),
            eq(messagesTable.role, "user"),
            lt(messagesTable.id, bm.messageId)
          )
        )
        .orderBy(desc(messagesTable.id))
        .limit(1);
      return {
        ...bm,
        questionContent: userMsg?.content ?? null,
      };
    })
  );

  res.json(enriched);
});

router.post("/bookmarks", requireApproved, async (req, res): Promise<void> => {
  const userId = req.userAccess!.id;
  const { messageId, conversationId } = req.body as {
    messageId: number;
    conversationId: number;
  };

  if (!messageId || !conversationId) {
    res.status(400).json({ error: "messageId and conversationId are required" });
    return;
  }

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, conversationId))
    .limit(1);

  if (!convo || convo.userId !== userId) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const [msg] = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.id, messageId))
    .limit(1);

  if (!msg || msg.conversationId !== conversationId) {
    res.status(404).json({ error: "Message not found in this conversation" });
    return;
  }

  if (msg.role !== "assistant") {
    res.status(400).json({ error: "Only assistant messages can be bookmarked" });
    return;
  }

  const [existing] = await db
    .select()
    .from(bookmarksTable)
    .where(and(eq(bookmarksTable.userId, userId), eq(bookmarksTable.messageId, messageId)))
    .limit(1);

  if (existing) {
    res.json(existing);
    return;
  }

  const [bookmark] = await db
    .insert(bookmarksTable)
    .values({ userId, messageId, conversationId })
    .returning();

  res.status(201).json(bookmark);
});

router.delete("/bookmarks/:id", requireApproved, async (req, res): Promise<void> => {
  const userId = req.userAccess!.id;
  const id = parseInt(req.params["id"] as string, 10);

  const [bookmark] = await db
    .select()
    .from(bookmarksTable)
    .where(eq(bookmarksTable.id, id))
    .limit(1);

  if (!bookmark || bookmark.userId !== userId) {
    res.status(404).json({ error: "Bookmark not found" });
    return;
  }

  await db.delete(bookmarksTable).where(eq(bookmarksTable.id, id));
  res.status(204).end();
});

export default router;
