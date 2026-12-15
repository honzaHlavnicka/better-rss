"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useSidebarMeta } from "@/hooks/useSidebarMeta";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type {
  ArticleStateStatus,
  CurrentUserDTO,
  FeedViewMode,
  StoryClusterDTO,
  UserListDTO,
} from "@/types/news";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { FeedSidebar, type FeedCounts } from "./feed/FeedSidebar";
import { MobileNavDrawer } from "./feed/MobileNavDrawer";
import { ListsManagerDialog } from "./ListsManagerDialog";
import { StoryItem, type FeedCardFeedbackVerdict } from "./StoryItem";
import { ThemeToggle } from "./ThemeToggle";

interface StoryDetailViewProps {
  initialStory: StoryClusterDTO;
  currentUser: CurrentUserDTO | null;
}

export function StoryDetailView({
  initialStory,
  currentUser,
}: StoryDetailViewProps) {
  if (!currentUser) {
    return <PublicStoryView story={initialStory} />;
  }

  return (
    <AuthenticatedStoryView
      initialStory={initialStory}
      currentUser={currentUser}
    />
  );
}

function PublicStoryView({ story }: { story: StoryClusterDTO }) {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="font-editorial text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              PŘEHLED
            </span>
            <span className="inline-block h-1.5 w-4 bg-[var(--accent)]" />
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              Přihlásit se
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <StoryItem story={story} readOnly />
      </main>
    </div>
  );
}

function AuthenticatedStoryView({
  initialStory,
  currentUser,
}: {
  initialStory: StoryClusterDTO;
  currentUser: CurrentUserDTO;
}) {
  const router = useRouter();
  const sidebarMeta = useSidebarMeta();
  const [story, setStory] = useState<StoryClusterDTO>(initialStory);
  const [counts, setCounts] = useState<FeedCounts>(sidebarMeta.counts);
  const [lists, setLists] = useState<UserListDTO[]>(sidebarMeta.lists);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [listsDialogOpen, setListsDialogOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const isAdmin = currentUser.role === "ADMIN";

  useEffect(() => {
    setCounts(sidebarMeta.counts);
  }, [sidebarMeta.counts]);

  useEffect(() => {
    setLists(sidebarMeta.lists);
  }, [sidebarMeta.lists]);

  function handleSelectNav(
    nextView: FeedViewMode,
    listId: string | null = null
  ) {
    setMobileNavOpen(false);
    if (nextView === "unread") {
      router.push("/");
    } else if (nextView === "list" && listId) {
      router.push(`/?view=list&listId=${encodeURIComponent(listId)}`);
    } else {
      router.push(`/?view=${nextView}`);
    }
  }

  async function handleChangeState(
    clusterId: string,
    nextStatus: ArticleStateStatus
  ) {
    const prevStatus = story.stateStatus;
    if (prevStatus === nextStatus) return;

    const res = await fetch(`/api/stories/${clusterId}/read`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;

    setStory((prev) => ({
      ...prev,
      stateStatus: nextStatus,
      isRead: nextStatus === "READ",
    }));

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

    setStory((prev) => {
      const nextListIds = currentlySaved
        ? prev.listIds.filter((id) => id !== listId)
        : Array.from(new Set([...prev.listIds, listId]));
      return { ...prev, listIds: nextListIds };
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
    setStory((prev) => ({
      ...prev,
      listIds: prev.listIds.filter((id) => id !== listId),
    }));
  }

  async function handleSubmitFeedback(
    clusterId: string,
    verdict: FeedCardFeedbackVerdict,
    userNote: string
  ) {
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verdict, clusterId, userNote }),
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;
    setStory((prev) => ({ ...prev, hasFeedback: true }));
  }

  const desktopSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="story"
      counts={counts}
      lists={lists}
      lastRun={sidebarMeta.lastRun}
      onSelectNav={handleSelectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onOpenListsDialog={() => setListsDialogOpen(true)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  const mobileSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="story"
      counts={counts}
      lists={lists}
      lastRun={sidebarMeta.lastRun}
      onSelectNav={handleSelectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onCloseDrawer={() => setMobileNavOpen(false)}
      onOpenListsDialog={() => setListsDialogOpen(true)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-[var(--border-subtle)] lg:bg-[var(--bg-canvas)]">
        {desktopSidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <MobileNavDrawer
                open={mobileNavOpen}
                onOpenChange={setMobileNavOpen}
              >
                {mobileSidebar}
              </MobileNavDrawer>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Zpět na přehled</span>
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <StoryItem
            story={story}
            lists={lists}
            isAdmin={isAdmin}
            onChangeState={handleChangeState}
            onToggleList={handleToggleList}
            onCreateListAndAdd={handleCreateListAndAdd}
            onSubmitFeedback={handleSubmitFeedback}
          />
        </main>
      </div>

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

      <ChangePasswordDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
      />
    </div>
  );
}
