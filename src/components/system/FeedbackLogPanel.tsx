"use client";

import { useState } from "react";
import { Download, X } from "lucide-react";
import { formatRelativeTimeCs } from "@/lib/format";
import type { SystemDashboardDTO, TriageFeedbackDTO } from "@/types/news";

interface FeedbackLogPanelProps {
  feedback: SystemDashboardDTO["feedback"];
  onDeleteFeedback: (id: string) => Promise<void>;
}

export function FeedbackLogPanel({
  feedback,
  onDeleteFeedback,
}: FeedbackLogPanelProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const falsePositives = feedback.filter((f) => f.verdict === "FALSE_POSITIVE");
  const falseNegatives = feedback.filter((f) => f.verdict === "FALSE_NEGATIVE");
  const clustering = feedback.filter((f) => f.verdict === "CLUSTERING");
  const rewriteQuality = feedback.filter(
    (f) => f.verdict === "REWRITE_QUALITY"
  );

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await onDeleteFeedback(id);
    } finally {
      setDeletingId(null);
    }
  }

  function renderDeleteButton(item: TriageFeedbackDTO) {
    return (
      <button
        type="button"
        disabled={deletingId === item.id}
        onClick={() => handleDelete(item.id)}
        title="Smazat záznam feedbacku"
        aria-label="Smazat záznam feedbacku"
        className="shrink-0 rounded-sm p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-40"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
    );
  }

  return (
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
        {/* 1. Filtr B1 — Mělo jít do koše (FALSE_POSITIVE) */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <p className="font-meta mb-2 text-[var(--accent)]">
            Filtr B1 — Mělo jít do koše ({falsePositives.length})
          </p>
          {falsePositives.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Zatím žádné označené položky.
            </p>
          ) : (
            <ul className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
              {falsePositives.map((fb) => (
                <li
                  key={fb.id}
                  className="flex items-start justify-between gap-2 py-2"
                >
                  <div className="min-w-0 flex-1">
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
                  </div>
                  {renderDeleteButton(fb)}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 2. Filtr B1 — Mělo projít do feedu (FALSE_NEGATIVE) */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <p className="font-meta mb-2 text-emerald-700 dark:text-emerald-400">
            Filtr B1 — Mělo projít do feedu ({falseNegatives.length})
          </p>
          {falseNegatives.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Zatím žádné označené položky.
            </p>
          ) : (
            <ul className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
              {falseNegatives.map((fb) => (
                <li
                  key={fb.id}
                  className="flex items-start justify-between gap-2 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--text-primary)]">
                      {fb.originalTitle}
                    </div>
                    <div className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                      {fb.sourceName} · Důvod AI: {fb.aiRejectionReason ?? "—"} ·{" "}
                      {formatRelativeTimeCs(fb.createdAt)}
                    </div>
                    {fb.userNote && (
                      <p className="mt-1 border-l-2 border-[var(--border-strong)] pl-2 text-[var(--text-secondary)]">
                        {fb.userNote}
                      </p>
                    )}
                  </div>
                  {renderDeleteButton(fb)}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 3. Slučování témat C (CLUSTERING) */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <p className="font-meta mb-2 text-amber-700 dark:text-amber-400">
            Slučování témat C ({clustering.length})
          </p>
          {clustering.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Zatím žádné označené položky.
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
              {clustering.map((fb) => (
                <li
                  key={fb.id}
                  className="flex items-start justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--text-primary)]">
                      {fb.clusterHeadlineCs ?? fb.originalTitle}
                    </div>
                    <div className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                      {fb.aiCategory ?? "—"} ·{" "}
                      {formatRelativeTimeCs(fb.createdAt)}
                    </div>
                    {fb.userNote && (
                      <p className="mt-1 border-l-2 border-[var(--border-strong)] pl-2 text-[var(--text-secondary)]">
                        {fb.userNote}
                      </p>
                    )}
                    {fb.clusterSourcesJson &&
                      fb.clusterSourcesJson.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 border-l border-[var(--border-subtle)] pl-2 font-mono text-[10px] text-[var(--text-muted)]">
                          {fb.clusterSourcesJson.map((s, idx) => (
                            <li key={`${s.sourceId}-${idx}`} className="truncate">
                              <span className="text-[var(--text-secondary)]">
                                [{s.sourceName}]
                              </span>{" "}
                              {s.originalTitle}
                            </li>
                          ))}
                        </ul>
                      )}
                  </div>
                  {renderDeleteButton(fb)}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 4. Textace & Rubrika B2/D (REWRITE_QUALITY) */}
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <p className="font-meta mb-2 text-[var(--text-primary)]">
            Textace &amp; Rubrika B2/D ({rewriteQuality.length})
          </p>
          {rewriteQuality.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Zatím žádné označené položky.
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto text-xs">
              {rewriteQuality.map((fb) => (
                <li
                  key={fb.id}
                  className="flex items-start justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--text-primary)]">
                      {fb.clusterHeadlineCs ?? fb.originalTitle}
                    </div>
                    <div className="font-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                      Rubrika: {fb.aiCategory ?? "—"} ·{" "}
                      {formatRelativeTimeCs(fb.createdAt)}
                    </div>
                    {fb.clusterPerexCs && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {fb.clusterPerexCs}
                      </p>
                    )}
                    {fb.userNote && (
                      <p className="mt-1 border-l-2 border-[var(--accent)] pl-2 text-[var(--text-primary)]">
                        {fb.userNote}
                      </p>
                    )}
                  </div>
                  {renderDeleteButton(fb)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
