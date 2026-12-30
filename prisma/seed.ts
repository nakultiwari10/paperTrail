import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SERVICES, STAGES } from "../src/lib/domain.ts";

const prisma = new PrismaClient();

type Raw = {
  reference: string; customerName: string; email: string; service: string; receivedOn: string;
  stage: string; stageSince: string; neededBy: string | null; heldFrom: string | null; holdReason: string | null;
};

async function main() {
  const raw: Raw[] = JSON.parse(readFileSync(join(process.cwd(), "data", "orders.json"), "utf8"));

  // Start clean so you can run this as many times as you like
  await prisma.orderEvent.deleteMany();
  await prisma.order.deleteMany();

  for (const r of raw) {
    const notes: string[] = [];

    if (!(r.service in SERVICES)) throw new Error(`${r.reference}: unknown service ${r.service}`);
    if (r.stage !== "ON_HOLD" && !STAGES.includes(r.stage as never)) {
      throw new Error(`${r.reference}: unknown stage ${r.stage}`);
    }

    // Clean the email: "Mei.Tanaka@Example.com " -> "mei.tanaka@example.com"
    const email = r.email.trim().toLowerCase();
    if (email !== r.email) notes.push("Email address was cleaned (spaces/capitals) on import.");

    // Look for a possible duplicate: same customer, service and date
    const dup = raw.find(
      (o) =>
        o.reference !== r.reference &&
        o.email.trim().toLowerCase() === email &&
        o.service === r.service &&
        o.receivedOn === r.receivedOn
    );
    if (dup) notes.push(`Possible duplicate of ${dup.reference} (same customer, service and date). Kept both; not merged.`);

    // On hold but no reason in the data
    let holdReason = r.holdReason;
    if (r.stage === "ON_HOLD" && !holdReason?.trim()) {
      holdReason = "Reason not recorded (legacy data)";
      notes.push("On hold with no reason in the imported data. New holds always need a reason.");
    }

    await prisma.order.create({
      data: {
        reference: r.reference,
        customerName: r.customerName.trim(),
        email,
        service: r.service,
        receivedOn: r.receivedOn,
        stage: r.stage,
        stageSince: r.stageSince,
        neededBy: r.neededBy,
        heldFrom: r.heldFrom,
        holdReason,
        dataNote: notes.length ? notes.join(" ") : null,
        // the first line of each order's history
        events: {
          create: { action: "IMPORTED", fromStage: r.stage, toStage: r.stage, note: "Loaded from sample data", actor: "system" },
        },
      },
    });
  }
  console.log(`Seeded ${raw.length} orders.`);
}

main().finally(() => prisma.$disconnect());