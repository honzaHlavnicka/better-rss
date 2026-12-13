"use client";

import { useState, type FormEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import { ArrowUpRight, Check, RotateCcw, ThumbsUp } from "lucide-react";
import { formatExactTimeCs, formatRelativeTimeCs } from "@/lib/format";
import type { JunkArticleDTO } from "@/types/news";

interface JunkViewProps {
  items: JunkArticleDTO[];
  loading: boolean;
  isAdmin: boolean;
  onRestore: (articleId: string) => Promise<void>;
  onUsefulFeedback: (
    articleId: string,
    userNote: string,
    restore: boolean
  ) => Promise<void>;
}

export function JunkView({
  items,
  loading,
  isAdmin,
  onRestore,
  onUsefulFeedback,
}: JunkViewProps) {
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [restoreChecked, setRestoreChecked] = useState(false);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleQuickRestore(articleId: string) {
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

  async function handleUsefulSubmit(e: FormEvent, articleId: string) {
    e.preventDefault();
    setErrorMsg(null);
    setRestoringId(articleId);
    try {
      await onUsefulFeedback(articleId, note.trim(), restoreChecked);
      if (!restoreChecked) {
        setLoggedIds((prev) => ({ ...prev, [articleId]: true }));
      }
      setNote("");
      setRestoreChecked(false);
      setOpenPopoverId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Uložení zpětné vazby se nezdařilo."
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
          const isBusy = restoringId === item.id;
          const isLogged = Boolean(loggedIds[item.id]);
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

              {/* Admin-only actions; regular users see pure read-only list */}
              {isAdmin && (
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <Popover.Root
                    open={openPopoverId === item.id}
                    onOpenChange={(nextOpen) => {
                      setOpenPopoverId(nextOpen ? item.id : null);
                      if (nextOpen) {
                        setNote("");
                        setRestoreChecked(false);
                      }
                    }}
                  >
                    <Popover.Trigger asChild>
                      <button
                        type="button"
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>
                          {isLogged ? "Zapsáno do logu" : "To je užitečné"}
                        </span>
                      </button>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Content
                        align="start"
                        sideOffset={6}
                        className="z-50 w-72 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)]"
                      >
                        <p className="font-meta text-[var(--text-primary)]">
                          Mělo projít do feedu
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          Zaznamená se pro budoucí zpřesnění promptu.
                        </p>
                        <form
                          onSubmit={(e) => handleUsefulSubmit(e, item.id)}
                          className="mt-2.5 space-y-2.5"
                        >
                          <textarea
                            rows={3}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Volitelný důvod, proč je článek důležitý…"
                            maxLength={500}
                            className="w-full resize-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                          />

                          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                                restoreChecked
                                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                  : "border-[var(--border-strong)] bg-transparent"
                              }`}
                            >
                              {restoreChecked && (
                                <Check className="h-3 w-3" strokeWidth={2.2} />
                              )}
                            </span>
                            <input
                              type="checkbox"
                              checked={restoreChecked}
                              onChange={(e) =>
                                setRestoreChecked(e.target.checked)
                              }
                              className="sr-only"
                            />
                            <span>Zároveň obnovit do feedu</span>
                          </label>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setOpenPopoverId(null)}
                              className="rounded-sm px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              Zrušit
                            </button>
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-2.5 py-1 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              {isBusy
                                ? "Zpracovávám…"
                                : restoreChecked
                                  ? "Uložit a obnovit"
                                  : "Uložit feedback"}
                            </button>
                          </div>
                        </form>
                      </Popover.Content>
                    </Popover.Portal>
                  </Popover.Root>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleQuickRestore(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-transparent px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
                  >
                    <RotateCcw
                      className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                      strokeWidth={1.75}
                    />
                    <span>
                      {isBusy ? "Zpracovávám…" : "Obnovit do feedu"}
                    </span>
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
