import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import {
  getAppSettings,
  MAX_USER_REFRESH_COOLDOWN_MINUTES,
  MIN_USER_REFRESH_COOLDOWN_MINUTES,
  updateAppSettings,
} from "@/lib/settings";

export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  registrationEnabled: z.boolean().optional(),
  userRefreshCooldownMinutes: z
    .number()
    .int()
    .min(
      MIN_USER_REFRESH_COOLDOWN_MINUTES,
      `Minimální cooldown je ${MIN_USER_REFRESH_COOLDOWN_MINUTES} minut.`
    )
    .max(
      MAX_USER_REFRESH_COOLDOWN_MINUTES,
      `Maximální cooldown je ${MAX_USER_REFRESH_COOLDOWN_MINUTES} minut.`
    )
    .optional(),
});

export async function GET() {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const settings = await getAppSettings();
    return NextResponse.json({
      settings: {
        registrationEnabled: settings.registrationEnabled,
        userRefreshCooldownMinutes: settings.userRefreshCooldownMinutes,
        updatedAt: settings.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("[api/admin/settings] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst globální nastavení." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const body = await request.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatné nastavení." },
        { status: 400 }
      );
    }

    const updated = await updateAppSettings(parsed.data);
    return NextResponse.json({
      settings: {
        registrationEnabled: updated.registrationEnabled,
        userRefreshCooldownMinutes: updated.userRefreshCooldownMinutes,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("[api/admin/settings] PATCH failed:", error);
    return NextResponse.json(
      { error: "Uložení globálního nastavení se nezdařilo." },
      { status: 500 }
    );
  }
}
