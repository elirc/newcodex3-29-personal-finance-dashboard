import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.netWorthSnapshot.deleteMany();
  await prisma.budget.deleteMany();
  await prisma.categoryRule.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();

  const user = await prisma.user.create({ data: { id: "finance-user-1", email: "finance@example.com", name: "Finance User" } });
  const account = await prisma.account.create({ data: { userId: user.id, name: "Checking", institution: "Demo Bank" } });
  await prisma.categoryRule.createMany({ data: [
    { userId: user.id, pattern: "NETFLIX", category: "Entertainment", priority: 10 },
    { userId: user.id, pattern: "PAYROLL", category: "Income", priority: 10 }
  ] });
  await prisma.budget.create({ data: { userId: user.id, month: "2026-07", category: "Entertainment", limitCents: 7500 } });
  await prisma.transaction.create({
    data: { userId: user.id, accountId: account.id, postedAt: new Date("2026-07-01"), description: "NETFLIX.COM", normalizedName: "NETFLIX COM", amountCents: -2299, category: "Entertainment", sourceFingerprint: "seed-netflix", raw: { source: "seed" } }
  });
}

main().finally(async () => prisma.$disconnect());
