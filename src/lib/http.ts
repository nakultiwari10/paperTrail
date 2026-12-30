import { NextResponse } from "next/server";
import { HttpError } from "./service";

export function handle(err: unknown) {
  if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(err);
  return NextResponse.json({ error: "Something went wrong on our side." }, { status: 500 });
}