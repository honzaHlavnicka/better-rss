"use client";

import type { SystemDashboardDTO } from "@/types/news";

interface PipelineConfigCardProps {
  config: SystemDashboardDTO["config"];
}

export function PipelineConfigCard({ config }: PipelineConfigCardProps) {
  return (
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
              {config.triageModel}{" "}
              <span className="text-[var(--text-muted)]">
                ({config.triageProvider})
              </span>
            </div>
            <span
              className={`font-meta text-[10px] ${
                config.geminiConfigured
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-[var(--accent)]"
              }`}
            >
              {config.geminiConfigured ? "Konfigurováno" : "Chybí klíč"}
            </span>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Záložní fallback LLM
          </dt>
          <dd className="text-right font-mono text-[var(--text-primary)]">
            <div>
              {config.fallbackModel}{" "}
              <span className="text-[var(--text-muted)]">
                ({config.fallbackProvider})
              </span>
            </div>
            <span
              className={`font-meta text-[10px] ${
                config.openaiConfigured
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-[var(--accent)]"
              }`}
            >
              {config.openaiConfigured ? "Konfigurováno" : "Chybí klíč"}
            </span>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Embeddingy (1536 dim.)
          </dt>
          <dd className="font-mono text-[var(--text-primary)]">
            {config.embeddingModel}{" "}
            <span className="text-[var(--text-muted)]">
              ({config.embeddingProvider})
            </span>
          </dd>
        </div>
        <div className="px-3.5 py-2.5">
          <dt className="font-meta mb-1 text-[var(--text-muted)]">
            Pravidla 429 retry &amp; fallback
          </dt>
          <dd className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {config.retryPolicy}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Velikost dávek (B1 / B2)
          </dt>
          <dd className="font-mono">
            {config.triageBatchSize} / {config.rewriteBatchSize}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Hybridní slučování
          </dt>
          <dd className="text-right font-mono">
            Auto ≥ {config.clusterThreshold} / Šedá zóna{" "}
            {config.grayZoneThreshold}–{config.clusterThreshold} LLM /{" "}
            {config.clusterWindowDays} dní
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Ořez obrácené pyramidy
          </dt>
          <dd className="font-mono">
            {config.truncateNormalChars} zn. (clickbait{" "}
            {config.truncateClickbaitChars} zn.)
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
          <dt className="font-meta text-[var(--text-muted)]">
            Strop nových článků / běh
          </dt>
          <dd className="font-mono">{config.maxArticlesPerRun}</dd>
        </div>
        <div className="px-3.5 py-2.5">
          <dt className="font-meta mb-1 text-[var(--text-muted)]">
            Přeskočení Kroku B2
          </dt>
          <dd className="text-[11px] text-[var(--text-secondary)]">
            {config.skipB2CleanCsRule}
          </dd>
        </div>
        <div className="px-3.5 py-2.5">
          <dt className="font-meta mb-1.5 text-[var(--text-muted)]">
            URL pre-filtr (Krok 0)
          </dt>
          <dd className="flex flex-wrap gap-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
            {config.urlFilterPatterns.map((pat) => (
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
  );
}
