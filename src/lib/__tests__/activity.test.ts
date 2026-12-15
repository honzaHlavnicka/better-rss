import { describe, expect, it } from "vitest";
import { extractClientMeta } from "../activity";
import { formatUserAgentShort, getActivityEventMeta } from "../activity-format";

describe("extractClientMeta", () => {
  it("prioritizes Cloudflare cf-connecting-ip over x-forwarded-for and x-real-ip", () => {
    const headers = new Headers({
      "cf-connecting-ip": "203.0.113.42",
      "x-forwarded-for": "198.51.100.1, 10.0.0.1",
      "x-real-ip": "192.0.2.9",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0",
    });

    expect(extractClientMeta(headers)).toEqual({
      ipAddress: "203.0.113.42",
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0",
    });
  });

  it("falls back to first hop of x-forwarded-for and truncates long user agents", () => {
    const longUa = "Mozilla/5.0 " + "a".repeat(400);
    const headers = new Headers({
      "x-forwarded-for": "198.51.100.7, 172.18.0.1",
      "user-agent": longUa,
    });

    const meta = extractClientMeta(headers);
    expect(meta.ipAddress).toBe("198.51.100.7");
    expect(meta.userAgent?.length).toBe(300);
  });

  it("handles missing headers safely", () => {
    expect(extractClientMeta(null)).toEqual({
      ipAddress: null,
      userAgent: null,
    });
  });
});

describe("formatUserAgentShort", () => {
  it("parses common mobile and desktop user agents cleanly", () => {
    expect(
      formatUserAgentShort(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe("iPhone · Safari");

    expect(
      formatUserAgentShort(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
      )
    ).toBe("Android · Chrome");

    expect(
      formatUserAgentShort(
        "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0"
      )
    ).toBe("Linux · Firefox");

    expect(
      formatUserAgentShort(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"
      )
    ).toBe("Windows · Edge");

    expect(formatUserAgentShort(null)).toBe("Neznámé zařízení");
  });
});

describe("getActivityEventMeta", () => {
  it("maps known event types and falls back gracefully", () => {
    expect(getActivityEventMeta("PAGE_VIEW").label).toBe("Stránka");
    expect(getActivityEventMeta("LOGIN")).toEqual({
      label: "Přihlášení",
      tone: "success",
    });
    expect(getActivityEventMeta("MANUAL_REFRESH")).toEqual({
      label: "Aktualizace",
      tone: "accent",
    });
    expect(getActivityEventMeta("CUSTOM_EVENT")).toEqual({
      label: "CUSTOM_EVENT",
      tone: "default",
    });
  });
});
