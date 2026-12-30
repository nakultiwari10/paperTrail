"use client";
import { useState } from "react";

type View = {
  reference: string; firstName: string; service: string; onHold: boolean; message: string;
  steps: { label: string; state: "done" | "current" | "todo" }[]; estimatedBy: string | null;
};

export default function TrackPage() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setView(null);
    const res = await fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference, email }),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setView(data.order);
  }

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <h1>Where is my order?</h1>
      <p className="sub">Enter your order reference and the email you used when you ordered.</p>

      <div className="card">
        <div className="bar" style={{ marginBottom: 0 }}>
          <label>
            Order reference
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="PT-1001" />
          </label>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <button onClick={submit} disabled={!reference || !email}>Check status</button>
        </div>
      </div>

      {error && <div className="err" style={{ marginTop: 16 }}>{error}</div>}

      {view && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>Hi {view.firstName}, here&apos;s your {view.service.toLowerCase()}</h2>
          <div className="note">Order {view.reference}</div>
          <div className="steps">
            {view.steps.map((s) => (
              <div key={s.label} className={`step ${s.state}`}>{s.label}</div>
            ))}
          </div>
          <p>{view.message}</p>
          {view.estimatedBy && <p><b>Expected by:</b> {view.estimatedBy}</p>}
        </div>
      )}
    </div>
  );
}