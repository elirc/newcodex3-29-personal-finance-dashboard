import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import budgetRoutes from "./budgets/routes.js";
import importRoutes from "./imports/routes.js";
import reportRoutes from "./reports/routes.js";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use((req, _res, next) => {
  req.user = { id: req.header("x-user-id") ?? "finance-user-1", email: req.header("x-user-email") ?? "finance@example.com", roles: ["member"] };
  next();
});
app.get("/health", (_req, res) => res.json({ ok: true, service: "personal-finance-dashboard" }));
app.use("/api/imports", importRoutes);
app.use("/api/budgets", budgetRoutes);
app.use("/api/reports", reportRoutes);
app.use(errorHandler);
app.listen(process.env.PORT ?? 4029, () => console.log("Personal finance API listening"));
