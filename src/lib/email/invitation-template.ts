export interface InvitationEmailParams {
  recipientEmail: string;
  recipientName?: string | null;
  password: string;
  inviterName?: string | null;
  appUrl: string;
  canManualRefresh?: boolean;
}

export interface RenderedInvitationEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeAppUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return "https://news.honzaa.cz";
}

export function renderInvitationEmail(
  params: InvitationEmailParams
): RenderedInvitationEmail {
  const appUrl = normalizeAppUrl(params.appUrl);
  const loginUrl = `${appUrl}/login`;
  const recipientNameClean = params.recipientName?.trim() || "";
  const inviterClean = params.inviterName?.trim() || "";

  const greetingText = recipientNameClean
    ? `Dobrý den, ${recipientNameClean},`
    : "Dobrý den,";

  const introText = inviterClean
    ? `${inviterClean} vás zve k vyzkoušení soukromé zpravodajské platformy PŘEHLED — přehledného denního souhrnu zpráv bez clickbaitu a zbytečného šumu.`
    : "Někdo vás zve k vyzkoušení soukromé zpravodajské platformy PŘEHLED — přehledného denního souhrnu zpráv bez clickbaitu a zbytečného šumu.";

  const refreshNote = params.canManualRefresh
    ? "Zprávy se aktualizují automaticky několikrát denně. Váš účet má navíc povolenou ruční aktualizaci — každé její spuštění ale volá placené AI rozhraní a stojí peníze, proto ji prosím používejte jen výjimečně, když to opravdu potřebujete."
    : "Zprávy se aktualizují automaticky v pravidelných intervalech během dne. Každé zpracování a ruční aktualizace spotřebovává placené AI rozhraní a stojí peníze, proto není potřeba přehled aktualizovat příliš často — automatický plán bohatě stačí.";

  const displayNameCell = recipientNameClean || "Nenastaveno";

  const safeGreeting = escapeHtml(greetingText);
  const safeIntro = escapeHtml(introText);
  const safeEmail = escapeHtml(params.recipientEmail);
  const safeName = escapeHtml(displayNameCell);
  const safePassword = escapeHtml(params.password);
  const safeLoginUrl = escapeHtml(loginUrl);
  const safeDisplayUrl = escapeHtml(appUrl.replace(/^https?:\/\//, ""));
  const safeRefreshNote = escapeHtml(refreshNote);

  const subject = "Pozvánka do PŘEHLEDU";

  const html = `<!DOCTYPE html>
<html lang="cs">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF9F6;color:#141413;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    Pozvánka k vyzkoušení zpravodajské platformy PŘEHLED a vaše přihlašovací údaje.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FAF9F6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E6E4DD;">
          <!-- Masthead -->
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #E6E4DD;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="bottom">
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:600;letter-spacing:0.14em;line-height:1.1;color:#141413;">
                      PŘEHLED
                    </div>
                    <div style="margin-top:8px;width:44px;height:2px;background-color:#B9382C;font-size:0;line-height:0;">&nbsp;</div>
                  </td>
                  <td align="right" valign="bottom" style="font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#7C7A74;">
                    POZVÁNKA
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Intro -->
          <tr>
            <td style="padding:28px 32px 8px 32px;">
              <h1 style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:500;line-height:1.3;color:#141413;">
                ${safeGreeting}
              </h1>
              <p style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:#141413;">
                ${safeIntro}
              </p>
              <p style="margin:0;font-size:14px;line-height:1.65;color:#575652;">
                Připravili jsme pro vás přístup, ale používání je čistě dobrovolné — berte to prosím jen jako nezávaznou pozvánku. Pokud vás služba nezaujme, klidně tento e-mail ignorujte.
              </p>
            </td>
          </tr>

          <!-- Credentials Table -->
          <tr>
            <td style="padding:20px 32px 8px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E6E4DD;border-collapse:collapse;">
                <tr>
                  <td colspan="2" style="padding:10px 16px;background-color:#FAF9F6;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.07em;text-transform:uppercase;color:#7C7A74;">
                    Přístupové údaje
                  </td>
                </tr>
                <tr>
                  <td width="120" style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#7C7A74;vertical-align:top;">
                    E-mail
                  </td>
                  <td style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:13px;color:#141413;word-break:break-all;">
                    ${safeEmail}
                  </td>
                </tr>
                <tr>
                  <td width="120" style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#7C7A74;vertical-align:top;">
                    Jméno
                  </td>
                  <td style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-size:14px;color:#141413;">
                    ${safeName}
                  </td>
                </tr>
                <tr>
                  <td width="120" style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#7C7A74;vertical-align:top;">
                    Heslo
                  </td>
                  <td style="padding:11px 16px;border-bottom:1px solid #E6E4DD;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:14px;font-weight:600;letter-spacing:0.03em;color:#141413;">
                    ${safePassword}
                  </td>
                </tr>
                <tr>
                  <td width="120" style="padding:11px 16px;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#7C7A74;vertical-align:top;">
                    Adresa
                  </td>
                  <td style="padding:11px 16px;font-size:13px;color:#141413;">
                    <a href="${safeLoginUrl}" style="color:#B9382C;text-decoration:underline;">${safeDisplayUrl}</a>
                  </td>
                </tr>
              </table>

              <p style="margin:10px 0 0 0;font-size:12px;line-height:1.5;color:#7C7A74;">
                Heslo si můžete po přihlášení kdykoli změnit v levém menu (Změnit heslo).
              </p>
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td style="padding:20px 32px 24px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="background-color:#141413;border:1px solid #141413;border-radius:2px;">
                    <a href="${safeLoginUrl}" style="display:inline-block;padding:10px 20px;font-size:13px;font-weight:500;color:#FAF9F6;text-decoration:none;letter-spacing:0.02em;">
                      Otevřít PŘEHLED &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Disclaimers -->
          <tr>
            <td style="padding:0 32px 28px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FAF9F6;border:1px solid #E6E4DD;border-left:3px solid #B9382C;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="margin:0 0 10px 0;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:0.07em;text-transform:uppercase;color:#B9382C;">
                      Dobré vědět před používáním
                    </div>

                    <p style="margin:0 0 10px 0;font-size:13px;line-height:1.6;color:#575652;">
                      <strong style="color:#141413;">AI obsah a možné chyby:</strong> Výběr zpráv, nadpisy i krátké shrnutí zpracovává umělá inteligence. AI může udělat chybu, zjednodušit kontext nebo něco přehlédnout — u důležitých událostí si vždy ověřte původní článek přes přiložený odkaz na zdroj.
                    </p>

                    <p style="margin:0 0 10px 0;font-size:13px;line-height:1.6;color:#575652;">
                      <strong style="color:#141413;">Aktualizace a náklady:</strong> ${safeRefreshNote}
                    </p>

                    <p style="margin:0;font-size:13px;line-height:1.6;color:#575652;">
                      <strong style="color:#141413;">Férové používání:</strong> Platforma slouží pro soukromé, nekomerční čtení. Přístupové údaje prosím nesdílejte dál a službu žádným způsobem nezneužívejte (automatizované dotazy, přetěžování apod.).
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px;border-top:1px solid #E6E4DD;background-color:#FAF9F6;font-size:11px;line-height:1.5;color:#7C7A74;">
              Tento e-mail byl odeslán jako jednorázová nezávazná pozvánka ze zpravodajské platformy PŘEHLED. Pokud o účet nemáte zájem, nemusíte nic dělat.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "PŘEHLED — POZVÁNKA",
    "==================",
    "",
    greetingText,
    "",
    introText,
    "Připravili jsme pro vás přístup, ale používání je čistě dobrovolné — berte to prosím jen jako nezávaznou pozvánku. Pokud vás služba nezaujme, klidně tento e-mail ignorujte.",
    "",
    "PŘÍSTUPOVÉ ÚDAJE",
    `E-mail:  ${params.recipientEmail}`,
    `Jméno:   ${displayNameCell}`,
    `Heslo:   ${params.password}`,
    `Adresa:  ${loginUrl}`,
    "",
    "Heslo si můžete po přihlášení kdykoli změnit v levém menu (Změnit heslo).",
    "",
    "DOBRÉ VĚDĚT PŘED POUŽÍVÁNÍM",
    "- AI obsah a možné chyby: Výběr zpráv, nadpisy i krátké shrnutí zpracovává umělá inteligence. AI může udělat chybu, zjednodušit kontext nebo něco přehlédnout — u důležitých událostí si vždy ověřte původní článek přes přiložený odkaz na zdroj.",
    `- Aktualizace a náklady: ${refreshNote}`,
    "- Férové používání: Platforma slouží pro soukromé, nekomerční čtení. Přístupové údaje prosím nesdílejte dál a službu žádným způsobem nezneužívejte (automatizované dotazy, přetěžování apod.).",
    "",
    "---",
    "Tento e-mail byl odeslán jako jednorázová nezávazná pozvánka ze zpravodajské platformy PŘEHLED.",
  ].join("\n");

  return { subject, html, text };
}
