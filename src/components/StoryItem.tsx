"use client";

import { forwardRef, useMemo, useState, type FormEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowUpRight,
  Check,
  Eye,
  RotateCcw,
  ThumbsDown,
} from "lucide-react";
import {
  formatClusterDateLabelCs,
  formatExactTimeCs,
  formatShortPragueTime,
  formatSourceCountCs,
} from "@/lib/format";
import type {
  ArticleStateStatus,
  StoryArticleDTO,
  StoryClusterDTO,
  UserListDTO,
} from "@/types/news";
import { SaveToListPopover } from "./SaveToListPopover";

interface StoryItemProps {
  story: StoryClusterDTO;
  lists: UserListDTO[];
  isActive?: boolean;
  isDismissing?: boolean;
  savePopoverOpen?: boolean;
  onSavePopoverOpenChange?: (open: boolean) => void;
  onSelectCard?: () => void;
  onChangeState: (
    clusterId: string,
    nextStatus: ArticleStateStatus
  ) => Promise<void>;
  onToggleList: (
    clusterId: string,
    listId: string,
    currentlySaved: boolean
  ) => Promise<void>;
  onCreateListAndAdd: (clusterId: string, name: string) => Promise<void>;
  onMarkJunkFeedback: (clusterId: string, userNote: string) => Promise<void>;
}

interface GroupedSource {
  sourceId: string;
  sourceName: string;
  isBest: boolean;
  primaryArticle: StoryArticleDTO;
  articles: StoryArticleDTO[];
}

export const StoryItem = forwardRef<HTMLElement, StoryItemProps>(
  function StoryItem(
    {
      story,
      lists,
      isActive = false,
      isDismissing = false,
      savePopoverOpen,
      onSavePopoverOpenChange,
      onSelectCard,
      onChangeState,
      onToggleList,
      onCreateListAndAdd,
      onMarkJunkFeedback,
    },
    ref
  ) {
    const [busyAction, setBusyAction] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [junkPopoverOpen, setJunkPopoverOpen] = useState(false);
    const [junkNote, setJunkNote] = useState("");
    const [submittingJunk, setSubmittingJunk] = useState(false);

    const isLocalPraha = story.category === "Praha 6 & Praha";
    const isSeen = story.stateStatus === "SEEN";
    const isRead = story.stateStatus === "READ";

    const bestArticle =
      story.articles.find((a) => a.id === story.bestArticleId) ??
      story.articles[0] ??
      null;

    // Group articles by sourceId so duplicate media names (ČT24 · ČT24) never appear
    const groupedSources = useMemo<GroupedSource[]>(() => {
      const map = new Map<string, StoryArticleDTO[]>();
      for (const art of story.articles) {
        const list = map.get(art.sourceId) ?? [];
        list.push(art);
        map.set(art.sourceId, list);
      }

      const bestId = bestArticle?.id ?? null;
      const groups: GroupedSource[] = [];

      for (const [sourceId, arts] of map.entries()) {
        const sorted = [...arts].sort((a, b) => {
          if (a.id === bestId) return -1;
          if (b.id === bestId) return 1;
          return (
            new Date(b.publishedAt).getTime() -
            new Date(a.publishedAt).getTime()
          );
        });
        const containsBest = sorted.some((a) => a.id === bestId);
        groups.push({
          sourceId,
          sourceName: sorted[0].sourceName,
          isBest: containsBest,
          primaryArticle: sorted[0],
          articles: sorted,
        });
      }

      groups.sort((a, b) => {
        if (a.isBest && !b.isBest) return -1;
        if (!a.isBest && b.isBest) return 1;
        return (
          b.primaryArticle.sourcePriority - a.primaryArticle.sourcePriority
        );
      });

      return groups;
    }, [story.articles, bestArticle?.id]);

    async function handleStatusAction(nextStatus: ArticleStateStatus) {
      if (busyAction) return;
      setBusyAction(true);
      try {
        await onChangeState(story.id, nextStatus);
      } finally {
        setBusyAction(false);
      }
    }

    async function handleJunkSubmit(e: FormEvent) {
      e.preventDefault();
      if (submittingJunk) return;
      setSubmittingJunk(true);
      try {
        await onMarkJunkFeedback(story.id, junkNote.trim());
        setJunkNote("");
        setJunkPopoverOpen(false);
      } finally {
        setSubmittingJunk(false);
      }
    }

    const showImage = Boolean(story.imageUrl) && !imgFailed;
    const dateLabel = formatClusterDateLabelCs(
      story.firstPublishedAt,
      story.latestPublishedAt,
      story.articles.length
    );

    return (
      <article
        ref={ref}
        onClick={onSelectCard}
        className={`story-row group border-b border-[var(--border-subtle)] px-2 py-6 transition-all hover:bg-[var(--bg-hover)]/45 sm:px-3 ${
          isActive
            ? "border-l-2 border-l-[var(--accent)] pl-3 sm:pl-4"
            : "border-l-2 border-l-transparent"
        } ${
          isSeen
            ? "opacity-55 hover:opacity-85"
            : ""
        } ${isDismissing ? "story-row-leaving max-h-0" : "max-h-[1000px]"}`}
      >
        <div className="flex items-start gap-4 sm:gap-5">
          {/* Optional left-side editorial thumbnail (auto-collapses cleanly on error) */}
          {showImage && (
            <a
              href={bestArticle?.url ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={-1}
              className="mt-0.5 block h-20 w-20 shrink-0 overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-hover)] sm:h-24 sm:w-36"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={story.imageUrl!}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className={`h-full w-full object-cover transition-all ${
                  isSeen ? "grayscale-[50%]" : ""
                }`}
              />
            </a>
          )}

          {/* Editorial text body */}
          <div className="min-w-0 flex-1">
            {/* Top metadata line: Monospace uppercase */}
            <div className="font-meta mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-muted)]">
              <span
                className={
                  isLocalPraha
                    ? "inline-flex items-center gap-1.5 font-medium text-[var(--accent)]"
                    : "text-[var(--text-secondary)]"
                }
              >
                {isLocalPraha && (
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-[1px] bg-[var(--accent)]"
                    aria-hidden="true"
                  />
                )}
                {story.category}
              </span>
              <span aria-hidden="true">•</span>
              <time
                dateTime={story.latestPublishedAt}
                title={`Vydáno: ${formatExactTimeCs(story.latestPublishedAt)}`}
              >
                {dateLabel}
              </time>
              <span aria-hidden="true">•</span>
              <span>{formatSourceCountCs(groupedSources.length)}</span>
            </div>

            {/* Editorial serif headline */}
            <h2
              className={`font-editorial max-w-[64ch] text-[20px] font-medium leading-snug tracking-tight sm:text-[22px] ${
                isSeen
                  ? "text-[var(--text-secondary)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {bestArticle ? (
                <a
                  href={bestArticle.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="decoration-[var(--border-strong)] underline-offset-4 hover:underline"
                >
                  {story.headlineCs}
                </a>
              ) : (
                story.headlineCs
              )}
            </h2>

            {/* Inverted-pyramid perex */}
            <p className="mt-2 max-w-[68ch] text-[15px] leading-[1.65] text-[var(--text-secondary)]">
              {story.perexCs}
            </p>

            {/* Grouped discreet inline sources row */}
            {groupedSources.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5 text-xs">
                <span className="font-meta text-[var(--text-muted)]">
                  Zdroje:
                </span>
                {groupedSources.map((group) => {
                  const extraCount = group.articles.length - 1;
                  return (
                    <span
                      key={group.sourceId}
                      className="inline-flex items-baseline gap-1"
                    >
                      <a
                        href={group.primaryArticle.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={group.primaryArticle.originalTitle}
                        className={`inline-flex items-center gap-1 transition-colors ${
                          group.isBest
                            ? "font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="underline decoration-[var(--border-subtle)] underline-offset-[3px] hover:decoration-current">
                          {group.sourceName}
                        </span>
                        {group.isBest && (
                          <span className="font-meta text-[10px] text-[var(--accent)]">
                            · Doporučený zdroj
                          </span>
                        )}
                        <ArrowUpRight
                          className="h-3 w-3 opacity-60"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </a>

                      {extraCount > 0 && (
                        <Popover.Root>
                          <Popover.Trigger asChild>
                            <button
                              type="button"
                              title={`Zobrazit všech ${group.articles.length} článků z ${group.sourceName}`}
                              className="font-meta rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.2 text-[10px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            >
                              +{extraCount}
                            </button>
                          </Popover.Trigger>
                          <Popover.Portal>
                            <Popover.Content
                              align="start"
                              sideOffset={6}
                              className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-[var(--text-primary)]"
                            >
                              <div className="font-meta mb-2 border-b border-[var(--border-subtle)] pb-1.5 text-[var(--text-muted)]">
                                {group.sourceName} ({group.articles.length}{" "}
                                články)
                              </div>
                              <ul className="max-h-60 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                                {group.articles.map((art) => (
                                  <li key={art.id} className="py-2">
                                    <a
                                      href={art.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="group/item block text-xs leading-snug text-[var(--text-primary)] hover:text-[var(--accent)]"
                                    >
                                      <span className="group-hover/item:underline">
                                        {art.originalTitle}
                                      </span>
                                      <span className="font-meta mt-1 block text-[10px] text-[var(--text-muted)]">
                                        {formatShortPragueTime(art.publishedAt)}
                                      </span>
                                    </a>
                                  </li>
                                ))}
                              </ul>
                            </Popover.Content>
                          </Popover.Portal>
                        </Popover.Root>
                      )}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Minimal editorial action bar */}
            <div className="mt-4 flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleStatusAction(isRead ? "UNREAD" : "READ")}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                {isRead ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Vrátit do nepřečtených</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Přečteno</span>
                  </>
                )}
              </button>

              {!isRead && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleStatusAction(isSeen ? "UNREAD" : "SEEN")
                  }
                  aria-pressed={isSeen}
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs transition-colors disabled:opacity-50 ${
                    isSeen
                      ? "border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{isSeen ? "Viděno" : "Viděno"}</span>
                  {isSeen && (
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              )}

              <SaveToListPopover
                clusterId={story.id}
                lists={lists}
                selectedListIds={story.listIds}
                open={savePopoverOpen}
                onOpenChange={onSavePopoverOpenChange}
                onToggleList={onToggleList}
                onCreateAndAdd={onCreateListAndAdd}
              />

              {/* Zero-cost eval feedback: "Balast" (FALSE_POSITIVE) */}
              {!isRead && (
                <Popover.Root
                  open={junkPopoverOpen}
                  onOpenChange={setJunkPopoverOpen}
                >
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      title="Označit jako nerelevantní balast pro budoucí ladění filtru"
                      className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Balast</span>
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      align="start"
                      sideOffset={6}
                      className="z-50 w-72 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)]"
                    >
                      <p className="font-meta text-[var(--text-primary)]">
                        Označit jako nerelevantní
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Zaznamená se pro budoucí zpřesnění filtru a skryje se z
                        feedu.
                      </p>
                      <form onSubmit={handleJunkSubmit} className="mt-2.5">
                        <textarea
                          rows={3}
                          value={junkNote}
                          onChange={(e) => setJunkNote(e.target.value)}
                          placeholder="Volitelný důvod pro budoucí úpravu promptu…"
                          maxLength={500}
                          className="w-full resize-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                        />
                        <div className="mt-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setJunkPopoverOpen(false)}
                            className="rounded-sm px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            Zrušit
                          </button>
                          <button
                            type="submit"
                            disabled={submittingJunk}
                            className="rounded-sm border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {submittingJunk
                              ? "Ukládám…"
                              : "Potvrdit a skrýt"}
                          </button>
                        </div>
                      </form>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }
);
