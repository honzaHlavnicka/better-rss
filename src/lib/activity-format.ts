export interface ActivityEventMeta {
  label: string;
  tone: "default" | "accent" | "success";
}

const EVENT_LABELS: Record<string, ActivityEventMeta> = {
  PAGE_VIEW: { label: "Stránka", tone: "default" },
  LOGIN: { label: "Přihlášení", tone: "success" },
  FEED_VIEW: { label: "Feed", tone: "default" },
  MANUAL_REFRESH: { label: "Aktualizace", tone: "accent" },
  CLEAR_SEEN: { label: "Úklid", tone: "default" },
  PASSWORD_CHANGE: { label: "Heslo", tone: "accent" },
};

export function getActivityEventMeta(eventType: string): ActivityEventMeta {
  return EVENT_LABELS[eventType] ?? { label: eventType, tone: "default" };
}

export function formatUserAgentShort(ua: string | null | undefined): string {
  if (!ua || !ua.trim()) return "Neznámé zařízení";

  const device = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? /Mobile/i.test(ua)
          ? "Android"
          : "Android tablet"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "macOS"
          : /Windows/i.test(ua)
            ? "Windows"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Zařízení";

  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /OPR\/|Opera/i.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS/i.test(ua)
        ? "Firefox"
        : /CriOS|Chrome\//i.test(ua)
          ? "Chrome"
          : /Safari\//i.test(ua)
            ? "Safari"
            : /curl\//i.test(ua)
              ? "curl"
              : null;

  return browser ? `${device} · ${browser}` : device;
}
