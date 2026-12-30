import { NextResponse } from "next/server";
import { getFocus } from "@/lib/service";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const n = Number(new URL(req.url).searchParams.get("limit") ?? 10);
    return NextResponse.json(await getFocus(Number.isInteger(n) && n > 0 && n <= 100 ? n : 10));
  } catch (e) {
    return handle(e);
  }
}