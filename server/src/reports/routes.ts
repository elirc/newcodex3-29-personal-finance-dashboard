import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { getMonthlySummary, sendMonthlyReport } from "./service.js";

const router = Router();

router.get("/monthly", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const month = z.string().parse(req.query.month);
  res.json(await getMonthlySummary(req.user!, month));
}));

router.post("/monthly/send", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const month = z.string().parse(req.body.month);
  res.json(await sendMonthlyReport(req.user!, month));
}));

export default router;
