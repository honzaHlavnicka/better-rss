import { NextResponse } from "next/server";
import { runNewsPipeline, startNewsPipelineAsync } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[cron] CRON_SECRET is not configured!");
    return false;
  }
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

async function handleCron(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const isAsync =
    searchParams.get("async") === "1" || searchParams.get("async") === "true";

  try {
    if (isAsync) {
      const started = await startNewsPipelineAsync("cron");
      return NextResponse.json(started, { status: 202 });
    }

    const summary = await runNewsPipeline("cron");
    return NextResponse.json(summary, {
      status: summary.status === "SKIPPED_LOCKED" ? 202 : 200,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pipeline failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
