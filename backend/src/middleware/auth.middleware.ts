
import { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/token";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.access_token;
    if (!token) return res.status(401).json({ error: "Please log in." });
    req.auth = await verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ error: "Session is invalid or expired. Please log in again." });
  }
}
