"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatDurationMsCs, formatExactTimeCs } from "@/lib/format";
import type { SystemDashboardDTO } from "@/types/news";

interface PipelineRunsTableProps {
  runs: SystemDashboardDTO["runs"];
}

export function PipelineRunsTable({ runs }: PipelineRunsTableProps) {
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
        <h2 className="font-editorial text-xl font-medium">
          Logy běhů AI pipeline
        </h2>
        <span className="font-meta text-[var(--text-muted)]">
          Posledních {runs.length} běhů
        </span>
      </div>

      <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="font-meta border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
              <th className="w-6 px-2 py-2.5" />
              <th className="px-3 py-2.5 font-normal">Čas</th>
              <th className="px-3 py-2.5 font-normal">Spouštěč</th>
              <th className="px-3 py-2.5 font-normal">Stav</th>
              <th className="px-3 py-2.5 text-right font-normal">Délka</th>
              <th className="px-3 py-2.5 text-right font-normal">
                Staž./URL/Pub./Koš
              </th>
              <th className="px-3 py-2.5 text-right font-normal">Clustery</th>
              <th className="px-3 py-2.5 text-right font-normal">
                Gem / OAI (429)
              </th>
              <th className="px-3 py-2.5 text-right font-normal">
                Tokeny (P/C/Out/Emb)
              </th>
              <th className="px-3 py-2.5 text-right font-normal">Cena</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {runs.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-4 py-8 text-center text-[var(--text-muted)]"
                >
                  Zatím neproběhl žádný běh pipeline.
                </td>
              </tr>
            ) : (
              runs.map((run) => {
                const errs = run.detailsJson?.sourceErrors ?? [];
                const hasDetails =
                  errs.length > 0 || Boolean(run.errorMessage);
                const expanded = expandedRunId === run.id;
                const fallbackCount = run.fallbackRequests ?? 0;
                const primaryCount = run.primaryRequests ?? 0;
                const waits = run.rateLimitWaits ?? 0;

                return (
                  <Fragment key={run.id}>
                    <tr className="hover:bg-[var(--bg-hover)]/45">
                      <td className="px-2 py-2.5">
                        {hasDetails && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRunId(expanded ? null : run.id)
                            }
                            aria-label="Zobrazit detail chyb běhu"
                            className="rounded-sm p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {expanded ? (
                              <ChevronDown
                                className="h-3.5 w-3.5"
                                strokeWidth={1.75}
                              />
                            ) : (
                              <ChevronRight
                                className="h-3.5 w-3.5"
                                strokeWidth={1.75}
                              />
                            )}
                          </button>
                        )}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px]"
                        title={formatExactTimeCs(run.startedAt)}
                      >
                        {formatExactTimeCs(run.startedAt)}
                      </td>
                      <td className="font-meta px-3 py-2.5 text-[var(--text-secondary)]">
                        {run.trigger ?? "cron"}
                      </td>
                      <td className="font-meta px-3 py-2.5">
                        <span
                          className={
                            run.status === "FAILED"
                              ? "text-[var(--accent)]"
                              : run.status === "RUNNING"
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-emerald-700 dark:text-emerald-400"
                          }
                        >
                          {run.status}
                        </span>
                        {errs.length > 0 && (
                          <span className="ml-1.5 text-[10px] text-[var(--accent)]">
                            ({errs.length} ch.)
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                        {formatDurationMsCs(run.durationMs)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono">
                        {run.fetchedCount ?? 0}/{run.urlFilteredCount ?? 0}/
                        {run.publishedCount}/{run.junkCount}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                        +{run.clustersCreated ?? 0}/~{run.clustersUpdated ?? 0}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px]">
                        <span className="text-[var(--text-secondary)]">
                          {primaryCount} Gem
                        </span>
                        <span className="mx-1 text-[var(--text-muted)]">/</span>
                        <span
                          className={
                            fallbackCount > 0
                              ? "font-medium text-[var(--accent)]"
                              : "text-[var(--text-muted)]"
                          }
                        >
                          {fallbackCount} OAI
                        </span>
                        {waits > 0 && (
                          <span className="ml-1.5 text-[10px] text-amber-700 dark:text-amber-400">
                            ({waits}× 429)
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] text-[var(--text-secondary)]">
                        {run.promptTokens}/{run.cachedTokens ?? 0}/
                        {run.completionTokens}/{run.embeddingTokens}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono">
                        ${(run.estimatedCostUsd ?? 0).toFixed(4)}
                      </td>
                    </tr>
                    {expanded && hasDetails && (
                      <tr className="bg-[var(--bg-canvas)]">
                        <td colSpan={10} className="px-6 py-3">
                          {run.errorMessage && (
                            <p className="mb-2 text-xs text-[var(--accent)]">
                              Chyba běhu: {run.errorMessage}
                            </p>
                          )}
                          {errs.length > 0 && (
                            <ul className="space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                              {errs.map((e, idx) => (
                                <li key={`${e.sourceId}-${idx}`}>
                                  <span className="text-[var(--accent)]">
                                    {e.sourceId}:
                                  </span>{" "}
                                  {e.error}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
