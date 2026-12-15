"use client";

import { forwardRef, useMemo, useState, type FormEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowUpRight,
  Check,
  Eye,
  Flag,
  RotateCcw,
  Sparkles,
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
import { ShareStoryButton } from "./ShareStoryButton";

export type FeedCardFeedbackVerdict =
  | "FALSE_POSITIVE"
  | "CLUSTERING"
  | "REWRITE_QUALITY";

const FEEDBACK_OPTIONS: Array<{
  verdict: FeedCardFeedbackVerdict;
  label: string;
}> = [
  { verdict: "FALSE_POSITIVE", label: "Balast" },
  { verdict: "CLUSTERING", label: "Slučování" },
  { verdict: "REWRITE_QUALITY", label: "Textace / Rubrika" },
];

interface StoryItemProps {
  story: StoryClusterDTO;
  lists?: UserListDTO[];
  isAdmin?: boolean;
  readOnly?: boolean;
  isActive?: boolean;
  isDismissing?: boolean;
  savePopoverOpen?: boolean;
  onSavePopoverOpenChange?: (open: boolean) => void;
  onSelectCard?: () => void;
  onChangeState?: (
    clusterId: string,
    nextStatus: ArticleStateStatus
  ) => Promise<void>;
  onToggleList?: (
    clusterId: string,
    listId: string,
    currentlySaved: boolean
  ) => Promise<void>;
  onCreateListAndAdd?: (clusterId: string, name: string) => Promise<void>;
  onSubmitFeedback?: (
    clusterId: string,
    verdict: FeedCardFeedbackVerdict,
    userNote: string
  ) => Promise<void>;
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
      lists = [],
      isAdmin = false,
      readOnly = false,
      isActive = false,
      isDismissing = false,
      savePopoverOpen,
      onSavePopoverOpenChange,
      onSelectCard,
      onChangeState,
      onToggleList,
      onCreateListAndAdd,
      onSubmitFeedback,
    },
    ref
  ) {
    const [busyAction, setBusyAction] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const [feedbackVerdict, setFeedbackVerdict] =
      useState<FeedCardFeedbackVerdict>("FALSE_POSITIVE");
    const [feedbackNote, setFeedbackNote] = useState("");
    const [submittingFeedback, setSubmittingFeedback] = useState(false);

    const isLocalPraha = story.category === "Praha 6 & Praha";
    const isSeen = !readOnly && story.stateStatus === "SEEN";
    const isRead = !readOnly && story.stateStatus === "READ";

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
      if (busyAction || !onChangeState) return;
      setBusyAction(true);
      try {
        await onChangeState(story.id, nextStatus);
      } finally {
        setBusyAction(false);
      }
    }

    async function handleFeedbackSubmit(e: FormEvent) {
      e.preventDefault();
      if (submittingFeedback || !onSubmitFeedback) return;
      setSubmittingFeedback(true);
      try {
        await onSubmitFeedback(story.id, feedbackVerdict, feedbackNote.trim());
        setFeedbackNote("");
        setFeedbackOpen(false);
      } finally {
        setSubmittingFeedback(false);
      }
    }

    const showImage = Boolean(story.imageUrl) && !imgFailed;
    const dateLabel = formatClusterDateLabelCs(
      story.firstPublishedAt,
      story.latestPublishedAt,
      story.articles.length
    );

    // to Google AI directly (but with safety warning and 7s waiting time)
    //const googleAiUrl = `https://www.google.com/search?udm=50&q=${encodeURIComponent(story.headlineCs)}`;
    
    // to Google search with ai button
    const googleAiUrl = `https://www.google.com/search?q=${encodeURIComponent(story.headlineCs)}`;

    return (
      <article
        ref={ref}
        onClick={onSelectCard}
        className={`story-row group border-b border-l-2 border-b-[var(--border-subtle)] border-l-transparent px-2 py-6 transition-all hover:bg-[var(--bg-hover)]/45 sm:px-3 ${
          isActive ? "story-row-active" : ""
        } ${isSeen ? "opacity-55 hover:opacity-85" : ""} ${
          isDismissing ? "story-row-leaving max-h-0" : "max-h-[1000px]"
        }`}
      >
        <div
          className={
            showImage
              ? "grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-x-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-x-5"
              : "min-w-0"
          }
        >
          {/* Optional left-side editorial thumbnail: row 1 on mobile, spans rows 1-2 on desktop */}
          {showImage && (
            <a
              href={bestArticle?.url ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={-1}
              className="col-start-1 row-start-1 mt-0.5 block h-20 w-20 shrink-0 overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-hover)] sm:row-span-2 sm:h-24 sm:w-36"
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

          {/* Top block: Metadata + Headline (beside image on both mobile & desktop) */}
          <div className={showImage ? "col-start-2 row-start-1 min-w-0" : "min-w-0"}>
            {/* Top metadata line: Monospace uppercase */}
            <div className="font-meta mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-muted)] sm:mb-2">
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
              className={`font-editorial max-w-[64ch] text-[19px] font-medium leading-snug tracking-tight sm:text-[22px] ${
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
          </div>

          {/* Bottom block: Perex + Sources + Action bar (full-width on mobile, right column on desktop) */}
          <div
            className={
              showImage
                ? "col-span-2 row-start-2 mt-2.5 min-w-0 sm:col-span-1 sm:col-start-2 sm:mt-0"
                : "min-w-0"
            }
          >
            {/* Inverted-pyramid perex */}
            <p className="max-w-[68ch] text-[15px] leading-[1.65] text-[var(--text-secondary)] sm:mt-2">
              {story.perexCs}
            </p>

            {/* Grouped discreet inline sources row + subtle AI link */}
            {groupedSources.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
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

                <a
                  href={googleAiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Zeptat se Google AI na: ${story.headlineCs}`}
                  className="font-meta inline-flex items-center gap-1 rounded-sm border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  <Sparkles className="h-2.5 w-2.5 opacity-75" strokeWidth={1.75} />
                  <span>AI</span>
                </a>
              </div>
            )}

            {/* Minimal editorial action bar */}
            <div className="mt-4 flex flex-wrap items-center gap-2 pt-0.5">
              {!readOnly && onChangeState && (
                <>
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
                      <span>Viděno</span>
                      {isSeen && (
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}
                </>
              )}

              {!readOnly && onToggleList && onCreateListAndAdd && (
                <SaveToListPopover
                  clusterId={story.id}
                  lists={lists}
                  selectedListIds={story.listIds}
                  open={savePopoverOpen}
                  onOpenChange={onSavePopoverOpenChange}
                  onToggleList={onToggleList}
                  onCreateAndAdd={onCreateListAndAdd}
                />
              )}

              <ShareStoryButton clusterId={story.id} />

              {/* Admin-only non-destructive Feedback Popover */}
              {!readOnly && isAdmin && onSubmitFeedback && (
                <Popover.Root
                  open={feedbackOpen}
                  onOpenChange={(nextOpen) => {
                    setFeedbackOpen(nextOpen);
                    if (nextOpen) {
                      setFeedbackNote("");
                    }
                  }}
                >
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      title={
                        story.hasFeedback
                          ? "Feedback uložen — kliknutím můžete přidat další poznámku"
                          : "Odeslat admin feedback k filtru, slučování nebo textaci"
                      }
                      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs transition-colors ${
                        story.hasFeedback
                          ? "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                          : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Flag
                        className={`h-3.5 w-3.5 ${story.hasFeedback ? "text-[var(--accent)]" : ""}`}
                        strokeWidth={1.75}
                      />
                      <span>Feedback</span>
                      {story.hasFeedback && (
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      align="start"
                      sideOffset={6}
                      className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)]"
                    >
                      <p className="font-meta text-[var(--text-primary)]">
                        Admin feedback k tématu
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Zaznamená se pro ladění promptů. Karta zůstane ve feedu
                        beze změny.
                      </p>

                      <form
                        onSubmit={handleFeedbackSubmit}
                        className="mt-3 space-y-2.5"
                      >
                        <div
                          role="radiogroup"
                          aria-label="Typ problému"
                          className="grid grid-cols-3 gap-1"
                        >
                          {FEEDBACK_OPTIONS.map((opt) => {
                            const selected = feedbackVerdict === opt.verdict;
                            return (
                              <button
                                key={opt.verdict}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => setFeedbackVerdict(opt.verdict)}
                                className={`rounded-sm border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        <textarea
                          rows={3}
                          value={feedbackNote}
                          onChange={(e) => setFeedbackNote(e.target.value)}
                          placeholder="Co přesně je špatně? (volitelné)"
                          maxLength={500}
                          className="w-full resize-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                        />

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setFeedbackOpen(false)}
                            className="rounded-sm px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            Zrušit
                          </button>
                          <button
                            type="submit"
                            disabled={submittingFeedback}
                            className="rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-2.5 py-1 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {submittingFeedback
                              ? "Ukládám…"
                              : "Uložit feedback"}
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
