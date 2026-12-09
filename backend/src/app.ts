import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.routes";
import gameRoutes from "./routes/game.routes";
import { pool } from "./config/database";

const app = express();
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const localOrigins = new Set(["http://localhost:5173", "http://127.0.0.1:5173"]);
    let allowed = localOrigins.has(origin) || origin === process.env.FRONTEND_URL;
    try {
      const parsedOrigin = new URL(origin);
      const host = parsedOrigin.host.toLowerCase();
      allowed = allowed || host === (process.env.VERCEL_URL || "").toLowerCase();
      allowed = allowed || parsedOrigin.hostname.endsWith(".vercel.app");
    } catch { /* Invalid origins are rejected below. */ }
    return callback(allowed ? null : new Error("Origin not allowed by CORS."), allowed);
  },
  credentials: true
}));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

app.get("/api/health", async (_req, res) => {
  try {
    const schema = await pool.query(`select
      to_regclass('public.users') is not null as users,
      to_regclass('public.player_profiles') is not null as player_profiles,
      to_regclass('public.rooms') is not null as rooms,
      to_regclass('public.room_players') is not null as room_players,
      to_regclass('public.rounds') is not null as rounds,
      to_regclass('public.estimates') is not null as estimates,
      to_regclass('public.questions') is not null as questions,
      to_regclass('public.decks') is not null as decks`);
    const missing = Object.entries(schema.rows[0]).filter(([, exists]) => !exists).map(([table]) => table);
    if (missing.length) return res.status(503).json({ status: "error", database: "connected", schema: "incomplete", missing });
    const questionCount = await pool.query("select count(*)::int as count from public.questions");
    return res.json({ status: "ok", service: "estimation-game-backend", database: "connected", schema: "ready", questionCount: questionCount.rows[0].count });
  } catch (error) {
    console.error("Health check database connection failed:", error);
    return res.status(503).json({ status: "error", service: "estimation-game-backend", database: "disconnected" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/rooms", gameRoutes);
app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled API error:", error);
  return res.status(500).json({ error: "Internal server error." });
});
app.use((_req, res) => res.status(404).json({ error: "Route not found." }));

export default app;
