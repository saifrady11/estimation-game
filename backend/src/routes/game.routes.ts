import { Router } from "express";
import { createRoom, getRoom, joinRoom } from "../controllers/game.controller";
import { requireAuth } from "../middleware/auth.middleware";

const router = Router();
router.use(requireAuth);
router.post("/", createRoom);
router.post("/join", joinRoom);
router.get("/:code", getRoom);
export default router;
