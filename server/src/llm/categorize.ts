export async function suggestCategoryWithLlm(input: { description: string; amountCents: number; categories: string[] }): Promise<string | null> {
  if (!process.env.LLM_API_URL) return null;
  const response = await fetch(process.env.LLM_API_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.LLM_API_KEY ?? ""}` },
    body: JSON.stringify({
      task: "categorize_transaction",
      description: input.description,
      amountCents: input.amountCents,
      allowedCategories: input.categories
    })
  });
  if (!response.ok) return null;
  const data = await response.json() as { category?: string };
  return data.category && input.categories.includes(data.category) ? data.category : null;
}
