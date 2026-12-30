import type { Order } from "@prisma/client";
import { prisma } from "./db";
import { TODAY } from "./config";
import {
  SERVICES, STAGE_LABEL, dueDate, deadlineStatus, daysLate,
  planAdvance, planHold, planResume, customerView, focusList, type ServiceCode,
} from "./domain";

// An error that carries an HTTP status number (400, 404, 409...)
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Turn a database row into what the staff screen needs
export function toOpsView(o: Order) {
  return {
    reference: o.reference,
    customerName: o.customerName,
    email: o.email,
    service: o.service,
    serviceLabel: SERVICES[o.service as ServiceCode]?.label ?? o.service,
    receivedOn: o.receivedOn,
    dueDate: dueDate(o.service, o.receivedOn),
    stage: o.stage,
    stageLabel: STAGE_LABEL[o.stage] ?? o.stage,
    stageSince: o.stageSince,
    neededBy: o.neededBy,
    heldFrom: o.heldFrom,
    heldFromLabel: o.heldFrom ? STAGE_LABEL[o.heldFrom] : null,
    holdReason: o.holdReason,
    status: deadlineStatus(o, TODAY),
    daysLate: daysLate(o, TODAY),
    dataNote: o.dataNote,
  };
}

// The order list, with optional filters
export async function listOrders(filter: { stage?: string; status?: string }) {
  const rows = await prisma.order.findMany({ orderBy: { reference: "asc" } });
  let views = rows.map(toOpsView);
  if (filter.stage) views = views.filter((v) => v.stage === filter.stage);
  if (filter.status === "late") views = views.filter((v) => v.status === "LATE");
  else if (filter.status === "at_risk") views = views.filter((v) => v.status === "AT_RISK");
  else if (filter.status === "late_or_at_risk") views = views.filter((v) => v.status === "LATE" || v.status === "AT_RISK");
  return { today: TODAY, orders: views };
}

export type Action = "advance" | "hold" | "resume";

/** The ONLY way to change an order. The rules are checked here, so nobody can skip them. */
export async function applyAction(reference: string, action: Action, actorRaw: unknown, reason?: unknown) {
  const actor = typeof actorRaw === "string" ? actorRaw.trim() : "";
  if (!actor) throw new HttpError(400, "Please enter your name so the change can be recorded.");
  if (actor.length > 80) throw new HttpError(400, "Name is too long.");

  // A transaction = "do all of this together, or none of it"
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUnique({ where: { reference } });
    if (!o) throw new HttpError(404, "Order not found.");

    // Ask the rules: is this move allowed?
    const plan =
      action === "advance" ? planAdvance(o, TODAY)
      : action === "hold" ? planHold(o, typeof reason === "string" ? reason : undefined, TODAY)
      : planResume(o, TODAY);
    if (!plan.ok) throw new HttpError(409, plan.error);

    // Only save if the stage is still what we read (protects against two people clicking at once)
    const res = await tx.order.updateMany({ where: { id: o.id, stage: o.stage }, data: plan.update });
    if (res.count !== 1) throw new HttpError(409, "Someone else changed this order. Refresh and try again.");

    // Write the diary line: what changed, who did it
    await tx.orderEvent.create({ data: { orderId: o.id, actor, ...plan.event } });

    return toOpsView(await tx.order.findUniqueOrThrow({ where: { id: o.id } }));
  });
}

// The history (diary) of one order, newest first
export async function getHistory(reference: string) {
  const o = await prisma.order.findUnique({
    where: { reference },
    include: { events: { orderBy: { id: "desc" } } },
  });
  if (!o) throw new HttpError(404, "Order not found.");
  return o.events.map((e) => ({
    id: e.id,
    action: e.action,
    from: STAGE_LABEL[e.fromStage] ?? e.fromStage,
    to: STAGE_LABEL[e.toStage] ?? e.toStage,
    note: e.note,
    actor: e.actor,
    at: e.at.toISOString(),
  }));
}

// The customer lookup
export async function trackOrder(referenceRaw: unknown, emailRaw: unknown) {
  const reference = typeof referenceRaw === "string" ? referenceRaw.trim().toUpperCase() : "";
  const email = typeof emailRaw === "string" ? emailRaw.trim().toLowerCase() : "";
  const o = reference && email ? await prisma.order.findUnique({ where: { reference } }) : null;
  // Same message for "no such order" and "wrong email", so nobody can guess which order numbers exist
  if (!o || o.email.trim().toLowerCase() !== email) {
    throw new HttpError(404, "We couldn't find an order matching those details.");
  }
  return customerView(o, TODAY);
}

// Part 2: which orders to work on first
export async function getFocus(limit = 10) {
  const rows = await prisma.order.findMany();
  const r = focusList(rows, TODAY, limit);
  const byRef = new Map(rows.map((o) => [o.reference, o]));
  return {
    today: TODAY,
    ...r,
    picked: r.picked.map((p) => ({
      ...p,
      customerName: byRef.get(p.reference)?.customerName,
      stageLabel: STAGE_LABEL[byRef.get(p.reference)?.stage ?? ""],
    })),
  };
}