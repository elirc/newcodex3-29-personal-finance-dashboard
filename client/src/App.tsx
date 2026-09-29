import { useMemo, useState } from "react";

const transactions = [
  { id: "t1", name: "NETFLIX.COM", amountCents: -2299, category: "Entertainment" },
  { id: "t2", name: "PAYROLL", amountCents: 650000, category: "Income" },
  { id: "t3", name: "MARKET BASKET", amountCents: -8421, category: "Groceries" }
];

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export default function App() {
  const [useAiAssist, setUseAiAssist] = useState(false);
  const spending = useMemo(() => Math.abs(transactions.filter((tx) => tx.amountCents < 0).reduce((sum, tx) => sum + tx.amountCents, 0)), []);
  const income = useMemo(() => transactions.filter((tx) => tx.amountCents > 0).reduce((sum, tx) => sum + tx.amountCents, 0), []);

  return (
    <main className="finance-shell">
      <header>
        <h1>Finance Dashboard</h1>
        <label><input type="checkbox" checked={useAiAssist} onChange={(event) => setUseAiAssist(event.target.checked)} /> AI assist</label>
      </header>
      <section className="cards">
        <article><span>Income</span><strong>{formatCents(income)}</strong></article>
        <article><span>Spending</span><strong>{formatCents(spending)}</strong></article>
        <article><span>Net</span><strong>{formatCents(income - spending)}</strong></article>
      </section>
      <section className="transactions">
        <h2>Transactions</h2>
        {transactions.map((tx) => (
          <div className="transaction" key={tx.id}>
            <span>{tx.name}</span>
            <small>{tx.category}</small>
            <strong>{formatCents(tx.amountCents)}</strong>
          </div>
        ))}
      </section>
    </main>
  );
}
