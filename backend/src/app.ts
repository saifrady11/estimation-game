import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.routes";
import gameRoutes from "./routes/game.routes";
import { pool } from "./config/database";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.json({ status: "ok", service: "estimation-game-backend", database: "connected" });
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
