"use client";
import { Fragment, useCallback, useEffect, useState } from "react";

type Order = {
  reference: string; customerName: string; email: string; serviceLabel: string; receivedOn: string;
  dueDate: string; stage: string; stageLabel: string; stageSince: string; neededBy: string | null;
  heldFromLabel: string | null; holdReason: string | null; status: "DONE" | "LATE" | "AT_RISK" | "ON_TRACK";
  daysLate: number; dataNote: string | null;
};
type Ev = { id: number; action: string; from: string; to: string; note: string | null; actor: string; at: string };

const STAGES = [
  ["RECEIVED", "Received"], ["DOCS_CHECKED", "Documents checked"], ["SUBMITTED", "Submitted"],
  ["ISSUED", "Issued"], ["DELIVERED", "Delivered"], ["ON_HOLD", "On hold"],
];
const STATUS_TEXT = { LATE: "Late", AT_RISK: "At risk", ON_TRACK: "On track", DONE: "Done" } as const;

export default function OpsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [today, setToday] = useState("");
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [actor, setActor] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<Ev[]>([]);

  // remember the person's name between visits
  useEffect(() => { setActor(localStorage.getItem("actor") ?? ""); }, []);

  // load the orders (again whenever a filter changes)
  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (stage) q.set("stage", stage);
    if (status) q.set("status", status);
    const res = await fetch(`/api/orders?${q}`);
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setOrders(data.orders);
    setToday(data.today);
  }, [stage, status]);
  useEffect(() => { load(); }, [load]);

  async function loadHistory(ref: string) {
    const res = await fetch(`/api/orders/${ref}/history`);
    const data = await res.json();
    setHistory(res.ok ? data.events : []);
  }

  // one function for all three buttons: advance, hold, resume
  async function act(ref: string, action: "advance" | "hold" | "resume") {
    setError("");
    let reason: string | undefined;
    if (action === "hold") {
      const r = window.prompt("Reason for putting this order on hold (required):");
      if (r === null) return;
      reason = r;
    }
    localStorage.setItem("actor", actor);
    const res = await fetch(`/api/orders/${ref}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, actor, reason }),
    });
    const data = await res.json();
    if (!res.ok) setError(`${ref}: ${data.error}`); // the server's "no" shows up here
    await load();
    if (open === ref) await loadHistory(ref);
  }

  return (
    <>
      <h1>Orders</h1>
      <p className="sub">
        &quot;Today&quot; is <b>{today || "…"}</b>. Late = past due and not delivered. At risk = due today or within the next 2 working days.
      </p>
      {error && <div className="err">{error}</div>}

      <div className="bar">
        <label>
          Your name (recorded on every change)
          <input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="e.g. Anita" />
        </label>
        <label>
          Stage
          <select value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">All stages</option>
            {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>
          Deadline
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="late">Late</option>
            <option value="at_risk">At risk</option>
            <option value="late_or_at_risk">Late or at risk</option>
          </select>
        </label>
      </div>

      <table>
        <thead>
          <tr><th>Ref</th><th>Customer</th><th>Service</th><th>Stage</th><th>Due</th><th>Deadline</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <Fragment key={o.reference}>
              <tr>
                <td><b>{o.reference}</b></td>
                <td>{o.customerName}<div className="note">{o.email}</div></td>
                <td>{o.serviceLabel}<div className="note">Received {o.receivedOn}</div></td>
                <td>
                  <span className={`badge ${o.stage === "ON_HOLD" ? "hold" : ""}`}>{o.stageLabel}</span>
                  {o.stage === "ON_HOLD" && <div className="note">from {o.heldFromLabel}: {o.holdReason}</div>}
                  <div className="note">since {o.stageSince}</div>
                </td>
                <td>{o.dueDate}{o.neededBy && <div className="note">needed by {o.neededBy}</div>}</td>
                <td>
                  <span className={`badge ${o.status}`}>{STATUS_TEXT[o.status]}</span>
                  {o.status === "LATE" && <div className="note">{o.daysLate} working day{o.daysLate === 1 ? "" : "s"} late</div>}
                  {o.dataNote && <div className="note" title={o.dataNote}>⚠ {o.dataNote}</div>}
                </td>
                <td>
                  <div className="actions">
                    {o.stage !== "ON_HOLD" && o.stage !== "DELIVERED" && <button onClick={() => act(o.reference, "advance")}>Next stage</button>}
                    {o.stage !== "ON_HOLD" && o.stage !== "DELIVERED" && <button className="ghost" onClick={() => act(o.reference, "hold")}>Hold</button>}
                    {o.stage === "ON_HOLD" && <button onClick={() => act(o.reference, "resume")}>Take off hold</button>}
                    <button
                      className="ghost"
                      onClick={async () => {
                        if (open === o.reference) return setOpen(null);
                        setOpen(o.reference);
                        await loadHistory(o.reference);
                      }}
                    >
                      History
                    </button>
                  </div>
                </td>
              </tr>
              {open === o.reference && (
                <tr>
                  <td colSpan={7}>
                    <b>History for {o.reference}</b>
                    <ul className="hist">
                      {history.map((e) => (
                        <li key={e.id}>
                          {new Date(e.at).toLocaleString()} — <b>{e.actor}</b>: {e.action} ({e.from} → {e.to}){e.note ? ` — ${e.note}` : ""}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
          {orders.length === 0 && <tr><td colSpan={7}>No orders match.</td></tr>}
        </tbody>
      </table>
    </>
  );
}