"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useSidebarMeta } from "@/hooks/useSidebarMeta";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type {
  AdminUserDTO,
  AppSettingsDTO,
  CurrentUserDTO,
  FeedViewMode,
} from "@/types/news";
import { ChangePasswordDialog } from "../ChangePasswordDialog";
import { FeedSidebar } from "../feed/FeedSidebar";
import { MobileNavDrawer } from "../feed/MobileNavDrawer";
import { ThemeToggle } from "../ThemeToggle";
import { CreateUserSection } from "./CreateUserSection";
import { GlobalSettingsSection } from "./GlobalSettingsSection";
import { UserActivitySection } from "./UserActivitySection";
import { UsersManagementTable } from "./UsersManagementTable";

interface AdminDashboardProps {
  currentUser: CurrentUserDTO;
}

export function AdminDashboard({ currentUser }: AdminDashboardProps) {
  const router = useRouter();
  const { counts, lists, lastRun } = useSidebarMeta();
  const [settings, setSettings] = useState<AppSettingsDTO | null>(null);
  const [users, setUsers] = useState<AdminUserDTO[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [activityUserFilter, setActivityUserFilter] = useState("");
  const [activityRefreshKey, setActivityRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsRes, usersRes] = await Promise.all([
        fetch("/api/admin/settings", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
      ]);
      if (
        (await handleSuspendedResponse(settingsRes)) ||
        (await handleSuspendedResponse(usersRes))
      ) {
        return;
      }
      if (!settingsRes.ok || !usersRes.ok) {
        throw new Error("Nepodařilo se načíst administraci.");
      }
      const settingsJson = await settingsRes.json();
      const usersJson = await usersRes.json();
      setSettings(settingsJson.settings);
      setUsers(usersJson.users ?? []);
      setEmailConfigured(Boolean(usersJson.emailConfigured));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Chyba při načítání administrace."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSaveSettings(patch: {
    registrationEnabled: boolean;
    userRefreshCooldownMinutes: number;
  }) {
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (await handleSuspendedResponse(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? "Uložení nastavení se nezdařilo.");
    }
    setSettings(data.settings);
  }

  async function handleCreateUser(payload: {
    email: string;
    name?: string;
    password: string;
    canManualRefresh: boolean;
    canViewSystem: boolean;
    sendInviteEmail: boolean;
  }): Promise<{
    user: AdminUserDTO;
    inviteEmail?: { attempted: boolean; sent: boolean; error?: string };
  }> {
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (await handleSuspendedResponse(res)) {
      throw new Error("Účet byl pozastaven.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? "Založení uživatele se nezdařilo.");
    }
    setUsers((prev) => [...prev, data.user]);
    return {
      user: data.user as AdminUserDTO,
      inviteEmail: data.inviteEmail as
        | { attempted: boolean; sent: boolean; error?: string }
        | undefined,
    };
  }

  async function handlePatchUser(
    userId: string,
    patch: {
      isSuspended?: boolean;
      canManualRefresh?: boolean;
      canViewSystem?: boolean;
    }
  ) {
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (await handleSuspendedResponse(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? "Úprava uživatele se nezdařila.");
    }
    setUsers((prev) => prev.map((u) => (u.id === userId ? data.user : u)));
  }

  async function handleResetPassword(userId: string) {
    const res = await fetch(`/api/admin/users/${userId}/reset-password`, {
      method: "POST",
    });
    if (await handleSuspendedResponse(res)) {
      throw new Error("Účet byl pozastaven.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? "Reset hesla se nezdařil.");
    }
    return {
      email: data.email as string,
      generatedPassword: data.generatedPassword as string,
    };
  }

  async function handleDeleteUser(userId: string) {
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: "DELETE",
    });
    if (await handleSuspendedResponse(res)) {
      throw new Error("Účet byl pozastaven.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? "Smazání účtu se nezdařilo.");
    }
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    setActivityUserFilter((prev) => (prev === userId ? "" : prev));
    setActivityRefreshKey((k) => k + 1);
  }

  function handleFilterUserActivity(userId: string) {
    setActivityUserFilter(userId);
    const el = document.getElementById("admin-activity-log");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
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

  const desktopSidebar = (
    <FeedSidebar
      currentUser={currentUser}
      activePage="admin"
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
      activePage="admin"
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
                Administrace
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void loadAll();
                  setActivityRefreshKey((k) => k + 1);
                }}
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
              Administrace
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Správa uživatelských účtů, oprávnění k aktualizaci a diagnostice,
              globální nastavení registrace a historie aktivity.
            </p>
          </div>

          {error && (
            <div className="rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--accent)]">
              {error}
            </div>
          )}

          {loading && !settings ? (
            <div className="space-y-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                />
              ))}
            </div>
          ) : (
            settings && (
              <>
                <GlobalSettingsSection
                  settings={settings}
                  onSave={handleSaveSettings}
                />
                <CreateUserSection
                  emailConfigured={emailConfigured}
                  inviterName={currentUser.name}
                  onCreateUser={handleCreateUser}
                />
                <UsersManagementTable
                  users={users}
                  currentAdminId={currentUser.id}
                  onPatchUser={handlePatchUser}
                  onResetPassword={handleResetPassword}
                  onDeleteUser={handleDeleteUser}
                  onFilterUserActivity={handleFilterUserActivity}
                />
                <UserActivitySection
                  users={users}
                  selectedUserId={activityUserFilter}
                  onSelectUserId={setActivityUserFilter}
                  refreshKey={activityRefreshKey}
                />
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
