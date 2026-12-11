import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { startNewsPipelineAsync } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await startNewsPipelineAsync("manual");
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Spuštění pipeline se nezdařilo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
