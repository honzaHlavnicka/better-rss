const PRAGUE_TZ = "Europe/Prague";

function isSamePragueDay(a: Date, b: Date): boolean {
  const fmt = new Intl.DateTimeFormat("cs-CZ", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: PRAGUE_TZ,
  });
  return fmt.format(a) === fmt.format(b);
}

export function formatShortPragueTime(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  if (isSamePragueDay(date, now)) {
    return new Intl.DateTimeFormat("cs-CZ", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: PRAGUE_TZ,
    }).format(date);
  }

  return new Intl.DateTimeFormat("cs-CZ", {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: PRAGUE_TZ,
  }).format(date);
}

export function formatRelativeTimeCs(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const now = Date.now();
  const diffSec = Math.floor((now - date.getTime()) / 1000);

  if (diffSec < 60) return "právě teď";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `před ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `před ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "včera";
  if (diffDays < 7) return `před ${diffDays} dny`;

  return formatShortPragueTime(isoString);
}

/**
 * Display publish timestamp in Europe/Prague.
 * When a multi-article cluster spans > 2 hours between firstPublishedAt and latestPublishedAt,
 * displays e.g. "Aktualizováno 16:10 · Od 9:05".
 */
export function formatClusterDateLabelCs(
  firstPublishedAt: string,
  latestPublishedAt: string,
  articleCount: number
): string {
  const first = new Date(firstPublishedAt);
  const latest = new Date(latestPublishedAt);

  if (Number.isNaN(latest.getTime())) return "";

  const spanMs = latest.getTime() - first.getTime();
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

  if (articleCount > 1 && !Number.isNaN(first.getTime()) && spanMs > TWO_HOURS_MS) {
    return `Aktualizováno ${formatShortPragueTime(latestPublishedAt)} · Od ${formatShortPragueTime(firstPublishedAt)}`;
  }

  const ageMs = Date.now() - latest.getTime();
  if (ageMs < 6 * 60 * 60 * 1000) {
    return `${formatRelativeTimeCs(latestPublishedAt)} (${formatShortPragueTime(latestPublishedAt)})`;
  }
  return formatShortPragueTime(latestPublishedAt);
}

export function formatExactTimeCs(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("cs-CZ", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: PRAGUE_TZ,
  }).format(date);
}

export function formatSourceCountCs(count: number): string {
  if (count === 1) return "1 zdroj";
  if (count >= 2 && count <= 4) return `${count} zdroje`;
  return `${count} zdrojů`;
}

export function formatDurationMsCs(ms: number | null | undefined): string {
  if (ms == null || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${m} m ${rem} s`;
}
