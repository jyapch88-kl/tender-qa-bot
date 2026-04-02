import { Router } from "express";
import { db } from "@workspace/db";
import { userAccessTable } from "@workspace/db/schema";
import { eq, count } from "drizzle-orm";
import { getAuth, clerkClient } from "@clerk/express";

const router = Router();

router.get("/me", async (req, res): Promise<void> => {
  const auth = getAuth(req);
  if (!auth.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let [user] = await db
    .select()
    .from(userAccessTable)
    .where(eq(userAccessTable.clerkUserId, auth.userId))
    .limit(1);

  if (!user) {
    const clerkUser = await clerkClient.users.getUser(auth.userId);
    const email = clerkUser.emailAddresses[0]?.emailAddress ?? "";
    const firstName = clerkUser.firstName ?? "";
    const lastName = clerkUser.lastName ?? "";

    const [totalCount] = await db
      .select({ count: count() })
      .from(userAccessTable);

    const isFirstUser = totalCount.count === 0;

    [user] = await db
      .insert(userAccessTable)
      .values({
        clerkUserId: auth.userId,
        email,
        firstName,
        lastName,
        role: isFirstUser ? "admin" : "respondent",
        status: isFirstUser ? "approved" : "pending",
      })
      .returning();
  }

  res.json({
    id: user.id,
    clerkUserId: user.clerkUserId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  });
});

export default router;
