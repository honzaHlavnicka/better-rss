"use client";

import { AlertTriangle } from "lucide-react";
import { formatExactTimeCs, formatRelativeTimeCs } from "@/lib/format";
import type { SystemDashboardDTO } from "@/types/news";

interface SourcesHealthTableProps {
  sources: SystemDashboardDTO["sources"];
}

export function SourcesHealthTable({ sources }: SourcesHealthTableProps) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
        <h2 className="font-editorial text-xl font-medium">
          Zdraví a statistiky zdrojů
        </h2>
        <span className="font-meta text-[var(--text-muted)]">
          config/sources.json
        </span>
      </div>

      <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="font-meta border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
              <th className="px-3 py-2.5 font-normal">Zdroj</th>
              <th className="px-3 py-2.5 font-normal">Typ</th>
              <th className="px-3 py-2.5 font-normal">Priorita</th>
              <th className="px-3 py-2.5 font-normal">Stav</th>
              <th className="px-3 py-2.5 text-right font-normal">Staženo</th>
              <th className="px-3 py-2.5 text-right font-normal">Pub.</th>
              <th className="px-3 py-2.5 text-right font-normal">Koš (%)</th>
              <th className="px-3 py-2.5 text-right font-normal">Chyby</th>
              <th className="px-3 py-2.5 font-normal">
                Poslední úspěch / chyba
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {sources.map((src) => {
              const typeLabel =
                src.type === "scrape"
                  ? "SCRAPE"
                  : src.rssOnly
                    ? "RSS-ONLY"
                    : "RSS";
              return (
                <tr key={src.id} className="hover:bg-[var(--bg-hover)]/45">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-[var(--text-primary)]">
                      {src.name}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      {src.id} · {src.language}
                    </div>
                  </td>
                  <td className="font-meta px-3 py-2.5 text-[var(--text-secondary)]">
                    {typeLabel}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[var(--text-secondary)]">
                    {src.priority}/10
                  </td>
                  <td className="font-meta px-3 py-2.5">
                    {src.status === "ERROR" ? (
                      <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                        <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                        CHYBA ({src.consecutiveFailures}×)
                      </span>
                    ) : src.status === "WARN" ? (
                      <span className="text-amber-700 dark:text-amber-400">
                        VAROVÁNÍ ({src.consecutiveFailures}×)
                      </span>
                    ) : src.status === "OK" ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        OK
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">ČEKÁ</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {src.totalFetched}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {src.totalPublished}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                    {src.totalJunk}{" "}
                    <span className="text-[var(--text-muted)]">
                      ({src.junkRate}%)
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {src.totalErrors}
                  </td>
                  <td className="max-w-xs px-3 py-2.5">
                    <div
                      className="font-mono text-[11px] text-[var(--text-secondary)]"
                      title={formatExactTimeCs(src.lastSuccessAt)}
                    >
                      {src.lastSuccessAt
                        ? formatRelativeTimeCs(src.lastSuccessAt)
                        : "—"}
                    </div>
                    {src.lastError && (
                      <div className="mt-0.5 truncate text-[11px] text-[var(--accent)]">
                        {src.lastError}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
