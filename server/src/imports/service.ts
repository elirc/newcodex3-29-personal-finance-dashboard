import { PrismaClient } from "@prisma/client";
import type { SessionUser } from "@learning/shared";
import { suggestCategoryWithLlm } from "../llm/categorize.js";
import { categorizeByRules } from "../rules/engine.js";
import { parseBankCsv, type BankFormat } from "./normalizers.js";

const prisma = new PrismaClient();

export async function importTransactions(actor: SessionUser, input: { accountId: string; format: BankFormat; csv: string; useAiAssist?: boolean }) {
  const account = await prisma.account.findFirst({ where: { id: input.accountId, userId: actor.id } });
  if (!account) throw new Error("Account not found");
  const rows = parseBankCsv(input.csv, input.format);
  const rules = await prisma.categoryRule.findMany({ where: { userId: actor.id }, orderBy: { priority: "asc" } });
  const categories = [...new Set(rules.map((rule) => rule.category).concat(["Dining", "Housing", "Income", "Transport", "Shopping", "Utilities", "Other"]))];
  let inserted = 0;
  let skipped = 0;

  for (const row of rows) {
    const existing = await prisma.transaction.findUnique({ where: { userId_sourceFingerprint: { userId: actor.id, sourceFingerprint: row.fingerprint } } });
    if (existing) {
      skipped += 1;
      continue;
    }
    const ruleCategory = categorizeByRules(row.normalizedName, rules);
    const aiCategory = ruleCategory ? null : input.useAiAssist ? await suggestCategoryWithLlm({ description: row.description, amountCents: row.amountCents, categories }) : null;
    await prisma.transaction.create({
      data: {
        userId: actor.id,
        accountId: account.id,
        postedAt: row.postedAt,
        description: row.description,
        normalizedName: row.normalizedName,
        amountCents: row.amountCents,
        sourceFingerprint: row.fingerprint,
        category: ruleCategory ?? aiCategory ?? "Other",
        raw: row.raw
      }
    });
    inserted += 1;
  }

  return { inserted, skipped };
}
