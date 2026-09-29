export type Rule = {
  pattern: string;
  category: string;
};

export function categorizeByRules(normalizedName: string, rules: Rule[]): string | null {
  const upper = normalizedName.toUpperCase();
  const match = rules.find((rule) => upper.includes(rule.pattern.toUpperCase()));
  return match?.category ?? null;
}
