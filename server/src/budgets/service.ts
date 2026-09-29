import { PrismaClient } from "@prisma/client";
import type { SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

export async function upsertBudget(actor: SessionUser, input: { month: string; category: string; limitCents: number }) {
  return prisma.budget.upsert({
    where: { userId_category_month: { userId: actor.id, category: input.category, month: input.month } },
    create: { userId: actor.id, ...input },
    update: { limitCents: input.limitCents }
  });
}

export async function getBudgetAlerts(actor: SessionUser, month: string) {
  const budgets = await prisma.budget.findMany({ where: { userId: actor.id, month } });
  const start = new Date(`${month}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);

  return Promise.all(budgets.map(async (budget) => {
    const spent = await prisma.transaction.aggregate({
      where: { userId: actor.id, category: budget.category, postedAt: { gte: start, lt: end }, amountCents: { lt: 0 } },
      _sum: { amountCents: true }
    });
    const spentCents = Math.abs(spent._sum.amountCents ?? 0);
    return { category: budget.category, limitCents: budget.limitCents, spentCents, overBudget: spentCents > budget.limitCents };
  }));
}
