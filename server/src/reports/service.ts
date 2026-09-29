import { PrismaClient } from "@prisma/client";
import { Resend } from "resend";
import type { SessionUser } from "@learning/shared";
import { getBudgetAlerts } from "../budgets/service.js";

const prisma = new PrismaClient();
const resend = new Resend(process.env.RESEND_API_KEY ?? "re_learning");

export async function getMonthlySummary(actor: SessionUser, month: string) {
  const start = new Date(`${month}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const transactions = await prisma.transaction.findMany({ where: { userId: actor.id, postedAt: { gte: start, lt: end } } });
  const incomeCents = transactions.filter((t) => t.amountCents > 0).reduce((sum, t) => sum + t.amountCents, 0);
  const spendingCents = Math.abs(transactions.filter((t) => t.amountCents < 0).reduce((sum, t) => sum + t.amountCents, 0));
  const byCategory: Record<string, number> = {};
  for (const tx of transactions.filter((t) => t.amountCents < 0)) byCategory[tx.category ?? "Other"] = (byCategory[tx.category ?? "Other"] ?? 0) + Math.abs(tx.amountCents);
  return { month, incomeCents, spendingCents, byCategory, alerts: await getBudgetAlerts(actor, month) };
}

export async function sendMonthlyReport(actor: SessionUser, month: string) {
  const summary = await getMonthlySummary(actor, month);
  return resend.emails.send({
    from: process.env.EMAIL_FROM ?? "finance@example.com",
    to: actor.email,
    subject: `Monthly finance report: ${month}`,
    html: `<pre>${JSON.stringify(summary, null, 2)}</pre>`
  });
}
