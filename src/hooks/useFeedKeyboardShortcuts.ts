"use client";

import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import type {
  ArticleStateStatus,
  FeedViewMode,
  StoryClusterDTO,
} from "@/types/news";

interface UseFeedKeyboardShortcutsOptions {
  view: FeedViewMode;
  stories: StoryClusterDTO[];
  activeIndex: number;
  setActiveIndex: Dispatch<SetStateAction<number>>;
  searchInput: string;
  setSearchInput: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  cardRefs: RefObject<Record<string, HTMLElement | null>>;
  setOpenSaveClusterId: Dispatch<SetStateAction<string | null>>;
  setShortcutsOpen: Dispatch<SetStateAction<boolean>>;
  onChangeState: (clusterId: string, nextStatus: ArticleStateStatus) => Promise<void>;
}

/**
 * Global keyboard shortcuts for the news feed:
 * "/" or "Ctrl/Cmd+K" -> focus search
 * "j" / "k" -> next / prev card
 * "v" -> toggle Seen
 * "e" / "r" -> toggle Read
 * "o" -> open best article in new tab
 * "s" -> toggle Save to list popover
 * "?" -> toggle shortcuts help dialog
 */
export function useFeedKeyboardShortcuts({
  view,
  stories,
  activeIndex,
  setActiveIndex,
  searchInput,
  setSearchInput,
  searchInputRef,
  cardRefs,
  setOpenSaveClusterId,
  setShortcutsOpen,
  onChangeState,
}: UseFeedKeyboardShortcutsOptions) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      const isCtrlOrCmdK =
        (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k";
      const isSlash =
        e.key === "/" && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey;

      if (isCtrlOrCmdK || isSlash) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (
        e.key === "Escape" &&
        document.activeElement === searchInputRef.current
      ) {
        if (searchInput) {
          setSearchInput("");
        } else {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (view === "junk" || stories.length === 0) return;

      const lower = e.key.toLowerCase();

      if (lower === "j") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = Math.min(stories.length - 1, prev + 1);
          const story = stories[next];
          if (story) {
            cardRefs.current[story.id]?.scrollIntoView({
              block: "nearest",
              behavior: "smooth",
            });
          }
          return next;
        });
      } else if (lower === "k") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = prev <= 0 ? 0 : prev - 1;
          const story = stories[next];
          if (story) {
            cardRefs.current[story.id]?.scrollIntoView({
              block: "nearest",
              behavior: "smooth",
            });
          }
          return next;
        });
      } else if (activeIndex >= 0 && activeIndex < stories.length) {
        const current = stories[activeIndex];
        if (!current) return;

        if (lower === "v" && current.stateStatus !== "READ") {
          e.preventDefault();
          void onChangeState(
            current.id,
            current.stateStatus === "SEEN" ? "UNREAD" : "SEEN"
          );
        } else if (lower === "e" || lower === "r") {
          e.preventDefault();
          void onChangeState(
            current.id,
            current.stateStatus === "READ" ? "UNREAD" : "READ"
          );
        } else if (lower === "o") {
          e.preventDefault();
          const best =
            current.articles.find((a) => a.id === current.bestArticleId) ??
            current.articles[0];
          if (best?.url) {
            window.open(best.url, "_blank", "noopener,noreferrer");
          }
        } else if (lower === "s") {
          e.preventDefault();
          setOpenSaveClusterId((prev) =>
            prev === current.id ? null : current.id
          );
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    searchInput,
    setSearchInput,
    searchInputRef,
    cardRefs,
    view,
    stories,
    activeIndex,
    setActiveIndex,
    setOpenSaveClusterId,
    setShortcutsOpen,
    onChangeState,
  ]);
}
