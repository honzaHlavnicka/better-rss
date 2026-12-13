import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";

export const dynamic = "force-dynamic";

async function checkDatabase(): Promise<boolean> {
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch (err) {
    console.error("[health] Database check failed:", err);
    return false;
  }
}

export async function GET() {
  const dbOk = await checkDatabase();
  if (!dbOk) {
    return NextResponse.json(
      { status: "error", db: "down" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { status: "ok", db: "ok" },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function HEAD() {
  const dbOk = await checkDatabase();
  return new NextResponse(null, {
    status: dbOk ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
