"use client";

import type { SystemDashboardDTO } from "@/types/news";

interface SystemSummaryStripProps {
  summary: SystemDashboardDTO["summary"];
}

export function SystemSummaryStrip({ summary }: SystemSummaryStripProps) {
  return (
    <section aria-label="Souhrnné metriky">
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-[var(--bg-surface)] p-4">
          <p className="font-meta text-[var(--text-muted)]">
            Články (24h / 7d / celkem)
          </p>
          <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
            {summary.articles24h}
            <span className="mx-1 text-[var(--text-muted)]">/</span>
            {summary.articles7d}
            <span className="mx-1 text-[var(--text-muted)]">/</span>
            {summary.articlesTotal}
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] p-4">
          <p className="font-meta text-[var(--text-muted)]">
            Publikováno vs. Koš
          </p>
          <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
            {summary.publishedTotal}
            <span className="mx-1.5 text-sm text-[var(--text-muted)]">vs.</span>
            {summary.junkAiTotal + summary.junkUrlTotal}
          </p>
          <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
            AI: {summary.junkAiTotal} · URL filtr: {summary.junkUrlTotal}
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] p-4">
          <p className="font-meta text-[var(--text-muted)]">
            Tokeny &amp; cena (30 dní)
          </p>
          <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
            ${summary.tokens30d.estimatedCostUsd.toFixed(3)}
          </p>
          <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
            {summary.tokens30d.freeSharePct}% zdarma (
            {summary.tokens30d.primaryRequests} Gem /{" "}
            {summary.tokens30d.fallbackRequests} OAI)
          </p>
          <p className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
            {summary.tokens30d.total.toLocaleString("cs-CZ")} tokenů ·{" "}
            {summary.tokens30d.rateLimitWaits}× 429
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] p-4">
          <p className="font-meta text-[var(--text-muted)]">
            Zdroje (OK / Problém)
          </p>
          <p className="mt-2 font-mono text-xl font-medium text-[var(--text-primary)]">
            {summary.sourcesHealthy}
            <span className="mx-1 text-[var(--text-muted)]">/</span>
            <span
              className={
                summary.sourcesFailing > 0 ? "text-[var(--accent)]" : ""
              }
            >
              {summary.sourcesFailing}
            </span>
          </p>
          <p className="font-meta mt-1 text-[10px] text-[var(--text-muted)]">
            Celkem {summary.sourcesTotal} nakonfigurovaných
          </p>
        </div>
      </div>
    </section>
  );
}
