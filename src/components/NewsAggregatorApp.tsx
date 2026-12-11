"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { signOut } from "next-auth/react";
import {
  Archive,
  Bookmark,
  CheckCircle2,
  Inbox,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  User,
  X,
} from "lucide-react";
import { STORY_CATEGORIES } from "@/lib/constants";
import { formatRelativeTimeCs } from "@/lib/format";
import type {
  FeedViewMode,
  JunkArticleDTO,
  PipelineRunDTO,
  StoryClusterDTO,
  UserListDTO,
} from "@/types/news";
import { JunkView } from "./JunkView";
import { ListsManagerDialog } from "./ListsManagerDialog";
import { StoryItem } from "./StoryItem";
import { ThemeToggle } from "./ThemeToggle";

interface NewsAggregatorAppProps {
  userEmail: string;
}

const ORDERED_CATEGORIES = [
  "Vše",
  "Praha 6 & Praha",
  ...STORY_CATEGORIES.filter((c) => c !== "Praha 6 & Praha"),
] as const;

export function NewsAggregatorApp({ userEmail }: NewsAggregatorAppProps) {
  const [view, setView] = useState<FeedViewMode>("unread");
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("Vše");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [stories, setStories] = useState<StoryClusterDTO[]>([]);
  const [junkItems, setJunkItems] = useState<JunkArticleDTO[]>([]);
  const [lists, setLists] = useState<UserListDTO[]>([]);
  const [counts, setCounts] = useState({ unread: 0, read: 0, junk: 0 });
  const [lastRun, setLastRun] = useState<PipelineRunDTO | null>(null);

  const [loading, setLoading] = useState(true);
  const [dismissingIds, setDismissingIds] = useState<Record<string, boolean>>({});
  const [undoToast, setUndoToast] = useState<{
    clusterId: string;
    headline: string;
    previousIsRead: boolean;
  } | null>(null);

  const [pipelineRunning, setPipelineRunning] = useState(false);
  const [pipelineBanner, setPipelineBanner] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [listsDialogOpen, setListsDialogOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Global keyboard shortcuts: "/" or "Ctrl+K" / "Cmd+K" focuses search, "Escape" clears/blurs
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
      } else if (
        e.key === "Escape" &&
        document.activeElement === searchInputRef.current
      ) {
        if (searchInput) {
          setSearchInput("");
        } else {
          searchInputRef.current?.blur();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchInput]);

  const fetchLists = useCallback(async () => {
    const res = await fetch("/api/lists", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setLists(data.lists ?? []);
    }
  }, []);

  const fetchContent = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "junk") {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set("q", debouncedQuery);
        const [junkRes, metaRes] = await Promise.all([
          fetch(`/api/junk?${params.toString()}`, { cache: "no-store" }),
          fetch(`/api/stories?view=unread&limit=1`, { cache: "no-store" }),
        ]);
        if (junkRes.ok) {
          const data = await junkRes.json();
          setJunkItems(data.items ?? []);
        }
        if (metaRes.ok) {
          const meta = await metaRes.json();
          if (meta.counts) setCounts(meta.counts);
          if (meta.lastRun) setLastRun(meta.lastRun);
        }
      } else {
        const params = new URLSearchParams();
        params.set("view", view);
        if (view === "list" && activeListId) params.set("listId", activeListId);
        if (category !== "Vše") params.set("category", category);
        if (debouncedQuery) params.set("q", debouncedQuery);
        params.set("limit", "60");

        const res = await fetch(`/api/stories?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setStories(data.stories ?? []);
          if (data.counts) setCounts(data.counts);
          if (data.lastRun) setLastRun(data.lastRun);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [view, activeListId, category, debouncedQuery]);

  useEffect(() => {
    fetchLists();
  }, [fetchLists]);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  async function handleToggleRead(clusterId: string, nextIsRead: boolean) {
    const targetStory = stories.find((s) => s.id === clusterId);
    const shouldAnimateOut =
      (view === "unread" && nextIsRead) || (view === "read" && !nextIsRead);

    if (shouldAnimateOut) {
      setDismissingIds((prev) => ({ ...prev, [clusterId]: true }));
    }

    const res = await fetch(`/api/stories/${clusterId}/read`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead: nextIsRead }),
    });

    if (!res.ok) {
      setDismissingIds((prev) => {
        const copy = { ...prev };
        delete copy[clusterId];
        return copy;
      });
      return;
    }

    // Update counts immediately
    setCounts((prev) => ({
      ...prev,
      unread: Math.max(0, prev.unread + (nextIsRead ? -1 : 1)),
      read: Math.max(0, prev.read + (nextIsRead ? 1 : -1)),
    }));

    if (shouldAnimateOut) {
      setTimeout(() => {
        setStories((prev) => prev.filter((s) => s.id !== clusterId));
        setDismissingIds((prev) => {
          const copy = { ...prev };
          delete copy[clusterId];
          return copy;
        });
      }, 250);

      if (targetStory && nextIsRead) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        setUndoToast({
          clusterId,
          headline: targetStory.headlineCs,
          previousIsRead: false,
        });
        undoTimerRef.current = setTimeout(() => setUndoToast(null), 5000);
      }
    } else {
      setStories((prev) =>
        prev.map((s) =>
          s.id === clusterId ? { ...s, isRead: nextIsRead } : s
        )
      );
    }
  }

  async function handleUndoRead() {
    if (!undoToast) return;
    const { clusterId } = undoToast;
    setUndoToast(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);

    await fetch(`/api/stories/${clusterId}/read`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead: false }),
    });
    await fetchContent();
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
          ? { ...l, itemCount: Math.max(0, l.itemCount + (currentlySaved ? -1 : 1)) }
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
    if (!res.ok) return;
    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, name } : l))
    );
  }

  async function handleDeleteList(listId: string) {
    const res = await fetch(`/api/lists/${listId}`, { method: "DELETE" });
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

  async function handleManualRefresh() {
    if (pipelineRunning) return;
    setPipelineRunning(true);
    setPipelineBanner(null);
    try {
      const res = await fetch("/api/pipeline/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setPipelineBanner(data.error ?? "Aktualizace se nezdařila.");
      } else if (data.status === "SKIPPED_LOCKED") {
        setPipelineBanner("Pipeline právě běží na pozadí.");
      } else {
        const totalTokens = data.tokenUsage?.grandTotalTokens ?? 0;
        setPipelineBanner(
          `Aktualizováno: +${data.publishedCount} článků (${data.clustersCreated} nových událostí, ${data.junkCount} vyřazeno, ${totalTokens.toLocaleString("cs-CZ")} tokenů).`
        );
        await fetchContent();
      }
    } catch {
      setPipelineBanner("Chyba spojení při spouštění aktualizace.");
    } finally {
      setPipelineRunning(false);
    }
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

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Editorial Masthead */}
        <div className="border-b border-[var(--border-subtle)] px-5 py-5">
          <div className="flex items-center justify-between">
            <span className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              PŘEHLED
            </span>
            <span className="inline-block h-1.5 w-5 bg-[var(--accent)]" />
          </div>
        </div>

        {/* Primary navigation */}
        <nav aria-label="Hlavní navigace" className="px-3 py-4">
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => selectNav("unread")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  view === "unread"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Inbox
                    className={`h-4 w-4 ${view === "unread" ? "text-[var(--accent)]" : ""}`}
                    strokeWidth={1.75}
                  />
                  <span>Nepřečtené</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.unread}
                </span>
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => selectNav("read")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  view === "read"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>Přečtené</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.read}
                </span>
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => selectNav("junk")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  view === "junk"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>Skrytá složka</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.junk}
                </span>
              </button>
            </li>
          </ul>

          {/* Custom Lists Section */}
          <div className="mt-7">
            <div className="mb-2 flex items-center justify-between px-2.5">
              <span className="font-meta text-[var(--text-muted)]">
                Moje seznamy
              </span>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setListsDialogOpen(true);
                }}
                title="Spravovat seznamy"
                aria-label="Spravovat seznamy"
                className="rounded-sm p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {lists.length === 0 ? (
              <button
                type="button"
                onClick={() => setListsDialogOpen(true)}
                className="w-full rounded-sm px-2.5 py-2 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                + Vytvořit první seznam
              </button>
            ) : (
              <ul className="space-y-0.5">
                {lists.map((list) => {
                  const active = view === "list" && activeListId === list.id;
                  return (
                    <li key={list.id}>
                      <button
                        type="button"
                        onClick={() => selectNav("list", list.id)}
                        className={`flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-sm transition-colors ${
                          active
                            ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Bookmark
                            className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[var(--accent)]" : ""}`}
                            strokeWidth={1.75}
                          />
                          <span className="truncate">{list.name}</span>
                        </span>
                        <span className="font-meta ml-2 text-[var(--text-muted)]">
                          {list.itemCount}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </nav>
      </div>

      {/* Bottom account & status footer */}
      <div className="border-t border-[var(--border-subtle)] px-4 py-3.5">
        {lastRun && (
          <p className="font-meta mb-2.5 text-[10px] text-[var(--text-muted)]">
            Aktualizace: {formatRelativeTimeCs(lastRun.finishedAt ?? lastRun.startedAt)}
          </p>
        )}

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <User className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{userEmail}</span>
              </span>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              className="z-50 w-52 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 text-xs text-[var(--text-primary)]"
            >
              <div className="border-b border-[var(--border-subtle)] px-2.5 py-2 text-[var(--text-muted)]">
                Přihlášen jako
                <div className="truncate font-medium text-[var(--text-primary)]">
                  {userEmail}
                </div>
              </div>
              <DropdownMenu.Item
                onSelect={() => signOut({ callbackUrl: "/login" })}
                className="mt-1 flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-[var(--accent)] outline-none hover:bg-[var(--accent-soft)]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Odhlásit se</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-[var(--border-subtle)] lg:bg-[var(--bg-canvas)]">
        {sidebarContent}
      </aside>

      {/* Main Editorial Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Mobile Nav Drawer Trigger */}
              <Dialog.Root open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
                <Dialog.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Otevřít navigaci"
                    className="rounded-sm border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
                  >
                    <Menu className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 lg:hidden" />
                  <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 border-r border-[var(--border-strong)] bg-[var(--bg-canvas)] lg:hidden">
                    <Dialog.Title className="sr-only">Navigace</Dialog.Title>
                    <div className="absolute right-3 top-4">
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          aria-label="Zavřít navigaci"
                          className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                        >
                          <X className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </Dialog.Close>
                    </div>
                    {sidebarContent}
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>

              {/* Search Input */}
              <div className="relative flex-1 sm:w-72">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Hledat v nadpisech a perexech…"
                  title="Hledat (/ nebo Ctrl+K)"
                  aria-label="Vyhledávat zprávy"
                  className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput("")}
                    aria-label="Vymazat hledání"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                ) : (
                  <kbd className="font-meta pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-[2px] border border-[var(--border-subtle)] px-1 py-0.5 text-[10px] text-[var(--text-muted)] sm:inline-block">
                    /
                  </kbd>
                )}
              </div>
            </div>

            {/* Right Controls: Manual Refresh + Theme Toggle */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={pipelineRunning}
                title="Okamžitě spustit stažení a AI zpracování zpráv"
                className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${pipelineRunning ? "animate-spin text-[var(--accent)]" : ""}`}
                  strokeWidth={1.75}
                />
                <span className="hidden sm:inline">
                  {pipelineRunning ? "Aktualizuji…" : "Aktualizovat"}
                </span>
              </button>

              <ThemeToggle />
            </div>
          </div>
        </header>

        {/* Centered Editorial Column */}
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-6 sm:px-6">
          {/* Pipeline Status Feedback Banner */}
          {pipelineBanner && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <span>{pipelineBanner}</span>
              <button
                type="button"
                onClick={() => setPipelineBanner(null)}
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
                {stories.length}{" "}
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
            <div
              role="tablist"
              aria-label="Filtry rubrik"
              className="mb-4 flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-[var(--border-subtle)] pb-3"
            >
              {ORDERED_CATEGORIES.map((cat) => {
                const active = category === cat;
                const isPraha = cat === "Praha 6 & Praha";
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(cat)}
                    className={`font-meta inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 transition-colors ${
                      active
                        ? isPraha
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                        : isPraha
                          ? "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {isPraha && (
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-[1px] bg-[var(--accent)]"
                        aria-hidden="true"
                      />
                    )}
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          {/* View Body */}
          {view === "junk" ? (
            <JunkView
              items={junkItems}
              loading={loading}
              onRestore={handleRestoreJunk}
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
                    ? "Nové zprávy se stahují každou hodinu (6:00–23:00), nebo klikněte na Aktualizovat."
                    : "Ukládejte události tlačítkem Uložit přímo ve feedu."}
              </p>
            </div>
          ) : (
            <div className="border-t border-[var(--border-subtle)]">
              {stories.map((story) => (
                <StoryItem
                  key={story.id}
                  story={story}
                  lists={lists}
                  isDismissing={Boolean(dismissingIds[story.id])}
                  onToggleRead={handleToggleRead}
                  onToggleList={handleToggleList}
                  onCreateListAndAdd={handleCreateListAndAdd}
                />
              ))}
            </div>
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
    </div>
  );
}
