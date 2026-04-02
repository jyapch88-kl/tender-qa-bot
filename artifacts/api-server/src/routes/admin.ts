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

const VALID_STATUSES = ["pending", "approved", "revoked"] as const;
const VALID_ROLES = ["respondent", "admin"] as const;
type UserStatus = typeof VALID_STATUSES[number];
type UserRole = typeof VALID_ROLES[number];

router.patch("/admin/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(req.params["id"] as string, 10);
  const { status, role } = req.body as { status?: string; role?: string };

  if (!status && !role) {
    res.status(400).json({ error: "status or role required" });
    return;
  }

  if (status && !(VALID_STATUSES as readonly string[]).includes(status)) {
    res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}` });
    return;
  }

  if (role && !(VALID_ROLES as readonly string[]).includes(role)) {
    res.status(400).json({ error: `Invalid role. Must be one of: ${VALID_ROLES.join(", ")}` });
    return;
  }

  const updates: Partial<{ status: UserStatus; role: UserRole }> = {};
  if (status) updates.status = status as UserStatus;
  if (role) updates.role = role as UserRole;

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
  const [updated] = await db
    .update(userAccessTable)
    .set({ status: "revoked", updatedAt: new Date() })
    .where(eq(userAccessTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }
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
