import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { getBudgetAlerts, upsertBudget } from "./service.js";

const router = Router();

router.put("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = z.object({ month: z.string(), category: z.string(), limitCents: z.number().int().positive() }).parse(req.body);
  res.json({ budget: await upsertBudget(req.user!, input) });
}));

router.get("/alerts", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const month = z.string().parse(req.query.month);
  res.json({ alerts: await getBudgetAlerts(req.user!, month) });
}));

export default router;
