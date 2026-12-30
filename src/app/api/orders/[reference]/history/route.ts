import { NextResponse } from "next/server";
import { getHistory } from "@/lib/service";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { reference: string } }) {
  try {
    return NextResponse.json({ events: await getHistory(params.reference) });
  } catch (e) {
    return handle(e);
  }
}