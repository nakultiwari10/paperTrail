import { NextResponse } from "next/server";
import { listOrders } from "@/lib/service";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(
      await listOrders({ stage: q.get("stage") || undefined, status: q.get("status") || undefined })
    );
  } catch (e) {
    return handle(e);
  }
}
