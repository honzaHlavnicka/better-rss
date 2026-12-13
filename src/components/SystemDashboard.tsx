"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useSidebarMeta } from "@/hooks/useSidebarMeta";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type {
  CurrentUserDTO,
  FeedViewMode,
  SystemDashboardDTO,
} from "@/types/news";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { FeedSidebar } from "./feed/FeedSidebar";
import { MobileNavDrawer } from "./feed/MobileNavDrawer";
import { FeedbackLogPanel } from "./system/FeedbackLogPanel";
import { PipelineConfigCard } from "./system/PipelineConfigCard";
import { PipelineRunsTable } from "./system/PipelineRunsTable";
import { SourcesHealthTable } from "./system/SourcesHealthTable";
import { SystemSummaryStrip } from "./system/SystemSummaryStrip";
import { ThemeToggle } from "./ThemeToggle";

interface SystemDashboardProps {
  currentUser: CurrentUserDTO;
}

export function SystemDashboard({ currentUser }: SystemDashboardProps) {
  const router = useRouter();
  const { counts, lists, lastRun } = useSidebarMeta();
  const [data, setData] = useState<SystemDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/system", { cache: "no-store" });
      if (await handleSuspendedResponse(res)) return;
      if (!res.ok) {
        throw new Error("Nepodařilo se načíst diagnostiku systému.");
      }
      const json: SystemDashboardDTO = await res.json();
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Chyba při načítání dat."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDeleteFeedback(feedbackId: string) {
    const res = await fetch(`/api/feedback/${feedbackId}`, {
      method: "DELETE",
    });
    if (await handleSuspendedResponse(res)) return;
    if (!res.ok) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            feedback: prev.feedback.filter((f) => f.id !== feedbackId),
          }
        : prev
    );
  }

  function handleSelectNav(nextView: FeedViewMode, listId: string | null = null) {
    setMobileNavOpen(false);
    if (nextView === "unread") {
      router.push("/");
    } else if (nextView === "list" && listId) {
      router.push(`/?view=list&listId=${encodeURIComponent(listId)}`);
    } else {
      router.push(`/?view=${nextView}`);
    }
  }

  const showAdminFeedback = Boolean(
    currentUser.role === "ADMIN" && data?.isAdmin
  );

  const desktopSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="system"
      counts={counts}
      lists={lists}
      lastRun={lastRun}
      onSelectNav={handleSelectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  const mobileSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="system"
      counts={counts}
      lists={lists}
      lastRun={lastRun}
      onSelectNav={handleSelectNav}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onCloseDrawer={() => setMobileNavOpen(false)}
      onOpenChangePassword={() => setPasswordDialogOpen(true)}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-[var(--border-subtle)] lg:bg-[var(--bg-canvas)]">
        {desktopSidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <MobileNavDrawer
                open={mobileNavOpen}
                onOpenChange={setMobileNavOpen}
              >
                {mobileSidebar}
              </MobileNavDrawer>
              <span className="font-meta text-[var(--text-muted)]">
                Systém &amp; Zdroje
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                <span>Obnovit</span>
              </button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-12 px-4 py-8 sm:px-6">
          <div>
            <h1 className="font-editorial text-3xl font-medium tracking-tight text-[var(--text-primary)]">
              Systém &amp; Zdroje
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {currentUser.role === "ADMIN"
                ? "Přehled zdraví zdrojů, historie běhů AI pipeline, konfigurace a zpětné vazby pro ladění promptu."
                : "Přehled zdraví zdrojů, historie běhů a aktuální konfigurace AI pipeline."}
            </p>
          </div>

          {error && (
            <div className="rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--accent)]">
              {error}
            </div>
          )}

          {loading && !data ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                />
              ))}
            </div>
          ) : (
            data && (
              <>
                <SystemSummaryStrip summary={data.summary} />
                <SourcesHealthTable sources={data.sources} />
                <PipelineRunsTable runs={data.runs} />
                {showAdminFeedback ? (
                  <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                    <PipelineConfigCard config={data.config} />
                    <FeedbackLogPanel
                      feedback={data.feedback}
                      onDeleteFeedback={handleDeleteFeedback}
                    />
                  </section>
                ) : (
                  <section className="max-w-2xl">
                    <PipelineConfigCard config={data.config} />
                  </section>
                )}
              </>
            )
          )}
        </main>
      </div>

      <ChangePasswordDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
      />
    </div>
  );
}
