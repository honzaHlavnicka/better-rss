"use client";

import { useState } from "react";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { formatExactTimeCs, formatRelativeTimeCs } from "@/lib/format";
import type { JunkArticleDTO } from "@/types/news";

interface JunkViewProps {
  items: JunkArticleDTO[];
  loading: boolean;
  onRestore: (articleId: string) => Promise<void>;
}

export function JunkView({ items, loading, onRestore }: JunkViewProps) {
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRestore(articleId: string) {
    setErrorMsg(null);
    setRestoringId(articleId);
    try {
      await onRestore(articleId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Obnovení článku se nezdařilo."
      );
    } finally {
      setRestoringId(null);
    }
  }

  if (loading) {
    return (
      <div className="divide-y divide-[var(--border-subtle)]">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="animate-pulse py-5">
            <div className="h-3 w-36 rounded-sm bg-[var(--border-subtle)]" />
            <div className="mt-3 h-5 w-3/4 rounded-sm bg-[var(--border-subtle)]" />
            <div className="mt-2 h-3.5 w-1/2 rounded-sm bg-[var(--border-subtle)]" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="border-t border-[var(--border-subtle)] py-16 text-center">
        <p className="font-editorial text-lg text-[var(--text-primary)]">
          Skrytá složka je prázdná
        </p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Zatím nebyly vyřazeny žádné bulvární ani irelevantní články.
        </p>
      </div>
    );
  }

  return (
    <div>
      {errorMsg && (
        <div className="mb-4 rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
          {errorMsg}
        </div>
      )}

      <div className="border-t border-[var(--border-subtle)]">
        {items.map((item) => {
          const isRestoring = restoringId === item.id;
          return (
            <article
              key={item.id}
              className="border-b border-[var(--border-subtle)] px-2 py-5 transition-colors hover:bg-[var(--bg-hover)]/45 sm:px-3"
            >
              <div className="font-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-muted)]">
                <span className="text-[var(--text-secondary)]">
                  {item.sourceName}
                </span>
                <span aria-hidden="true">•</span>
                <time
                  dateTime={item.fetchedAt}
                  title={`Staženo: ${formatExactTimeCs(item.fetchedAt)}`}
                >
                  {formatRelativeTimeCs(item.fetchedAt)}
                </time>
                <span aria-hidden="true">•</span>
                <span>{item.language}</span>
              </div>

              <h3 className="font-editorial mt-2 max-w-[66ch] text-lg font-normal leading-snug text-[var(--text-primary)]">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-baseline gap-1 hover:underline"
                >
                  <span>{item.originalTitle}</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 translate-y-0.5 opacity-60"
                    strokeWidth={1.75}
                  />
                </a>
              </h3>

              <p className="mt-2 max-w-[68ch] border-l-2 border-[var(--border-strong)] pl-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                <span className="font-meta mr-2 text-[var(--text-muted)]">
                  Důvod vyřazení:
                </span>
                {item.rejectionReason || "Vyřazeno automatickým filtrem."}
              </p>

              <div className="mt-3.5">
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => handleRestore(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <RotateCcw
                    className={`h-3.5 w-3.5 ${isRestoring ? "animate-spin" : ""}`}
                    strokeWidth={1.75}
                  />
                  <span>
                    {isRestoring ? "Zpracovávám a obnovuji…" : "Obnovit do feedu"}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
