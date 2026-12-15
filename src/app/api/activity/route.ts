import { NextResponse } from "next/server";
import { z } from "zod";
import { logUserActivity } from "@/lib/activity";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const clientActivitySchema = z.object({
  eventType: z.enum(["PAGE_VIEW", "FEED_VIEW"]),
  path: z.string().trim().min(1).max(300),
  detail: z.string().trim().max(300).optional().nullable(),
});

export async function POST(request: Request) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const body = await request.json();
    const parsed = clientActivitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Neplatný formát události." },
        { status: 400 }
      );
    }

    await logUserActivity({
      userId: authResult.user.id,
      eventType: parsed.data.eventType,
      path: parsed.data.path,
      detail: parsed.data.detail ?? null,
      headers: request.headers,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("[api/activity] POST failed:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
