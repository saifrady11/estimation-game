import { Router } from "express";
import { createRoom, finishRoom, getRoom, joinRoom, leaveRoom, revealRound, startRound, submitEstimate } from "../controllers/game.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { asyncHandler } from "../utils/async-handler";

const router = Router();
router.use(requireAuth);
router.post("/", asyncHandler(createRoom));
router.post("/join", asyncHandler(joinRoom));
router.get("/:code", asyncHandler(getRoom));
router.delete("/:code/leave", asyncHandler(leaveRoom));
router.post("/:code/start", asyncHandler(startRound));
router.post("/:code/estimate", asyncHandler(submitEstimate));
router.post("/:code/reveal", asyncHandler(revealRound));
router.post("/:code/finish", asyncHandler(finishRoom));
export default router;
