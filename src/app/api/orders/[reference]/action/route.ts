import { NextResponse } from "next/server";
import { applyAction, HttpError, type Action } from "@/lib/service";
import { handle } from "@/lib/http";

export async function POST(req: Request, { params }: { params: { reference: string } }) {
  try {
    const body = await req.json().catch(() => ({}));
    if (!["advance", "hold", "resume"].includes(body.action)) throw new HttpError(400, "Unknown action.");
    const order = await applyAction(params.reference, body.action as Action, body.actor, body.reason);
    return NextResponse.json({ order });
  } catch (e) {
    return handle(e);
  }
}
