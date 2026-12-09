"use client";

import { useState } from "react";
import { ArrowUpRight, Check, RotateCcw } from "lucide-react";
import {
  formatExactTimeCs,
  formatRelativeTimeCs,
  formatSourceCountCs,
} from "@/lib/format";
import type { StoryClusterDTO, UserListDTO } from "@/types/news";
import { SaveToListPopover } from "./SaveToListPopover";

interface StoryItemProps {
  story: StoryClusterDTO;
  lists: UserListDTO[];
  isDismissing?: boolean;
  onToggleRead: (clusterId: string, nextIsRead: boolean) => Promise<void>;
  onToggleList: (
    clusterId: string,
    listId: string,
    currentlySaved: boolean
  ) => Promise<void>;
  onCreateListAndAdd: (clusterId: string, name: string) => Promise<void>;
}

export function StoryItem({
  story,
  lists,
  isDismissing = false,
  onToggleRead,
  onToggleList,
  onCreateListAndAdd,
}: StoryItemProps) {
  const [togglingRead, setTogglingRead] = useState(false);

  const isLocalPraha = story.category === "Praha 6 & Praha";
  const bestArticle =
    story.articles.find((a) => a.id === story.bestArticleId) ??
    story.articles[0] ??
    null;

  async function handleReadClick() {
    if (togglingRead) return;
    setTogglingRead(true);
    try {
      await onToggleRead(story.id, !story.isRead);
    } finally {
      setTogglingRead(false);
    }
  }

  return (
    <article
      className={`story-row group border-b border-[var(--border-subtle)] px-2 py-6 transition-colors hover:bg-[var(--bg-hover)]/45 sm:px-3 ${
        isDismissing ? "story-row-leaving max-h-0" : "max-h-[900px]"
      }`}
    >
      {/* Top metadata line: Monospace uppercase */}
      <div className="font-meta mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-muted)]">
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
          dateTime={story.updatedAt}
          title={`Aktualizováno: ${formatExactTimeCs(story.updatedAt)}`}
        >
          {formatRelativeTimeCs(story.updatedAt)}
        </time>
        <span aria-hidden="true">•</span>
        <span>{formatSourceCountCs(story.articles.length)}</span>
      </div>

      {/* Editorial serif headline */}
      <h2 className="font-editorial max-w-[64ch] text-[21px] font-medium leading-snug tracking-tight text-[var(--text-primary)] sm:text-[23px]">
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
      <p className="mt-2.5 max-w-[68ch] text-[15px] leading-[1.65] text-[var(--text-secondary)]">
        {story.perexCs}
      </p>

      {/* Discreet inline sources row */}
      {story.articles.length > 0 && (
        <div className="mt-4 flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5 text-xs">
          <span className="font-meta text-[var(--text-muted)]">Zdroje:</span>
          {story.articles.map((article) => {
            const isBest =
              article.id === story.bestArticleId ||
              (!story.bestArticleId && article.id === story.articles[0]?.id);
            return (
              <a
                key={article.id}
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
                title={article.originalTitle}
                className={`inline-flex items-center gap-1 transition-colors ${
                  isBest
                    ? "font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="underline decoration-[var(--border-subtle)] underline-offset-[3px] hover:decoration-current">
                  {article.sourceName}
                </span>
                {isBest && (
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
            );
          })}
        </div>
      )}

      {/* Minimal editorial action bar */}
      <div className="mt-4 flex items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={togglingRead}
          onClick={handleReadClick}
          className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          {story.isRead ? (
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

        <SaveToListPopover
          clusterId={story.id}
          lists={lists}
          selectedListIds={story.listIds}
          onToggleList={onToggleList}
          onCreateAndAdd={onCreateListAndAdd}
        />
      </div>
    </article>
  );
}
