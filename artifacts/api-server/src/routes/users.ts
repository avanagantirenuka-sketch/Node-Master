import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import {
  CreateUserBody,
  UpdateUserBody,
  GetUserParams,
  GetUserResponse,
  UpdateUserParams,
  UpdateUserResponse,
  DeleteUserParams,
  ListUsersResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isUniqueViolation(err: unknown): boolean {
  const getCode = (e: unknown): string | undefined =>
    typeof e === "object" && e !== null && "code" in e
      ? (e as { code?: string }).code
      : undefined;

  if (getCode(err) === "23505") return true;

  const cause = err instanceof Error ? err.cause : undefined;
  return getCode(cause) === "23505";
}

router.get("/users", async (req, res): Promise<void> => {
  const users = await db
    .select()
    .from(usersTable)
    .orderBy(usersTable.id);
  res.json(ListUsersResponse.parse(users));
});

router.post("/users", async (req, res): Promise<void> => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (!EMAIL_RE.test(parsed.data.email)) {
    res.status(400).json({ error: 'A valid "email" string is required.' });
    return;
  }

  try {
    const [user] = await db
      .insert(usersTable)
      .values({
        email: parsed.data.email,
        age: parsed.data.age,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();

    res.status(201).json(GetUserResponse.parse(user));
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({
        error: `A user with email "${parsed.data.email}" already exists.`,
      });
      return;
    }
    req.log.error({ err }, "Failed to create user");
    res.status(500).json({ error: "Internal Server Error" });
  }
});

router.get("/users/:id", async (req, res): Promise<void> => {
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, params.data.id));

  if (!user) {
    res.status(404).json({ error: "User not found." });
    return;
  }

  res.json(GetUserResponse.parse(user));
});

router.patch("/users/:id", async (req, res): Promise<void> => {
  const params = UpdateUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, params.data.id));

  if (!existing) {
    res.status(404).json({ error: "User not found." });
    return;
  }

  const parsed = UpdateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (parsed.data.email !== undefined && !EMAIL_RE.test(parsed.data.email)) {
    res.status(400).json({ error: 'A valid "email" string is required.' });
    return;
  }

  try {
    const [user] = await db
      .update(usersTable)
      .set({
        ...(parsed.data.email !== undefined && { email: parsed.data.email }),
        ...(parsed.data.age !== undefined && { age: parsed.data.age }),
        ...(parsed.data.isActive !== undefined && {
          isActive: parsed.data.isActive,
        }),
      })
      .where(eq(usersTable.id, params.data.id))
      .returning();

    res.json(UpdateUserResponse.parse(user));
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({
        error: `A user with email "${parsed.data.email}" already exists.`,
      });
      return;
    }
    req.log.error({ err }, "Failed to update user");
    res.status(500).json({ error: "Internal Server Error" });
  }
});

router.delete("/users/:id", async (req, res): Promise<void> => {
  const params = DeleteUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [user] = await db
    .delete(usersTable)
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!user) {
    res.status(404).json({ error: "User not found." });
    return;
  }

  res.sendStatus(204);
});

export default router;
