import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { importTransactions } from "./service.js";

const router = Router();

router.post("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = z.object({
    accountId: z.string(),
    format: z.enum(["chase", "amex", "generic"]),
    csv: z.string(),
    useAiAssist: z.boolean().optional()
  }).parse(req.body);
  res.status(201).json(await importTransactions(req.user!, input));
}));

export default router;
