import { Router } from "express";
import { db } from "@workspace/db";
import {
  userAccessTable,
  tenderDocumentsTable,
  documentChunksTable,
  conversationsTable,
} from "@workspace/db/schema";
import { eq, count } from "drizzle-orm";
import { requireAdmin } from "../middlewares/requireAuth";

const router = Router();

router.get("/admin/users", requireAdmin, async (req, res): Promise<void> => {
  const { status } = req.query as { status?: string };

  let query = db.select().from(userAccessTable).$dynamic();
  if (status) {
    query = query.where(eq(userAccessTable.status, status));
  }

  const users = await query.orderBy(userAccessTable.createdAt);
  res.json(users);
});

router.patch("/admin/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  const { status, role } = req.body as { status?: string; role?: string };

  if (!status && !role) {
    res.status(400).json({ error: "status or role required" });
    return;
  }

  const updates: Record<string, string> = {};
  if (status) updates.status = status;
  if (role) updates.role = role;

  const [updated] = await db
    .update(userAccessTable)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(userAccessTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(updated);
});

router.delete("/admin/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  await db.delete(userAccessTable).where(eq(userAccessTable.id, id));
  res.status(204).end();
});

router.get("/admin/stats", requireAdmin, async (req, res): Promise<void> => {
  const [totalUsers] = await db
    .select({ count: count() })
    .from(userAccessTable);

  const [pendingUsers] = await db
    .select({ count: count() })
    .from(userAccessTable)
    .where(eq(userAccessTable.status, "pending"));

  const [approvedUsers] = await db
    .select({ count: count() })
    .from(userAccessTable)
    .where(eq(userAccessTable.status, "approved"));

  const [totalDocuments] = await db
    .select({ count: count() })
    .from(tenderDocumentsTable);

  const [totalChunks] = await db
    .select({ count: count() })
    .from(documentChunksTable);

  const [totalConversations] = await db
    .select({ count: count() })
    .from(conversationsTable);

  res.json({
    totalUsers: totalUsers.count,
    pendingUsers: pendingUsers.count,
    approvedUsers: approvedUsers.count,
    totalDocuments: totalDocuments.count,
    totalChunks: totalChunks.count,
    totalConversations: totalConversations.count,
  });
});

export default router;
