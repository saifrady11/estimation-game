
import { Request, Response } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { pool } from "../config/database";
import { createToken } from "../utils/token";

const registerSchema = z.object({
  email: z.string().email().max(254),
  username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9_]+$/),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(100),
});
const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

function setAuthCookie(res: Response, token: string) {
  const production = process.env.NODE_ENV === "production";
  res.cookie("access_token", token, {
    httpOnly: true, secure: production, sameSite: production ? "none" : "lax",
    maxAge: 2 * 60 * 60 * 1000, path: "/",
  });
}

export async function register(req: Request, res: Response) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid registration details.", details: parsed.error.flatten() });

  const email = parsed.data.email.toLowerCase();
  const username = parsed.data.username.toLowerCase();
  const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query(
      "INSERT INTO public.users (email, username, password_hash) VALUES ($1, $2, $3) RETURNING id, email, username",
      [email, username, passwordHash]
    );
    const user = userResult.rows[0];
    const profileResult = await client.query(
      "INSERT INTO public.player_profiles (user_id, display_name) VALUES ($1, $2) RETURNING id, display_name",
      [user.id, parsed.data.displayName]
    );
    const profile = profileResult.rows[0];
    await client.query("COMMIT");
    const token = await createToken(user.id, profile.id);
    setAuthCookie(res, token);
    return res.status(201).json({ user: { id: user.id, email: user.email, username: user.username, profileId: profile.id, displayName: profile.display_name } });
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error?.code === "23505") return res.status(409).json({ error: "Email or username is already in use." });
    console.error(error);
    return res.status(500).json({ error: "Could not create account." });
  } finally {
    client.release();
  }
}

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password." });
  try {
    const result = await pool.query(
      `SELECT u.id, u.email, u.username, u.password_hash,
              p.id AS profile_id, p.display_name
       FROM public.users u
       JOIN public.player_profiles p ON p.user_id = u.id
       WHERE lower(u.email) = lower($1) LIMIT 1`,
      [parsed.data.email]
    );
    const row = result.rows[0];
    if (!row || !(await argon2.verify(row.password_hash, parsed.data.password))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    const token = await createToken(row.id, row.profile_id);
    setAuthCookie(res, token);
    return res.json({ user: { id: row.id, email: row.email, username: row.username, profileId: row.profile_id, displayName: row.display_name } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Could not log in." });
  }
}

export async function me(req: Request, res: Response) {
  try {
    const result = await pool.query(
      `SELECT u.id, u.email, u.username, p.id AS profile_id, p.display_name
       FROM public.users u JOIN public.player_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND p.id = $2`,
      [req.auth!.userId, req.auth!.profileId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Account not found." });
    const row = result.rows[0];
    return res.json({ user: { id: row.id, email: row.email, username: row.username, profileId: row.profile_id, displayName: row.display_name } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Could not load account." });
  }
}

export function logout(_req: Request, res: Response) {
  res.clearCookie("access_token", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: process.env.NODE_ENV === "production" ? "none" : "lax", path: "/" });
  return res.json({ message: "Logged out." });
}
