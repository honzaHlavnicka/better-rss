"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ChevronDown, RefreshCw } from "lucide-react";
import {
  formatUserAgentShort,
  getActivityEventMeta,
} from "@/lib/activity-format";
import { handleSuspendedResponse } from "@/lib/client-auth";
import { formatExactTimeCs } from "@/lib/format";
import type { AdminUserDTO, UserActivityLogDTO } from "@/types/news";

interface UserActivitySectionProps {
  users: AdminUserDTO[];
  selectedUserId: string;
  onSelectUserId: (userId: string) => void;
  refreshKey: number;
}

const PAGE_SIZE = 50;

const EVENT_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Všechny události" },
  { value: "PAGE_VIEW", label: "Načtení stránky" },
  { value: "LOGIN", label: "Přihlášení" },
  { value: "FEED_VIEW", label: "Pohled ve feedu" },
  { value: "MANUAL_REFRESH", label: "Ruční aktualizace" },
  { value: "CLEAR_SEEN", label: "Úklid viděných" },
  { value: "PASSWORD_CHANGE", label: "Změna hesla" },
];

export function UserActivitySection({
  users,
  selectedUserId,
  onSelectUserId,
  refreshKey,
}: UserActivitySectionProps) {
  const [eventType, setEventType] = useState("");
  const [logs, setLogs] = useState<UserActivityLogDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(
    async (offset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        if (selectedUserId) params.set("userId", selectedUserId);
        if (eventType) params.set("eventType", eventType);

        const res = await fetch(`/api/admin/activity?${params.toString()}`, {
          cache: "no-store",
        });
        if (await handleSuspendedResponse(res)) return;
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error ?? "Nepodařilo se načíst log aktivity.");
        }

        const incoming: UserActivityLogDTO[] = data.logs ?? [];
        setLogs((prev) => (append ? [...prev, ...incoming] : incoming));
        setTotal(Number(data.total ?? 0));
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Chyba při načítání logu aktivity."
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [selectedUserId, eventType]
  );

  useEffect(() => {
    void fetchLogs(0, false);
  }, [fetchLogs, refreshKey]);

  return (
    <section id="admin-activity-log">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <div className="flex items-center gap-2">
          <Activity
            className="h-4 w-4 text-[var(--text-muted)]"
            strokeWidth={1.75}
          />
          <h2 className="font-editorial text-xl font-medium">
            Aktivita uživatelů
          </h2>
        </div>
        <span className="font-meta text-[var(--text-muted)]">
          Záznamů: {total}
        </span>
      </div>

      {/* Filter Bar */}
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <select
          aria-label="Filtrovat podle uživatele"
          value={selectedUserId}
          onChange={(e) => onSelectUserId(e.target.value)}
          className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
        >
          <option value="">Všichni uživatelé</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.email}
              {u.name ? ` (${u.name})` : ""}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrovat podle typu události"
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
        >
          {EVENT_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {(selectedUserId || eventType) && (
          <button
            type="button"
            onClick={() => {
              onSelectUserId("");
              setEventType("");
            }}
            className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            Zrušit filtry
          </button>
        )}

        <button
          type="button"
          onClick={() => fetchLogs(0, false)}
          disabled={loading}
          className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            strokeWidth={1.75}
          />
          <span>Načíst znovu</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs text-[var(--accent)]"
        >
          {error}
        </div>
      )}

      <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="font-meta border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
              <th className="px-3 py-2.5 font-normal">Čas</th>
              <th className="px-3 py-2.5 font-normal">Uživatel</th>
              <th className="px-3 py-2.5 font-normal">Událost</th>
              <th className="px-3 py-2.5 font-normal">Cesta / detail</th>
              <th className="px-3 py-2.5 font-normal">Zařízení / IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {loading && logs.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-[var(--text-muted)]"
                >
                  Načítám historii aktivity…
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-[var(--text-muted)]"
                >
                  Zatím nejsou zaznamenány žádné události pro tento filtr.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const meta = getActivityEventMeta(log.eventType);
                const badgeClass =
                  meta.tone === "accent"
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : meta.tone === "success"
                      ? "border-emerald-700/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]";

                return (
                  <tr key={log.id} className="hover:bg-[var(--bg-hover)]/45">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      {formatExactTimeCs(log.createdAt)}
                    </td>

                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectUserId(log.userId)}
                        title="Filtrovat aktivitu tohoto uživatele"
                        className="text-left font-medium text-[var(--text-primary)] hover:underline"
                      >
                        {log.userEmail}
                      </button>
                      {log.userName && (
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {log.userName}
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`font-meta inline-block rounded-sm border px-1.5 py-0.5 text-[10px] ${badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </td>

                    <td className="max-w-xs px-3 py-2">
                      <div
                        className="truncate font-mono text-[11px] text-[var(--text-primary)]"
                        title={log.path}
                      >
                        {log.path}
                      </div>
                      {log.detail && (
                        <div
                          className="truncate text-[11px] text-[var(--text-muted)]"
                          title={log.detail}
                        >
                          {log.detail}
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2">
                      <div
                        className="text-[11px] text-[var(--text-secondary)]"
                        title={log.userAgent ?? undefined}
                      >
                        {formatUserAgentShort(log.userAgent)}
                      </div>
                      {log.ipAddress && (
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">
                          {log.ipAddress}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => fetchLogs(logs.length, true)}
            disabled={loadingMore}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>
              {loadingMore ? "Načítám…" : "Načíst starší záznamy"}
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
