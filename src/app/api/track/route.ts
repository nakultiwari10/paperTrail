import { NextResponse } from "next/server";
import { trackOrder } from "@/lib/service";
import { handle } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ order: await trackOrder(body.reference, body.email) });
  } catch (e) {
    return handle(e);
  }
}