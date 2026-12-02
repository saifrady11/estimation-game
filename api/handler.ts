import type { Request, Response } from "express";
import app from "../backend/src/app";

export default function handler(req: Request, res: Response) {
  const incoming = new URL(req.url || "/", "http://vercel.internal");
  const originalPath = incoming.searchParams.get("__path");
  if (!originalPath) {
    return res.status(400).json({ error: "Missing API route path." });
  }
  incoming.searchParams.delete("__path");
  const path = originalPath.startsWith("/") ? originalPath : `/${originalPath}`;
  req.url = `/api${path}${incoming.search}`;
  return app(req, res);
}
