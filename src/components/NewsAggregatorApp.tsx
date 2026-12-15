"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ChevronDown, X } from "lucide-react";
import { useFeedKeyboardShortcuts } from "@/hooks/useFeedKeyboardShortcuts";
import { usePipelinePolling } from "@/hooks/usePipelinePolling";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type {
  ArticleStateStatus,
  CurrentUserDTO,
  FeedViewMode,
  JunkArticleDTO,
  ManualRefreshQuotaDTO,
  PipelineRunDTO,
  StoryClusterDTO,
  UserListDTO,
} from "@/types/news";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { CategoryFilterBar } from "./feed/CategoryFilterBar";
import { FeedHeader } from "./feed/FeedHeader";
import { FeedSidebar, type FeedCounts } from "./feed/FeedSidebar";
import { JunkView } from "./JunkView";
import { KeyboardShortcutsDialog } from "./KeyboardShortcutsDialog";
import { ListsManagerDialog } from "./ListsManagerDialog";
import { StoryItem, type FeedCardFeedbackVerdict } from "./StoryItem";

interface NewsAggregatorAppProps {
  initialUser: CurrentUserDTO;
  initialView?: FeedViewMode;
  initialListId?: string | null;
}

const PAGE_SIZE = 60;

export function NewsAggregatorApp({
  initialUser,
  initialView = "unread",
  initialListId = null,
}: NewsAggregatorAppProps) {
  const [currentUser, setCurrentUser] = useState<CurrentUserDTO>(initialUser);
  const [refreshQuota, setRefreshQuota] =
    useState<ManualRefreshQuotaDTO | null>({
      canRefresh:
        initialUser.role === "ADMIN" || initialUser.canManualRefresh,
      isAdmin: initialUser.role === "ADMIN",
      inCooldown: false,
      cooldownMinutes: 90,
      lastRunAt: null,
      minutesSinceLastRun: null,
      retryAfterMinutes: 0,
      nextAvailableAt: null,
    });

  const [view, setView] = useState<FeedViewMode>(initialView);
  const [activeListId, setActiveListId] = useState<string | null>(
    initialListId
  );
  const [category, setCategory] = useState<string>("Vše");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [stories, setStories] = useState<StoryClusterDTO[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [junkItems, setJunkItems] = useState<JunkArticleDTO[]>([]);
  const [lists, setLists] = useState<UserListDTO[]>([]);
  const [counts, setCounts] = useState<FeedCounts>({
    unread: 0,
    seen: 0,
    read: 0,
    junk: 0,
    brokenSources: 0,
  });
  const [lastRun, setLastRun] = useState<PipelineRunDTO | null>(null);

  const [loading, setLoading] = useState(true);
  const [dismissingIds, setDismissingIds] = useState<Record<string, boolean>>(
    {}
  );
  const [clearingSeen, setClearingSeen] = useState(false);

  // Desktop keyboard focus state
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [openSaveClusterId, setOpenSaveClusterId] = useState<string | null>(
    null
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [undoToast, setUndoToast] = useState<{
    clusterId: string;
    headline: string;
    previousStatus: ArticleStateStatus;
  } | null>(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [listsDialogOpen, setListsDialogOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const isAdmin = currentUser.role === "ADMIN";

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Reset keyboard selection when view/filter/search changes
  useEffect(() => {
    setActiveIndex(-1);
    setOpenSaveClusterId(null);
  }, [view, activeListId, category, debouncedQuery]);

  const fetchLists = useCallback(async () => {
    const res = await fetch("/api/lists", { cache: "no-store" });
    if (await handleSuspendedResponse(res)) return;
    if (res.ok) {
      const data = await res.json();
      setLists(data.lists ?? []);
    }
  }, []);

  const buildStoriesParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      params.set("view", view);
      if (view === "list" && activeListId) params.set("listId", activeListId);
      if (category !== "Vše") params.set("category", category);
      if (debouncedQuery) params.set("q", debouncedQuery);
      params.set("limit", String(PAGE_SIZE));
      if (offset > 0) params.set("offset", String(offset));
      return params;
    },
    [view, activeListId, category, debouncedQuery]
  );

  const resumeIfRunningRef = useRef<(run: PipelineRunDTO | null) => void>(
    () => {}
  );

  const fetchContent = useCallback(async () => {
    setLoading(true);
    setHasMore(false);
    try {
      if (view === "junk") {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set("q", debouncedQuery);
        const [junkRes, metaRes] = await Promise.all([
          fetch(`/api/junk?${params.toString()}`, { cache: "no-store" }),
          fetch(`/api/stories?view=unread&limit=1`, { cache: "no-store" }),
        ]);
        if (
          (await handleSuspendedResponse(junkRes)) ||
          (await handleSuspendedResponse(metaRes))
        ) {
          return;
        }
        if (junkRes.ok) {
          const data = await junkRes.json();
          setJunkItems(data.items ?? []);
        }
        if (metaRes.ok) {
          const meta = await metaRes.json();
          if (meta.counts) setCounts(meta.counts);
          if (meta.refreshQuota) setRefreshQuota(meta.refreshQuota);
          if (meta.currentUser) setCurrentUser(meta.currentUser);
          if (meta.lastRun) {
            setLastRun(meta.lastRun);
            resumeIfRunningRef.current(meta.lastRun);
          }
        }
      } else {
        const params = buildStoriesParams(0);
        const res = await fetch(`/api/stories?${params.toString()}`, {
          cache: "no-store",
        });
        if (await handleSuspendedResponse(res)) return;
        if (res.ok) {
          const data = await res.json();
          setStories(data.stories ?? []);
          setHasMore(Boolean(data.hasMore));
          if (data.counts) setCounts(data.counts);
          if (data.refreshQuota) setRefreshQuota(data.refreshQuota);
          if (data.currentUser) setCurrentUser(data.currentUser);
          if (data.lastRun) {
            setLastRun(data.lastRun);
            resumeIfRunningRef.current(data.lastRun);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [view, debouncedQuery, buildStoriesParams]);

  const handleCooldownHit = useCallback(
    (info: {
      retryAfterMinutes: number;
      nextAvailableAt: string | null;
      lastRunAt: string | null;
    }) => {
      setRefreshQuota((prev) =>
        prev
          ? {
              ...prev,
              inCooldown: true,
              retryAfterMinutes: info.retryAfterMinutes,
              nextAvailableAt: info.nextAvailableAt,
              lastRunAt: info.lastRunAt,
            }
          : prev
      );
    },
    []
  );

  const {
    pipelineRunning,
    pipelineStage,
    pipelineProgressText,
    pipelineBanner,
    resumeIfRunning,
    triggerManualRefresh,
    dismissBanner,
  } = usePipelinePolling({
    onCompleted: fetchContent,
    onLastRunChange: setLastRun,
    onCooldownHit: handleCooldownHit,
  });

  useEffect(() => {
    resumeIfRunningRef.current = resumeIfRunning;
  }, [resumeIfRunning]);

  useEffect(() => {
    fetchLists();
  }, [fetchLists]);

  const activityMountedRef = useRef(false);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  useEffect(() => {
    if (!activityMountedRef.current) {
      activityMountedRef.current = true;
      return;
    }

    const parts: string[] = [`Pohled: ${view}`];
    if (view === "list" && activeListId) {
      parts.push(`seznam=${activeListId}`);
    }
    if (category && category !== "Vše" && view !== "junk") {
      parts.push(`kategorie=${category}`);
    }
    if (debouncedQuery.trim()) {
      parts.push(`hledání="${debouncedQuery.trim()}"`);
    }

    const path =
      view === "unread"
        ? "/"
        : view === "list" && activeListId
          ? `/?view=list&listId=${activeListId}`
          : `/?view=${view}`;

    void fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType: "FEED_VIEW",
        path,
        detail: parts.join(" · "),
      }),
      keepalive: true,
    }).catch(() => {
      // Activity logging must never interrupt feed browsing
    });
  }, [view, activeListId, category, debouncedQuery]);

  async function handleLoadMore() {
    if (loadingMore || !hasMore || view === "junk") return;
    setLoadingMore(true);
    try {
      const params = buildStoriesParams(stories.length);
      const res = await fetch(`/api/stories?${params.toString()}`, {
        cache: "no-store",
      });
      if (await handleSuspendedResponse(res)) return;
      if (!res.ok) return;
      const data = await res.json();
      const nextStories: StoryClusterDTO[] = data.stories ?? [];
      setStories((prev) => {
        const seenIds = new Set(prev.map((s) => s.id));
        const uniqueNext = nextStories.filter((s) => !seenIds.has(s.id));
        return [...prev, ...uniqueNext];
      });
      setHasMore(Boolean(data.hasMore));
      if (data.counts) setCounts(data.counts);
    } finally {
      setLoadingMore(false);
    }
  }

  const handleChangeState = useCallback(
    async (clusterId: string, nextStatus: ArticleStateStatus) => {
      const targetStory = stories.find((s) => s.id === clusterId);
      const prevStatus: ArticleStateStatus =
        targetStory?.stateStatus ?? "UNREAD";
      if (prevStatus === nextStatus) return;

      const shouldAnimateOut =
        (view === "unread" && nextStatus === "READ") ||
        (view === "read" && nextStatus !== "READ");

      if (shouldAnimateOut) {
        setDismissingIds((prev) => ({ ...prev, [clusterId]: true }));
      }

      const res = await fetch(`/api/stories/${clusterId}/read`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (await handleSuspendedResponse(res)) return;

      if (!res.ok) {
        setDismissingIds((prev) => {
          const copy = { ...prev };
          delete copy[clusterId];
          return copy;
        });
        return;
      }

      setCounts((prev) => {
        let unread = prev.unread;
        let seen = prev.seen;
        let read = prev.read;

        if (prevStatus === "READ") read = Math.max(0, read - 1);
        else unread = Math.max(0, unread - 1);
        if (prevStatus === "SEEN") seen = Math.max(0, seen - 1);

        if (nextStatus === "READ") read += 1;
        else unread += 1;
        if (nextStatus === "SEEN") seen += 1;

        return { ...prev, unread, seen, read };
      });

      if (shouldAnimateOut) {
        setTimeout(() => {
          setStories((prev) => prev.filter((s) => s.id !== clusterId));
          setDismissingIds((prev) => {
            const copy = { ...prev };
            delete copy[clusterId];
            return copy;
          });
        }, 250);

        if (targetStory && nextStatus === "READ") {
          if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
          setUndoToast({
            clusterId,
            headline: targetStory.headlineCs,
            previousStatus: prevStatus,
          });
          undoTimerRef.current = setTimeout(() => setUndoToast(null), 5000);
        }
      } else {
        setStories((prev) =>
          prev.map((s) =>
            s.id === clusterId
              ? {
                  ...s,
                  stateStatus: nextStatus,
                  isRead: nextStatus === "READ",
                }
              : s
          )
        );
      }
    },
    [stories, view]
  );

  useFeedKeyboardShortcuts({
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
    onChangeState: handleChangeState,
  });

  async function handleClearSeen() {
    if (clearingSeen || counts.seen === 0) return;
    setClearingSeen(true);
    try {
      const res = await fetch("/api/stories/clear-seen", { method: "POST" });
      if (await handleSuspendedResponse(res)) return;
      if (!res.ok) return;
      const data = await res.json();
      const clearedSet = new Set<string>(data.clearedIds ?? []);

      setStories((prev) => prev.filter((s) => !clearedSet.has(s.id)));
      setCounts((prev) => ({
        ...prev,
        unread: Math.max(0, prev.unread - clearedSet.size),
        seen: 0,
        read: prev.read + clearedSet.size,
      }));
      setActiveIndex(-1);
    } finally {
      setClearingSeen(false);
    }
  }

  async function handleUndoRead() {
    if (!undoToast) return;
    const { clusterId, previousStatus } = undoToast;
    setUndoToast(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);

    const res = await fetch(`/api/stories/${clusterId}/read`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: previousStatus }),
    });
    if (await handleSuspendedResponse(res)) return;
    await fetchContent();
  }

  // Non-destructive admin feedback: keeps card untouched in feed, marks subtle hasFeedback indicator
  async function handleSubmitFeedback(
    clusterId: string,
    verdict: FeedCardFeedbackVerdict,
    userNote: string
  ) {
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verdict,
        clusterId,
        userNote,
      }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;

    setStories((prev) =>
      prev.map((s) => (s.id === clusterId ? { ...s, hasFeedback: true } : s))
    );
  }

  async function handleUsefulFeedback(
    articleId: string,
    userNote: string,
    restore: boolean
  ) {
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verdict: "FALSE_NEGATIVE",
        articleId,
        userNote,
        restore,
      }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? "Uložení zpětné vazby se nezdařilo.");
    }
    if (restore) {
      setJunkItems((prev) => prev.filter((i) => i.id !== articleId));
      setCounts((prev) => ({
        ...prev,
        junk: Math.max(0, prev.junk - 1),
        unread: prev.unread + 1,
      }));
    }
  }

  async function handleToggleList(
    clusterId: string,
    listId: string,
    currentlySaved: boolean
  ) {
    const res = await fetch(`/api/lists/${listId}/items`, {
      method: currentlySaved ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clusterId }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;

    setStories((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== clusterId) return s;
        const nextListIds = currentlySaved
          ? s.listIds.filter((id) => id !== listId)
          : Array.from(new Set([...s.listIds, listId]));
        return { ...s, listIds: nextListIds };
      });
      if (view === "list" && activeListId === listId && currentlySaved) {
        return updated.filter((s) => s.id !== clusterId);
      }
      return updated;
    });

    setLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              itemCount: Math.max(0, l.itemCount + (currentlySaved ? -1 : 1)),
            }
          : l
      )
    );
  }

  async function handleCreateList(name: string): Promise<UserListDTO | null> {
    const res = await fetch("/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (await handleSuspendedResponse(res)) return null;
    if (!res.ok) return null;
    const data = await res.json();
    if (data.list) {
      setLists((prev) => [...prev, data.list]);
      return data.list as UserListDTO;
    }
    return null;
  }

  async function handleCreateListAndAdd(clusterId: string, name: string) {
    const created = await handleCreateList(name);
    if (!created) return;
    await handleToggleList(clusterId, created.id, false);
  }

  async function handleRenameList(listId: string, name: string) {
    const res = await fetch(`/api/lists/${listId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;
    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, name } : l))
    );
  }

  async function handleDeleteList(listId: string) {
    const res = await fetch(`/api/lists/${listId}`, { method: "DELETE" });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;
    setLists((prev) => prev.filter((l) => l.id !== listId));
    if (view === "list" && activeListId === listId) {
      setView("unread");
      setActiveListId(null);
    }
  }

  async function handleRestoreJunk(articleId: string) {
    const res = await fetch(`/api/junk/${articleId}/restore`, {
      method: "POST",
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error ?? "Obnovení článku se nezdařilo.");
    }
    setJunkItems((prev) => prev.filter((i) => i.id !== articleId));
    setCounts((prev) => ({
      ...prev,
      junk: Math.max(0, prev.junk - 1),
      unread: prev.unread + 1,
    }));
  }

  const activeList = useMemo(
    () => lists.find((l) => l.id === activeListId) ?? null,
    [lists, activeListId]
  );

  const viewTitle =
    view === "unread"
      ? "Nepřečtené zprávy"
      : view === "read"
        ? "Přečtené"
        : view === "junk"
          ? "Skrytá složka — Vyřazený balast"
          : activeList?.name ?? "Seznam";

  function selectNav(nextView: FeedViewMode, listId: string | null = null) {
    setView(nextView);
    setActiveListId(listId);
    setMobileNavOpen(false);
  }

  const desktopSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="feed"
      view={view}
      activeListId={activeListId}
      counts={counts}
      lists={lists}
      lastRun={lastRun}
      onSelectNav={selectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onOpenListsDialog={() => setListsDialogOpen(true)}
      onOpenShortcuts={() => setShortcutsOpen(true)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  const mobileSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="feed"
      view={view}
      activeListId={activeListId}
      counts={counts}
      lists={lists}
      lastRun={lastRun}
      onSelectNav={selectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onCloseDrawer={() => setMobileNavOpen(false)}
      onOpenListsDialog={() => setListsDialogOpen(true)}
      onOpenShortcuts={() => setShortcutsOpen(true)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-[var(--border-subtle)] lg:bg-[var(--bg-canvas)]">
        {desktopSidebar}
      </aside>

      {/* Main Editorial Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <FeedHeader
          view={view}
          seenCount={counts.seen}
          clearingSeen={clearingSeen}
          pipelineRunning={pipelineRunning}
          pipelineStage={pipelineStage}
          pipelineProgressText={pipelineProgressText}
          refreshQuota={refreshQuota}
          searchInput={searchInput}
          searchInputRef={searchInputRef}
          mobileNavOpen={mobileNavOpen}
          mobileSidebarContent={mobileSidebar}
          onMobileNavOpenChange={setMobileNavOpen}
          onSearchChange={setSearchInput}
          onClearSeen={handleClearSeen}
          onManualRefresh={triggerManualRefresh}
        />

        {/* Centered Editorial Column */}
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-6 sm:px-6">
          {/* Live Async Pipeline Progress Bar */}
          {pipelineRunning && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
                <span className="font-meta text-[var(--text-primary)]">
                  {pipelineStage ?? "Zpracovávám"}
                </span>
                {pipelineProgressText && (
                  <span className="text-[var(--text-secondary)]">
                    — {pipelineProgressText}
                  </span>
                )}
              </span>
              <span className="font-meta text-[10px] text-[var(--text-muted)]">
                Běží na pozadí
              </span>
            </div>
          )}

          {/* Pipeline Completion / Error / Cooldown Feedback Banner */}
          {!pipelineRunning && pipelineBanner && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <span>{pipelineBanner}</span>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Zavřít oznámení"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {/* Section Masthead */}
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="font-editorial text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-[28px]">
              {viewTitle}
            </h1>
            {view !== "junk" && !loading && (
              <span className="font-meta text-[var(--text-muted)]">
                {stories.length}
                {hasMore ? "+" : ""}{" "}
                {stories.length === 1
                  ? "událost"
                  : stories.length >= 2 && stories.length <= 4
                    ? "události"
                    : "událostí"}
              </span>
            )}
          </div>

          {/* Category Filters (hidden in Junk view) */}
          {view !== "junk" && (
            <CategoryFilterBar
              category={category}
              onSelectCategory={setCategory}
            />
          )}

          {/* View Body */}
          {view === "junk" ? (
            <JunkView
              items={junkItems}
              loading={loading}
              isAdmin={isAdmin}
              onRestore={handleRestoreJunk}
              onUsefulFeedback={handleUsefulFeedback}
            />
          ) : loading ? (
            <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="animate-pulse py-6">
                  <div className="h-3 w-48 rounded-sm bg-[var(--border-subtle)]" />
                  <div className="mt-3 h-6 w-5/6 rounded-sm bg-[var(--border-subtle)]" />
                  <div className="mt-3 h-4 w-full max-w-[60ch] rounded-sm bg-[var(--border-subtle)]" />
                  <div className="mt-1.5 h-4 w-4/5 max-w-[54ch] rounded-sm bg-[var(--border-subtle)]" />
                </div>
              ))}
            </div>
          ) : stories.length === 0 ? (
            <div className="border-t border-[var(--border-subtle)] py-16 text-center">
              <Archive
                className="mx-auto h-6 w-6 text-[var(--text-muted)]"
                strokeWidth={1.5}
              />
              <p className="font-editorial mt-3 text-lg text-[var(--text-primary)]">
                {debouncedQuery
                  ? "Žádná událost neodpovídá hledání"
                  : view === "unread"
                    ? "Vše přečteno"
                    : view === "read"
                      ? "Zatím nemáte žádné přečtené události"
                      : "Tento seznam je zatím prázdný"}
              </p>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {debouncedQuery
                  ? "Zkuste jiný výraz nebo přepněte rubriku na Vše."
                  : view === "unread"
                    ? "Nové zprávy se stahují 5× denně (6:45, 11:30, 15:30, 19:30, 22:30)."
                    : "Ukládejte události tlačítkem Uložit přímo ve feedu."}
              </p>
            </div>
          ) : (
            <>
              <div className="border-t border-[var(--border-subtle)]">
                {stories.map((story, idx) => (
                  <StoryItem
                    key={story.id}
                    ref={(el) => {
                      cardRefs.current[story.id] = el;
                    }}
                    story={story}
                    lists={lists}
                    isAdmin={isAdmin}
                    isActive={activeIndex === idx}
                    isDismissing={Boolean(dismissingIds[story.id])}
                    savePopoverOpen={openSaveClusterId === story.id}
                    onSavePopoverOpenChange={(open) =>
                      setOpenSaveClusterId(open ? story.id : null)
                    }
                    onSelectCard={() => setActiveIndex(idx)}
                    onChangeState={handleChangeState}
                    onToggleList={handleToggleList}
                    onCreateListAndAdd={handleCreateListAndAdd}
                    onSubmitFeedback={handleSubmitFeedback}
                  />
                ))}
              </div>

              {hasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex items-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-60"
                  >
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {loadingMore
                        ? "Načítám starší události…"
                        : "Načíst starší události"}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Undo Read Floating Bar */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--text-primary)] px-4 py-2.5 text-xs text-[var(--bg-canvas)]"
        >
          <span className="truncate">
            Označeno jako přečtené: {undoToast.headline}
          </span>
          <button
            type="button"
            onClick={handleUndoRead}
            className="font-meta shrink-0 underline underline-offset-4 hover:opacity-80"
          >
            Zpět
          </button>
        </div>
      )}

      {/* Lists Manager Dialog */}
      <ListsManagerDialog
        open={listsDialogOpen}
        onOpenChange={setListsDialogOpen}
        lists={lists}
        onCreateList={async (name) => {
          await handleCreateList(name);
        }}
        onRenameList={handleRenameList}
        onDeleteList={handleDeleteList}
      />

      {/* Keyboard Shortcuts Help Dialog */}
      <KeyboardShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />

      {/* Change Own Password Dialog */}
      <ChangePasswordDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
      />
    </div>
  );
}
