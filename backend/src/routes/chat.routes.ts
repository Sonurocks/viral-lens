import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { askQuestion } from "../services/rag.service";

export const chatRouter = Router();

chatRouter.use(requireAuth);

const askSchema = z.object({
  question: z.string().min(1, "Ask a question").max(2000),
});

chatRouter.post("/", asyncHandler(async (req, res) => {
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }
  const result = await askQuestion(req.user!.id, parsed.data.question.trim());
  res.json(result);
}));
