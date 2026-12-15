import { afterEach, describe, expect, it, vi } from "vitest";
import { renderInvitationEmail } from "../email/invitation-template";
import {
  getResendFromAddress,
  isResendConfigured,
  sendInvitationEmail,
} from "../email/resend";

describe("renderInvitationEmail", () => {
  it("renders editorial HTML and text with credentials table and disclaimers", () => {
    const result = renderInvitationEmail({
      recipientEmail: "petr@example.cz",
      recipientName: "Petr Svoboda",
      password: "Ab3d-Ef7g-Hj9k",
      inviterName: "Honza",
      appUrl: "https://news.honzaa.cz/",
      canManualRefresh: false,
    });

    expect(result.subject).toBe("Pozvánka do PŘEHLEDU");
    expect(result.html).toContain("PŘEHLED");
    expect(result.html).toContain("Dobrý den, Petr Svoboda,");
    expect(result.html).toContain("Honza vás zve");
    expect(result.html).toContain("petr@example.cz");
    expect(result.html).toContain("Petr Svoboda");
    expect(result.html).toContain("Ab3d-Ef7g-Hj9k");
    expect(result.html).toContain("https://news.honzaa.cz/login");
    expect(result.html).toContain("dobrovolné");
    expect(result.html).toContain("umělá inteligence");
    expect(result.html).toContain("stojí peníze");
    expect(result.html).toContain("nezneužívejte");

    expect(result.text).toContain("E-mail:  petr@example.cz");
    expect(result.text).toContain("Jméno:   Petr Svoboda");
    expect(result.text).toContain("Heslo:   Ab3d-Ef7g-Hj9k");
    expect(result.text).toContain("https://news.honzaa.cz/login");
  });

  it("handles missing recipientName and inviterName gracefully", () => {
    const result = renderInvitationEmail({
      recipientEmail: "test@example.cz",
      password: "Password123",
      appUrl: "https://news.honzaa.cz",
      canManualRefresh: true,
    });

    expect(result.html).toContain("Dobrý den,");
    expect(result.html).toContain("Někdo vás zve");
    expect(result.html).toContain("Nenastaveno");
    expect(result.html).toContain("ruční aktualizaci");
  });

  it("escapes HTML in user-supplied fields", () => {
    const result = renderInvitationEmail({
      recipientEmail: "user@example.cz",
      recipientName: '<script>alert("xss")</script>',
      password: 'P&ss<"word">',
      inviterName: "<b>Admin</b>",
      appUrl: "https://news.honzaa.cz",
    });

    expect(result.html).not.toContain("<script>");
    expect(result.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(result.html).toContain("P&amp;ss&lt;&quot;word&quot;&gt;");
    expect(result.html).toContain("&lt;b&gt;Admin&lt;/b&gt;");
  });
});

describe("Resend client", () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.RESEND_FROM;
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.RESEND_FROM;
    else process.env.RESEND_FROM = originalFrom;
    if (originalNextAuthUrl === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it("detects unconfigured RESEND_API_KEY without calling fetch", async () => {
    delete process.env.RESEND_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(isResendConfigured()).toBe(false);
    expect(getResendFromAddress()).toBe("PŘEHLED <news@honzaa.cz>");

    const res = await sendInvitationEmail({
      to: "user@example.cz",
      password: "Password123",
    });

    expect(res.sent).toBe(false);
    expect(res.error).toContain("RESEND_API_KEY");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts formatted invitation payload to Resend API", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM = "PŘEHLED <news@honzaa.cz>";
    process.env.NEXTAUTH_URL = "https://news.honzaa.cz";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    expect(isResendConfigured()).toBe(true);

    const res = await sendInvitationEmail({
      to: "novy@example.cz",
      recipientName: "Jana",
      password: "Ab3d-Ef7g-Hj9k",
      inviterName: "Honza",
    });

    expect(res).toEqual({ sent: true, id: "email_123" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer re_test_key"
    );

    const body = JSON.parse(String(init?.body));
    expect(body.from).toBe("PŘEHLED <news@honzaa.cz>");
    expect(body.to).toEqual(["novy@example.cz"]);
    expect(body.subject).toBe("Pozvánka do PŘEHLEDU");
    expect(body.html).toContain("Ab3d-Ef7g-Hj9k");
    expect(body.text).toContain("Ab3d-Ef7g-Hj9k");
  });

  it("returns structured error on non-2xx Resend response", async () => {
    process.env.RESEND_API_KEY = "re_test_key";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Domain not verified" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await sendInvitationEmail({
      to: "novy@example.cz",
      password: "Ab3d-Ef7g-Hj9k",
    });

    expect(res.sent).toBe(false);
    expect(res.error).toContain("Domain not verified");
  });
});
