"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
} from "lucide-react";
import {
  formatDurationMsCs,
  formatExactTimeCs,
  formatRelativeTimeCs,
} from "@/lib/format";
import type { SystemDashboardDTO } from "@/types/news";
import { ThemeToggle } from "./ThemeToggle";

interface SystemDashboardProps {
  userEmail: string;
}

export function SystemDashboard({ userEmail }: SystemDashboardProps) {
  const [data, setData] = useState<SystemDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/system", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Nepodařilo se načíst diagnostiku systému.");
      }
      const json: SystemDashboardDTO = await res.json();
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Chyba při načítání dat."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const falsePositives =
    data?.feedback.filter((f) => f.verdict === "FALSE_POSITIVE") ?? [];
  const falseNegatives =
    data?.feedback.filter((f) => f.verdict === "FALSE_NEGATIVE") ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Zpět do feedu</span>
            </Link>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="font-editorial text-lg font-semibold tracking-tight">
                PŘEHLED
              </span>
              <span className="text-[var(--border-strong)]">/</span>
              <span className="font-meta text-[var(--text-muted)]">
                Systém &amp; Zdroje
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-meta hidden text-[10px] text-[var(--text-muted)] md:inline">
              {userEmail}
            </span>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
              <span>Obnovit</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-12 px-4 py-8 sm:px-6">
        <div>
          <h1 className="font-editorial text-3xl font-medium tracking-tight text-[var(--text-primary)]">
            Systém &amp; Zdroje
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Přehled zdraví zdrojů, historie běhů AI pipeline, konfigurace a
            zpětné vazby pro ladění promptu.
          </p>
        </div>

        {error && (
          <div className="rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--accent)]">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-24 animate-pulse rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : (
          data && (
            <>
              {/* 1. Souhrnné metriky (horní pruh) */}
              <section aria-label="Souhrnné metriky">
                <div className="grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-2 lg:grid-cols-4">
                  <div className="bg-[var(--bg-surface)] p-4">
                    <p className="font-meta text-[var(--text-muted)]">
                      Články (24h / 7d / celkem)
                    </p>
                    <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
                      {data.summary.articles24h}
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      {data.summary.articles7d}
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      {data.summary.articlesTotal}
                    </p>
                  </div>

                  <div className="bg-[var(--bg-surface)] p-4">
                    <p className="font-meta text-[var(--text-muted)]">
                      Publikováno vs. Koš
                    </p>
                    <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
                      {data.summary.publishedTotal}
                      <span className="mx-1.5 text-sm text-[var(--text-muted)]">
                        vs.
                      </span>
                      {data.summary.junkAiTotal + data.summary.junkUrlTotal}
                    </p>
                    <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
                      AI: {data.summary.junkAiTotal} · URL filtr:{" "}
                      {data.summary.junkUrlTotal}
                    </p>
                  </div>

                  <div className="bg-[var(--bg-surface)] p-4">
                    <p className="font-meta text-[var(--text-muted)]">
                      Tokeny &amp; cena (30 dní)
                    </p>
                    <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
                      ${data.summary.tokens30d.estimatedCostUsd.toFixed(3)}
                    </p>
                    <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
                      {data.summary.tokens30d.freeSharePct}% zdarma (
                      {data.summary.tokens30d.primaryRequests} Gem /{" "}
                      {data.summary.tokens30d.fallbackRequests} OAI)
                    </p>
                    <p className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                      {data.summary.tokens30d.total.toLocaleString("cs-CZ")}{" "}
                      tokenů · {data.summary.tokens30d.rateLimitWaits}× 429
                    </p>
                  </div>

                  <div className="bg-[var(--bg-surface)] p-4">
                    <p className="font-meta text-[var(--text-muted)]">
                      Zdroje (OK / Problém)
                    </p>
                    <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
                      {data.summary.sourcesHealthy}
                      <span className="mx-1 text-[var(--text-muted)]">/</span>
                      <span
                        className={
                          data.summary.sourcesFailing > 0
                            ? "text-[var(--accent)]"
                            : ""
                        }
                      >
                        {data.summary.sourcesFailing}
                      </span>
                    </p>
                    <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
                      Celkem {data.summary.sourcesTotal} nakonfigurovaných
                    </p>
                  </div>
                </div>
              </section>

              {/* 2. Zdraví a statistiky zdrojů */}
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
                        <th className="px-3 py-2.5 text-right font-normal">
                          Staženo
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Pub.
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Koš (%)
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Chyby
                        </th>
                        <th className="px-3 py-2.5 font-normal">
                          Poslední úspěch / chyba
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.sources.map((src) => {
                        const typeLabel =
                          src.type === "scrape"
                            ? "SCRAPE"
                            : src.rssOnly
                              ? "RSS-ONLY"
                              : "RSS";
                        return (
                          <tr
                            key={src.id}
                            className="hover:bg-[var(--bg-hover)]/45"
                          >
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
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    strokeWidth={2}
                                  />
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
                                <span className="text-[var(--text-muted)]">
                                  ČEKÁ
                                </span>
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

              {/* 3. Logy běhů AI pipeline */}
              <section>
                <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
                  <h2 className="font-editorial text-xl font-medium">
                    Logy běhů AI pipeline
                  </h2>
                  <span className="font-meta text-[var(--text-muted)]">
                    Posledních {data.runs.length} běhů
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
                        <th className="px-3 py-2.5 text-right font-normal">
                          Délka
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Staž./URL/Pub./Koš
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Clustery
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Gem / OAI (429)
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Tokeny (P/C/Out/Emb)
                        </th>
                        <th className="px-3 py-2.5 text-right font-normal">
                          Cena
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.runs.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10}
                            className="px-4 py-8 text-center text-[var(--text-muted)]"
                          >
                            Zatím neproběhl žádný běh pipeline.
                          </td>
                        </tr>
                      ) : (
                        data.runs.map((run) => {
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
                                        setExpandedRunId(
                                          expanded ? null : run.id
                                        )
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
                                  {run.fetchedCount ?? 0}/
                                  {run.urlFilteredCount ?? 0}/
                                  {run.publishedCount}/{run.junkCount}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[var(--text-secondary)]">
                                  +{run.clustersCreated ?? 0}/~
                                  {run.clustersUpdated ?? 0}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px]">
                                  <span className="text-[var(--text-secondary)]">
                                    {primaryCount} Gem
                                  </span>
                                  <span className="mx-1 text-[var(--text-muted)]">
                                    /
                                  </span>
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
                                <tr
                                  key={`${run.id}-details`}
                                  className="bg-[var(--bg-canvas)]"
                                >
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

              {/* 4. Nastavení AI pipeline (read-only) & Zpětná vazba */}
              <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                {/* Read-only AI Config */}
                <div>
                  <div className="mb-3 border-b border-[var(--border-subtle)] pb-2">
                    <h2 className="font-editorial text-xl font-medium">
                      Aktuální nastavení AI pipeline
                    </h2>
                  </div>

                  <dl className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs">
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Primární LLM (Free Tier)
                      </dt>
                      <dd className="text-right font-mono text-[var(--text-primary)]">
                        <div>
                          {data.config.triageModel}{" "}
                          <span className="text-[var(--text-muted)]">
                            ({data.config.triageProvider})
                          </span>
                        </div>
                        <span
                          className={`font-meta text-[10px] ${
                            data.config.geminiConfigured
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-[var(--accent)]"
                          }`}
                        >
                          {data.config.geminiConfigured
                            ? "Konfigurováno"
                            : "Chybí klíč"}
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Záložní fallback LLM
                      </dt>
                      <dd className="text-right font-mono text-[var(--text-primary)]">
                        <div>
                          {data.config.fallbackModel}{" "}
                          <span className="text-[var(--text-muted)]">
                            ({data.config.fallbackProvider})
                          </span>
                        </div>
                        <span
                          className={`font-meta text-[10px] ${
                            data.config.openaiConfigured
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-[var(--accent)]"
                          }`}
                        >
                          {data.config.openaiConfigured
                            ? "Konfigurováno"
                            : "Chybí klíč"}
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Embeddingy (1536 dim.)
                      </dt>
                      <dd className="font-mono text-[var(--text-primary)]">
                        {data.config.embeddingModel}{" "}
                        <span className="text-[var(--text-muted)]">
                          ({data.config.embeddingProvider})
                        </span>
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <dt className="font-meta mb-1 text-[var(--text-muted)]">
                        Pravidla 429 retry &amp; fallback
                      </dt>
                      <dd className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {data.config.retryPolicy}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Velikost dávek (B1 / B2)
                      </dt>
                      <dd className="font-mono">
                        {data.config.triageBatchSize} /{" "}
                        {data.config.rewriteBatchSize}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Hybridní slučování
                      </dt>
                      <dd className="text-right font-mono">
                        Auto ≥ {data.config.clusterThreshold} / Šedá zóna{" "}
                        {data.config.grayZoneThreshold}–
                        {data.config.clusterThreshold} LLM /{" "}
                        {data.config.clusterWindowDays} dní
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Ořez obrácené pyramidy
                      </dt>
                      <dd className="font-mono">
                        {data.config.truncateNormalChars} zn. (clickbait{" "}
                        {data.config.truncateClickbaitChars} zn.)
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="font-meta text-[var(--text-muted)]">
                        Strop nových článků / běh
                      </dt>
                      <dd className="font-mono">
                        {data.config.maxArticlesPerRun}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <dt className="font-meta mb-1 text-[var(--text-muted)]">
                        Přeskočení Kroku B2
                      </dt>
                      <dd className="text-[11px] text-[var(--text-secondary)]">
                        {data.config.skipB2CleanCsRule}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <dt className="font-meta mb-1.5 text-[var(--text-muted)]">
                        URL pre-filtr (Krok 0)
                      </dt>
                      <dd className="flex flex-wrap gap-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
                        {data.config.urlFilterPatterns.map((pat) => (
                          <code
                            key={pat}
                            className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5"
                          >
                            {pat}
                          </code>
                        ))}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Zero-cost Eval Log (triage_feedback) */}
                <div>
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                    <h2 className="font-editorial text-xl font-medium">
                      Zpětná vazba pro ladění promptu
                    </h2>
                    <a
                      href="/api/system/feedback/export"
                      download
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Exportovat feedback (.md)</span>
                    </a>
                  </div>

                  <div className="space-y-4">
                    {/* Mělo jít do koše (FALSE_POSITIVE) */}
                    <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                      <p className="font-meta mb-2 text-[var(--accent)]">
                        Mělo jít do koše ({falsePositives.length})
                      </p>
                      {falsePositives.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">
                          Zatím žádné označené položky.
                        </p>
                      ) : (
                        <ul className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
                          {falsePositives.map((fb) => (
                            <li key={fb.id} className="py-2">
                              <div className="font-medium text-[var(--text-primary)]">
                                {fb.originalTitle}
                              </div>
                              <div className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                                {fb.sourceName} · {fb.aiCategory ?? "—"} ·{" "}
                                {formatRelativeTimeCs(fb.createdAt)}
                              </div>
                              {fb.userNote && (
                                <p className="mt-1 border-l-2 border-[var(--border-strong)] pl-2 text-[var(--text-secondary)]">
                                  {fb.userNote}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Mělo projít (FALSE_NEGATIVE) */}
                    <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                      <p className="font-meta mb-2 text-emerald-700 dark:text-emerald-400">
                        Mělo projít do feedu ({falseNegatives.length})
                      </p>
                      {falseNegatives.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">
                          Zatím žádné označené položky.
                        </p>
                      ) : (
                        <ul className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
                          {falseNegatives.map((fb) => (
                            <li key={fb.id} className="py-2">
                              <div className="font-medium text-[var(--text-primary)]">
                                {fb.originalTitle}
                              </div>
                              <div className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                                {fb.sourceName} · Důvod AI:{" "}
                                {fb.aiRejectionReason ?? "—"} ·{" "}
                                {formatRelativeTimeCs(fb.createdAt)}
                              </div>
                              {fb.userNote && (
                                <p className="mt-1 border-l-2 border-[var(--border-strong)] pl-2 text-[var(--text-secondary)]">
                                  {fb.userNote}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </>
          )
        )}
      </main>
    </div>
  );
}
