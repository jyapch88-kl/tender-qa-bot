import { type Request, type Response, type NextFunction } from "express";
import { db } from "@workspace/db";
import { userAccessTable } from "@workspace/db/schema";
import { eq, count } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import type { UserAccess } from "@workspace/db";

declare global {
  namespace Express {
    interface Request {
      userAccess?: UserAccess;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req);
  if (!auth.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const [user] = await db
    .select()
    .from(userAccessTable)
    .where(eq(userAccessTable.clerkUserId, auth.userId))
    .limit(1);

  if (!user) {
    res.status(403).json({ error: "User not registered" });
    return;
  }

  if (user.status === "revoked") {
    res.status(403).json({ error: "Access revoked" });
    return;
  }

  req.userAccess = user;
  next();
}

export async function requireApproved(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await requireAuth(req, res, async () => {
    if (req.userAccess?.status !== "approved") {
      res.status(403).json({ error: "Account pending approval" });
      return;
    }
    next();
  });
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await requireApproved(req, res, async () => {
    if (req.userAccess?.role !== "admin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  });
}
