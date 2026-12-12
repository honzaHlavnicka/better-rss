"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import type { SystemDashboardDTO } from "@/types/news";
import { FeedbackLogPanel } from "./system/FeedbackLogPanel";
import { PipelineConfigCard } from "./system/PipelineConfigCard";
import { PipelineRunsTable } from "./system/PipelineRunsTable";
import { SourcesHealthTable } from "./system/SourcesHealthTable";
import { SystemSummaryStrip } from "./system/SystemSummaryStrip";
import { ThemeToggle } from "./ThemeToggle";

interface SystemDashboardProps {
  userEmail: string;
}

export function SystemDashboard({ userEmail }: SystemDashboardProps) {
  const [data, setData] = useState<SystemDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
              <SystemSummaryStrip summary={data.summary} />
              <SourcesHealthTable sources={data.sources} />
              <PipelineRunsTable runs={data.runs} />
              <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                <PipelineConfigCard config={data.config} />
                <FeedbackLogPanel feedback={data.feedback} />
              </section>
            </>
          )
        )}
      </main>
    </div>
  );
}
