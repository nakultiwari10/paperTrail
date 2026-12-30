// ALL THE RULES LIVE HERE. No database, no screens. Just plain functions.

// ---------- The basic lists ----------
// The 5 steps of an order, in order
export const STAGES = ["RECEIVED", "DOCS_CHECKED", "SUBMITTED", "ISSUED", "DELIVERED"] as const;
export type Stage = (typeof STAGES)[number];

// Nice names to show people
export const STAGE_LABEL: Record<string, string> = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Documents checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On hold",
};

// Each service and how many working days it is allowed
export const SERVICES = {
  POLICE_CERT: { label: "Police certificate", target: 10 },
  APOSTILLE: { label: "Apostille", target: 7 },
  FINGERPRINT: { label: "Fingerprinting", target: 3 },
} as const;
export type ServiceCode = keyof typeof SERVICES;

// What an order looks like (only the parts the rules need)
export interface OrderLike {
  reference: string;
  service: string;
  receivedOn: string; // like "2027-01-11"
  stage: string; // one of STAGES, or "ON_HOLD"
  stageSince: string;
  neededBy: string | null;
  heldFrom: string | null;
  holdReason: string | null;
}

// ---------- Date helpers ----------
// Dates are text like "2027-01-11". We turn them into numbers to do maths.
const DAY = 86_400_000; // milliseconds in one day

const toMs = (s: string): number => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const toStr = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const isWeekday = (ms: number): boolean => {
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday, 6 = Saturday
  return dow !== 0 && dow !== 6;
};

/** Jump forward n working days (Monday to Friday only). */
export function addWorkingDays(date: string, n: number): string {
  let t = toMs(date);
  let left = n;
  while (left > 0) {
    t += DAY; // go to the next day
    if (isWeekday(t)) left--; // count it only if it is Monday to Friday
  }
  return toStr(t);
}

/** How many working days between two dates. Positive if `to` is later, negative if earlier. */
export function workingDaysBetween(from: string, to: string): number {
  const a = toMs(from);
  const b = toMs(to);
  if (a === b) return 0;
  const [lo, hi] = a < b ? [a, b] : [b, a];
  let count = 0;
  for (let t = lo + DAY; t <= hi; t += DAY) if (isWeekday(t)) count++;
  return a < b ? count : -count;
}

// ---------- Due date, late, at risk ----------
/** Day 1 = first working day AFTER the order is received. Due date = the last allowed day. */
export function dueDate(service: string, receivedOn: string): string {
  const svc = SERVICES[service as ServiceCode];
  if (!svc) throw new Error(`Unknown service: ${service}`);
  return addWorkingDays(receivedOn, svc.target);
}

export type DeadlineStatus = "DONE" | "LATE" | "AT_RISK" | "ON_TRACK";

export function deadlineStatus(o: OrderLike, today: string): DeadlineStatus {
  if (o.stage === "DELIVERED") return "DONE"; // delivered orders are never late
  const due = dueDate(o.service, o.receivedOn);
  if (due < today) return "LATE"; // the due date has passed
  if (due <= addWorkingDays(today, 2)) return "AT_RISK"; // due today up to 2 working days ahead
  return "ON_TRACK";
}

/** How many working days late (0 if not late). */
export function daysLate(o: OrderLike, today: string): number {
  if (deadlineStatus(o, today) !== "LATE") return 0;
  return workingDaysBetween(dueDate(o.service, o.receivedOn), today);
}

// ---------- Moving an order (the stage rules) ----------
// Each "plan" function checks the rules and answers either:
//   { ok: true, update, event }  = allowed, here is what to save
//   { ok: false, error }         = not allowed, here is why
export type Plan =
  | {
      ok: true;
      update: { stage: string; heldFrom: string | null; holdReason: string | null; stageSince: string };
      event: { action: "ADVANCE" | "HOLD" | "RESUME"; fromStage: string; toStage: string; note: string | null };
    }
  | { ok: false; error: string };

const fail = (error: string): Plan => ({ ok: false, error });
const stageIndex = (s: string): number => STAGES.indexOf(s as Stage);

/** Move to the next stage, exactly one step. */
export function planAdvance(o: OrderLike, today: string): Plan {
  if (o.stage === "ON_HOLD") return fail("This order is on hold. Take it off hold before moving it.");
  const i = stageIndex(o.stage);
  if (i === -1) return fail(`Unknown stage: ${o.stage}`);
  if (o.stage === "DELIVERED") return fail("This order is already delivered.");
  const next = STAGES[i + 1];
  return {
    ok: true,
    update: { stage: next, heldFrom: null, holdReason: null, stageSince: today },
    event: { action: "ADVANCE", fromStage: o.stage, toStage: next, note: null },
  };
}

/** Put on hold. Needs a reason. Not allowed from Delivered, or if already on hold. */
export function planHold(o: OrderLike, reason: string | undefined, today: string): Plan {
  const why = (reason ?? "").trim();
  if (!why) return fail("A reason is required to put an order on hold.");
  if (o.stage === "ON_HOLD") return fail("This order is already on hold.");
  if (o.stage === "DELIVERED") return fail("A delivered order cannot be put on hold.");
  if (stageIndex(o.stage) === -1) return fail(`Unknown stage: ${o.stage}`);
  return {
    ok: true,
    update: { stage: "ON_HOLD", heldFrom: o.stage, holdReason: why, stageSince: today },
    event: { action: "HOLD", fromStage: o.stage, toStage: "ON_HOLD", note: why },
  };
}

/** Take off hold: go back to the stage it was in before. */
export function planResume(o: OrderLike, today: string): Plan {
  if (o.stage !== "ON_HOLD") return fail("This order is not on hold.");
  const back = o.heldFrom;
  if (!back || stageIndex(back) === -1 || back === "DELIVERED") {
    return fail("This hold has no valid stage to return to. Please fix the data.");
  }
  return {
    ok: true,
    update: { stage: back, heldFrom: null, holdReason: null, stageSince: today },
    event: { action: "RESUME", fromStage: "ON_HOLD", toStage: back, note: null },
  };
}

// ---------- What the customer is allowed to see ----------
const CUSTOMER_MESSAGE: Record<string, string> = {
  RECEIVED: "We have received your order and will start checking your documents soon.",
  DOCS_CHECKED: "We have checked your documents and are getting them ready to submit.",
  SUBMITTED: "Your application has been submitted to the issuing authority. We are waiting for it to be issued.",
  ISSUED: "Your document has been issued and is being prepared for delivery.",
  DELIVERED: "Your document has been delivered. Thank you for using PaperTrail.",
  ON_HOLD:
    "Your order is paused while our team resolves something. We will contact you by email if we need anything from you.",
};

/**
 * Only safe information for customers. We do NOT show: the private hold reason,
 * who changed what, whether we are late, the email, or any other order.
 */
export function customerView(o: OrderLike & { customerName: string }, today: string) {
  const onHold = o.stage === "ON_HOLD";
  const current = onHold ? (o.heldFrom ?? "RECEIVED") : o.stage;
  const idx = Math.max(stageIndex(current), 0);
  const due = dueDate(o.service, o.receivedOn);
  return {
    reference: o.reference,
    firstName: o.customerName.split(" ")[0],
    service: SERVICES[o.service as ServiceCode]?.label ?? o.service,
    onHold,
    message: CUSTOMER_MESSAGE[o.stage] ?? "We are working on your order.",
    steps: STAGES.map((s, i) => ({
      label: STAGE_LABEL[s],
      state: i < idx || o.stage === "DELIVERED" ? "done" : i === idx ? "current" : "todo",
    })),
    // Only promise a date that is still in the future.
    estimatedBy: o.stage !== "DELIVERED" && !onHold && due >= today ? due : null,
  };
}

// ---------- Part 2: which orders to work on first ----------
// How many steps are left from each stage
const STEPS_LEFT: Record<string, number> = { RECEIVED: 4, DOCS_CHECKED: 3, SUBMITTED: 2, ISSUED: 1 };

export interface FocusItem {
  reference: string;
  slack: number;
  deadline: string;
  deadlineKind: "due" | "needed";
  reason: string;
}

/**
 * slack = working days until the deadline minus the steps still to do (one step per day).
 * The deadline is the earlier of our due date and the date the customer needs it.
 * The smallest slack goes first. Held and delivered orders are left out.
 */
export function focusList(orders: OrderLike[], today: string, limit = 10) {
  const open = orders.filter((o) => o.stage !== "DELIVERED" && o.stage !== "ON_HOLD");
  const items = open.map((o) => {
    const due = dueDate(o.service, o.receivedOn);
    const useNeeded = !!o.neededBy && o.neededBy < due;
    const deadline = useNeeded ? (o.neededBy as string) : due;
    const left = workingDaysBetween(today, deadline);
    const slack = left - (STEPS_LEFT[o.stage] ?? 0);
    const late = daysLate(o, today);

    const parts: string[] = [];
    if (late > 0) parts.push(`${late} working day${late === 1 ? "" : "s"} past due`);
    else if (due === today) parts.push("due today");
    if (useNeeded) parts.push(`customer needs it by ${o.neededBy}`);
    if (!late && !useNeeded && due !== today) parts.push(`due ${due}`);
    parts.push(`${STEPS_LEFT[o.stage]} stage${STEPS_LEFT[o.stage] === 1 ? "" : "s"} to go`);

    const item: FocusItem & { receivedOn: string } = {
      reference: o.reference,
      slack,
      deadline,
      deadlineKind: useNeeded ? "needed" : "due",
      reason: parts.join(" · "),
      receivedOn: o.receivedOn,
    };
    return item;
  });

  // Smallest slack first; if tied, the older order first
  items.sort(
    (a, b) => a.slack - b.slack || a.receivedOn.localeCompare(b.receivedOn) || a.reference.localeCompare(b.reference)
  );
  return {
    picked: items.slice(0, limit),
    notPicked: Math.max(items.length - limit, 0),
    onHold: orders.filter((o) => o.stage === "ON_HOLD").length,
  };
}