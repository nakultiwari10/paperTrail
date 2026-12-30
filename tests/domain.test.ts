import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addWorkingDays, workingDaysBetween, dueDate, deadlineStatus, daysLate,
  planAdvance, planHold, planResume, customerView, focusList,
  type OrderLike,
} from "../src/lib/domain.ts";

const TODAY = "2027-01-11"; // a Monday
const base: OrderLike = {
  reference: "T-1", service: "POLICE_CERT", receivedOn: "2027-01-04", stage: "RECEIVED",
  stageSince: "2027-01-04", neededBy: null, heldFrom: null, holdReason: null,
};
const mk = (o: Partial<OrderLike>): OrderLike => ({ ...base, ...o });

test("working days skip weekends; day 1 is the first working day AFTER receipt", () => {
  assert.equal(addWorkingDays("2026-12-24", 10), "2027-01-07"); // Thursday + 10
  assert.equal(addWorkingDays("2027-01-08", 1), "2027-01-11"); // Friday -> Monday
  assert.equal(addWorkingDays("2027-01-09", 1), "2027-01-11"); // Saturday -> Monday
  assert.equal(addWorkingDays("2027-01-10", 1), "2027-01-11"); // Sunday -> Monday
});

test("due dates per service", () => {
  assert.equal(dueDate("POLICE_CERT", "2026-12-24"), "2027-01-07");
  assert.equal(dueDate("APOSTILLE", "2026-12-31"), "2027-01-11");
  assert.equal(dueDate("FINGERPRINT", "2027-01-08"), "2027-01-13");
  assert.throws(() => dueDate("NOPE", "2027-01-08"));
});

test("workingDaysBetween can be positive or negative", () => {
  assert.equal(workingDaysBetween("2027-01-11", "2027-01-13"), 2);
  assert.equal(workingDaysBetween("2027-01-13", "2027-01-11"), -2);
  assert.equal(workingDaysBetween("2027-01-08", "2027-01-11"), 1);
  assert.equal(workingDaysBetween("2027-01-11", "2027-01-11"), 0);
});

test("late / at risk / on track / done", () => {
  // find a receivedOn date so that a FINGERPRINT order (3 working days) is due on d
  function receivedFor(d: string): string {
    for (let i = 0; i < 20; i++) {
      const c = new Date(Date.UTC(2027, 0, 11) - i * 86400000).toISOString().slice(0, 10);
      if (dueDate("FINGERPRINT", c) === d) return c;
    }
    throw new Error("no receivedOn found");
  }
  const due = (d: string) => mk({ service: "FINGERPRINT", receivedOn: receivedFor(d) });

  assert.equal(deadlineStatus(due("2027-01-08"), TODAY), "LATE");
  assert.equal(deadlineStatus(due("2027-01-11"), TODAY), "AT_RISK"); // due today
  assert.equal(deadlineStatus(due("2027-01-13"), TODAY), "AT_RISK"); // 2 working days ahead
  assert.equal(deadlineStatus(due("2027-01-14"), TODAY), "ON_TRACK"); // 3 working days ahead
  assert.equal(deadlineStatus(mk({ receivedOn: "2026-12-01", stage: "DELIVERED" }), TODAY), "DONE");
  assert.equal(deadlineStatus(mk({ receivedOn: "2026-12-24", stage: "ON_HOLD", heldFrom: "RECEIVED" }), TODAY), "LATE");
});

test("daysLate counts working days past the due date", () => {
  assert.equal(daysLate(mk({ receivedOn: "2026-12-24" }), TODAY), 2);
  assert.equal(daysLate(mk({ receivedOn: "2027-01-08" }), TODAY), 0);
});

test("advance moves exactly one stage", () => {
  const p = planAdvance(mk({ stage: "RECEIVED" }), TODAY);
  assert.ok(p.ok);
  if (p.ok) {
    assert.equal(p.update.stage, "DOCS_CHECKED");
    assert.equal(p.update.stageSince, TODAY);
    assert.equal(p.event.action, "ADVANCE");
  }
});

test("cannot advance a delivered or held order", () => {
  assert.equal(planAdvance(mk({ stage: "DELIVERED" }), TODAY).ok, false);
  assert.equal(planAdvance(mk({ stage: "ON_HOLD", heldFrom: "RECEIVED" }), TODAY).ok, false);
  assert.equal(planAdvance(mk({ stage: "BOGUS" }), TODAY).ok, false);
});

test("hold needs a reason and is not allowed from Delivered or when already held", () => {
  assert.equal(planHold(mk({}), undefined, TODAY).ok, false);
  assert.equal(planHold(mk({}), "   ", TODAY).ok, false);
  assert.equal(planHold(mk({ stage: "DELIVERED" }), "x", TODAY).ok, false);
  assert.equal(planHold(mk({ stage: "ON_HOLD", heldFrom: "RECEIVED" }), "x", TODAY).ok, false);
  const p = planHold(mk({ stage: "SUBMITTED" }), "  Missing form  ", TODAY);
  assert.ok(p.ok);
  if (p.ok) {
    assert.equal(p.update.heldFrom, "SUBMITTED");
    assert.equal(p.update.holdReason, "Missing form");
  }
});

test("resume goes back to the stage it left; bad data is rejected", () => {
  const p = planResume(mk({ stage: "ON_HOLD", heldFrom: "DOCS_CHECKED", holdReason: "x" }), TODAY);
  assert.ok(p.ok);
  if (p.ok) {
    assert.equal(p.update.stage, "DOCS_CHECKED");
    assert.equal(p.update.holdReason, null);
  }
  assert.equal(planResume(mk({ stage: "RECEIVED" }), TODAY).ok, false);
  assert.equal(planResume(mk({ stage: "ON_HOLD", heldFrom: null }), TODAY).ok, false);
  assert.equal(planResume(mk({ stage: "ON_HOLD", heldFrom: "DELIVERED" }), TODAY).ok, false);
});

test("customer view hides private information", () => {
  const v = customerView(
    { ...mk({ stage: "ON_HOLD", heldFrom: "RECEIVED", holdReason: "Passport scan unreadable" }), customerName: "Lucas Pereira" },
    TODAY
  );
  const json = JSON.stringify(v);
  assert.ok(!json.includes("Passport"));
  assert.ok(!/late/i.test(json));
  assert.equal(v.onHold, true);
  assert.equal(v.estimatedBy, null);
  assert.equal(v.firstName, "Lucas");
});

test("customer view never promises a date in the past", () => {
  const past = customerView({ ...mk({ receivedOn: "2026-12-24", stage: "SUBMITTED" }), customerName: "A B" }, TODAY);
  assert.equal(past.estimatedBy, null);
  const future = customerView({ ...mk({ receivedOn: "2027-01-08", stage: "RECEIVED" }), customerName: "A B" }, TODAY);
  assert.equal(future.estimatedBy, "2027-01-22");
});

test("focus list leaves out held/delivered orders and puts the tightest first", () => {
  const orders = [
    mk({ reference: "OK", receivedOn: "2027-01-08", stage: "SUBMITTED" }),
    mk({ reference: "LATE", receivedOn: "2026-12-24", stage: "SUBMITTED" }),
    mk({ reference: "HELD", receivedOn: "2026-12-01", stage: "ON_HOLD", heldFrom: "RECEIVED" }),
    mk({ reference: "DONE", receivedOn: "2026-12-01", stage: "DELIVERED" }),
    mk({ reference: "NEEDED", service: "FINGERPRINT", receivedOn: "2027-01-08", stage: "RECEIVED", neededBy: "2027-01-12" }),
  ];
  const r = focusList(orders, TODAY, 10);
  assert.deepEqual(r.picked.map((p) => p.reference), ["LATE", "NEEDED", "OK"]);
  assert.equal(r.onHold, 1);
  assert.equal(focusList(orders, TODAY, 2).picked.length, 2);
  assert.equal(focusList(orders, TODAY, 2).notPicked, 1);
});