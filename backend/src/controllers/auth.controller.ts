import { Request, Response } from "express";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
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

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, 64, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await derivePassword(password, salt);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex || !/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(hashHex)) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await derivePassword(password, Buffer.from(saltHex, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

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
  const passwordHash = await hashPassword(parsed.data.password);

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
    if (!row || !(await verifyPassword(parsed.data.password, row.password_hash))) {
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
