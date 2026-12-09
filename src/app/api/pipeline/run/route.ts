import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { runNewsPipeline } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runNewsPipeline("manual");
    return NextResponse.json(summary, {
      status: summary.status === "SKIPPED_LOCKED" ? 202 : 200,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Spuštění pipeline se nezdařilo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
