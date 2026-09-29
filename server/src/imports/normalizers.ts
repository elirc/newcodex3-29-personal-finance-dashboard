import crypto from "node:crypto";
import { parse } from "csv-parse/sync";
import { ValidationError } from "@learning/shared";

export type BankFormat = "chase" | "amex" | "generic";
export type NormalizedTransaction = {
  postedAt: Date;
  description: string;
  normalizedName: string;
  amountCents: number;
  fingerprint: string;
  raw: Record<string, string>;
};

function centsFromDecimal(value: string): number {
  const cleaned = value.replace(/[$,]/g, "").trim();
  const sign = cleaned.startsWith("-") ? -1 : 1;
  const [dollars, cents = "00"] = cleaned.replace("-", "").split(".");
  return sign * (Number(dollars) * 100 + Number(cents.padEnd(2, "0").slice(0, 2)));
}

function fingerprint(parts: string[]) {
  return crypto.createHash("sha256").update(parts.join("|")).digest("hex");
}

export function parseBankCsv(csv: string, format: BankFormat): NormalizedTransaction[] {
  const rows = parse(csv, { columns: true, skip_empty_lines: true, trim: true }) as Record<string, string>[];
  return rows.map((row) => normalizeRow(row, format));
}

export function normalizeRow(row: Record<string, string>, format: BankFormat): NormalizedTransaction {
  const date = format === "amex" ? row.Date : row["Transaction Date"] ?? row.Date;
  const description = format === "chase" ? row.Description : row.Description ?? row.Merchant;
  const amount = format === "chase" ? row.Amount : row.Amount ?? row["Transaction Amount"];
  if (!date || !description || !amount) throw new ValidationError("CSV row is missing required fields", { row });

  const postedAt = new Date(date);
  if (Number.isNaN(postedAt.getTime())) throw new ValidationError("CSV row has invalid date", { date });
  const amountCents = centsFromDecimal(amount);
  const normalizedName = description.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  return {
    postedAt,
    description,
    normalizedName,
    amountCents,
    fingerprint: fingerprint([postedAt.toISOString().slice(0, 10), normalizedName, String(amountCents)]),
    raw: row
  };
}
