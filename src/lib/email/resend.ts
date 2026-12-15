import {
  renderInvitationEmail,
  type InvitationEmailParams,
} from "./invitation-template";

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "PŘEHLED <news@honzaa.cz>";
const DEFAULT_APP_URL = "https://news.honzaa.cz";

export interface SendInvitationEmailInput {
  to: string;
  recipientName?: string | null;
  password: string;
  inviterName?: string | null;
  canManualRefresh?: boolean;
  appUrl?: string;
}

export interface SendInvitationEmailResult {
  sent: boolean;
  id?: string;
  error?: string;
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function getResendFromAddress(): string {
  return process.env.RESEND_FROM?.trim() || DEFAULT_FROM;
}

export function getPublicAppUrl(): string {
  return (
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    DEFAULT_APP_URL
  );
}

export async function sendInvitationEmail(
  input: SendInvitationEmailInput
): Promise<SendInvitationEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      sent: false,
      error: "Odesílání e-mailů není nakonfigurováno (chybí RESEND_API_KEY).",
    };
  }

  const from = getResendFromAddress();
  const templateParams: InvitationEmailParams = {
    recipientEmail: input.to,
    recipientName: input.recipientName,
    password: input.password,
    inviterName: input.inviterName,
    canManualRefresh: input.canManualRefresh,
    appUrl: input.appUrl || getPublicAppUrl(),
  };
  const { subject, html, text } = renderInvitationEmail(templateParams);

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!response.ok) {
      const detail =
        data.message || `Resend API vrátilo HTTP ${response.status}.`;
      console.error("[email/resend] Failed to send invitation:", {
        status: response.status,
        name: data.name,
        message: data.message,
      });
      return {
        sent: false,
        error: `E-mail se nepodařilo odeslat: ${detail}`,
      };
    }

    return { sent: true, id: data.id };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Neznámá chyba spojení s Resend.";
    console.error("[email/resend] Request error:", err);
    return {
      sent: false,
      error: `E-mail se nepodařilo odeslat: ${message}`,
    };
  }
}
