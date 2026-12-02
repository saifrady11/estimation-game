import { Router } from "express";
import { createRoom, getRoom, joinRoom, revealRound, startRound, submitEstimate } from "../controllers/game.controller";
import { requireAuth } from "../middleware/auth.middleware";

const router = Router();
router.use(requireAuth);
router.post("/", createRoom);
router.post("/join", joinRoom);
router.get("/:code", getRoom);
router.post("/:code/start", startRound);
router.post("/:code/estimate", submitEstimate);
router.post("/:code/reveal", revealRound);
export default router;
