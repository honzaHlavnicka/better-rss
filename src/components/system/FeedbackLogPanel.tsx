"use client";

import { Download } from "lucide-react";
import { formatRelativeTimeCs } from "@/lib/format";
import type { SystemDashboardDTO } from "@/types/news";

interface FeedbackLogPanelProps {
  feedback: SystemDashboardDTO["feedback"];
}

export function FeedbackLogPanel({ feedback }: FeedbackLogPanelProps) {
  const falsePositives = feedback.filter((f) => f.verdict === "FALSE_POSITIVE");
  const falseNegatives = feedback.filter((f) => f.verdict === "FALSE_NEGATIVE");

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
                    {fb.sourceName} · Důvod AI: {fb.aiRejectionReason ?? "—"} ·{" "}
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
  );
}
