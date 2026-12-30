"use client";
import { useEffect, useState } from "react";

type Item = { reference: string; customerName?: string; stageLabel?: string; slack: number; reason: string };
type Data = { today: string; picked: Item[]; notPicked: number; onHold: number };

export default function FocusPage() {
  const [limit, setLimit] = useState(10);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/focus?limit=${limit}`).then(async (r) => {
      const d = await r.json();
      if (r.ok) setData(d);
      else setError(d.error);
    });
  }, [limit]);

  return (
    <>
      <h1>Today&apos;s focus</h1>
      <p className="sub">
        The orders to work on first. Ranked by <b>slack</b>: working days until the deadline minus the stages still to go.
        Lowest slack first; negative means it can&apos;t make the deadline at one stage a day.
      </p>
      {error && <div className="err">{error}</div>}

      <div className="bar">
        <label>
          How many can you do today?
          <input type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Math.max(1, Number(e.target.value) || 1))} />
        </label>
      </div>

      {data && (
        <>
          <table>
            <thead><tr><th>#</th><th>Order</th><th>Customer</th><th>Stage</th><th>Slack</th><th>Why</th></tr></thead>
            <tbody>
              {data.picked.map((p, i) => (
                <tr key={p.reference}>
                  <td>{i + 1}</td>
                  <td><b>{p.reference}</b></td>
                  <td>{p.customerName}</td>
                  <td>{p.stageLabel}</td>
                  <td><span className={`badge ${p.slack < 0 ? "LATE" : p.slack <= 1 ? "AT_RISK" : "ON_TRACK"}`}>{p.slack}</span></td>
                  <td>{p.reason}</td>
                </tr>
              ))}
              {data.picked.length === 0 && <tr><td colSpan={6}>Nothing to work on.</td></tr>}
            </tbody>
          </table>
          <p className="note">
            {data.notPicked} more open order(s) not shown. {data.onHold} order(s) on hold are left out because the team can&apos;t move them today.
          </p>
        </>
      )}
    </>
  );
}