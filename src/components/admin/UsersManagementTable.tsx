"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Copy,
  KeyRound,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { formatExactTimeCs } from "@/lib/format";
import type { AdminUserDTO } from "@/types/news";

interface UsersManagementTableProps {
  users: AdminUserDTO[];
  currentAdminId: string;
  onPatchUser: (
    userId: string,
    patch: {
      isSuspended?: boolean;
      canManualRefresh?: boolean;
      canViewSystem?: boolean;
    }
  ) => Promise<void>;
  onResetPassword: (
    userId: string
  ) => Promise<{ email: string; generatedPassword: string }>;
  onDeleteUser: (userId: string) => Promise<void>;
  onFilterUserActivity?: (userId: string) => void;
}

export function UsersManagementTable({
  users,
  currentAdminId,
  onPatchUser,
  onResetPassword,
  onDeleteUser,
  onFilterUserActivity,
}: UsersManagementTableProps) {
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  async function runPatch(
    userId: string,
    patch: {
      isSuspended?: boolean;
      canManualRefresh?: boolean;
      canViewSystem?: boolean;
    }
  ) {
    setRowError(null);
    setBusyUserId(userId);
    try {
      await onPatchUser(userId, patch);
    } catch (err) {
      setRowError(
        err instanceof Error ? err.message : "Úprava uživatele se nezdařila."
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleReset(userId: string) {
    setRowError(null);
    setBusyUserId(userId);
    try {
      const result = await onResetPassword(userId);
      setCopied(false);
      setResetResult({
        email: result.email,
        password: result.generatedPassword,
      });
    } catch (err) {
      setRowError(
        err instanceof Error ? err.message : "Reset hesla se nezdařil."
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setRowError(null);
    setDeleting(true);
    try {
      await onDeleteUser(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setRowError(
        err instanceof Error ? err.message : "Smazání účtu se nezdařilo."
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleCopyReset() {
    if (!resetResult) return;
    try {
      await navigator.clipboard.writeText(
        `E-mail: ${resetResult.email}\nNové heslo: ${resetResult.password}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
        <h2 className="font-editorial text-xl font-medium">Správa uživatelů</h2>
        <span className="font-meta text-[var(--text-muted)]">
          Celkem {users.length}
        </span>
      </div>

      {rowError && (
        <div
          role="alert"
          className="mb-3 rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs text-[var(--accent)]"
        >
          {rowError}
        </div>
      )}

      <div className="overflow-x-auto border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="font-meta border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
              <th className="px-3 py-2.5 font-normal">E-mail / jméno</th>
              <th className="px-3 py-2.5 font-normal">Role</th>
              <th className="px-3 py-2.5 font-normal">Stav</th>
              <th className="px-3 py-2.5 text-center font-normal">
                Ruční aktualizace
              </th>
              <th className="px-3 py-2.5 text-center font-normal">
                Systém &amp; Zdroje
              </th>
              <th className="px-3 py-2.5 font-normal">Poslední aktivita</th>
              <th className="px-3 py-2.5 font-normal">Vytvořeno</th>
              <th className="px-3 py-2.5 text-right font-normal">Akce</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {users.map((u) => {
              const isSelf = u.id === currentAdminId;
              const isAdmin = u.role === "ADMIN";
              const isBusy = busyUserId === u.id;
              const activityCount = u.activityCount ?? 0;

              return (
                <tr key={u.id} className="hover:bg-[var(--bg-hover)]/45">
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      <span>{u.email}</span>
                      {isSelf && (
                        <span className="font-meta rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1 py-0.5 text-[9px] text-[var(--text-muted)]">
                          vy
                        </span>
                      )}
                    </div>
                    {u.name && (
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {u.name}
                      </div>
                    )}
                  </td>

                  <td className="font-meta px-3 py-2.5">
                    <span
                      className={
                        isAdmin
                          ? "text-[var(--accent)]"
                          : "text-[var(--text-secondary)]"
                      }
                    >
                      {u.role}
                    </span>
                  </td>

                  <td className="font-meta px-3 py-2.5">
                    {u.isSuspended ? (
                      <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                        <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                        Pozastaven
                      </span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Aktivní
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAdmin || u.canManualRefresh}
                      aria-label={`Ruční aktualizace pro ${u.email}`}
                      disabled={isBusy || isAdmin}
                      title={
                        isAdmin
                          ? "Administrátor má ruční aktualizaci vždy povolenou"
                          : "Přepnout právo ruční aktualizace"
                      }
                      onClick={() =>
                        runPatch(u.id, {
                          canManualRefresh: !u.canManualRefresh,
                        })
                      }
                      className={`relative inline-flex h-4.5 w-8 items-center rounded-full border transition-colors disabled:opacity-50 ${
                        isAdmin || u.canManualRefresh
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 rounded-full transition-transform ${
                          isAdmin || u.canManualRefresh
                            ? "translate-x-3.5 bg-white"
                            : "translate-x-0.5 bg-[var(--text-muted)]"
                        }`}
                      />
                    </button>
                  </td>

                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAdmin || u.canViewSystem}
                      aria-label={`Systém a zdroje pro ${u.email}`}
                      disabled={isBusy || isAdmin}
                      title={
                        isAdmin
                          ? "Administrátor má přístup do Systém & Zdroje vždy povolen"
                          : "Přepnout přístup do Systém & Zdroje (bez feedbacku)"
                      }
                      onClick={() =>
                        runPatch(u.id, { canViewSystem: !u.canViewSystem })
                      }
                      className={`relative inline-flex h-4.5 w-8 items-center rounded-full border transition-colors disabled:opacity-50 ${
                        isAdmin || u.canViewSystem
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 rounded-full transition-transform ${
                          isAdmin || u.canViewSystem
                            ? "translate-x-3.5 bg-white"
                            : "translate-x-0.5 bg-[var(--text-muted)]"
                        }`}
                      />
                    </button>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5">
                    {u.lastActivityAt ? (
                      <button
                        type="button"
                        onClick={() => onFilterUserActivity?.(u.id)}
                        title="Zobrazit historii aktivity tohoto uživatele"
                        className="text-left hover:underline"
                      >
                        <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {formatExactTimeCs(u.lastActivityAt)}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">
                          {activityCount}× událostí
                        </div>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Žádná
                      </span>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {formatExactTimeCs(u.createdAt)}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || isSelf}
                        title={
                          isSelf
                            ? "Vlastní účet administrátora nelze pozastavit"
                            : u.isSuspended
                              ? "Znovu aktivovat účet"
                              : "Okamžitě pozastavit účet"
                        }
                        onClick={() =>
                          runPatch(u.id, { isSuspended: !u.isSuspended })
                        }
                        className={`rounded-sm border px-2 py-1 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          u.isSuspended
                            ? "border-emerald-700/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        }`}
                      >
                        {u.isSuspended ? "Aktivovat" : "Pozastavit"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReset(u.id)}
                        title="Vygenerovat nové jednorázové heslo"
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
                      >
                        <KeyRound className="h-3 w-3" strokeWidth={1.75} />
                        <span>Resetovat heslo</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || isSelf}
                        onClick={() => setDeleteTarget(u)}
                        title={
                          isSelf
                            ? "Vlastní účet administrátora nelze smazat"
                            : `Trvale smazat účet ${u.email}`
                        }
                        aria-label={`Smazat účet ${u.email}`}
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                        <span className="hidden sm:inline">Smazat</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* One-time Reset Password Dialog */}
      <Dialog.Root
        open={Boolean(resetResult)}
        onOpenChange={(open) => {
          if (!open) setResetResult(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <Dialog.Title className="font-editorial text-lg font-medium">
                Nové heslo vygenerováno
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Zavřít"
                  className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Heslo se zobrazuje pouze jednou. Zkopírujte ho a předejte
              uživateli <strong className="text-[var(--text-primary)]">{resetResult?.email}</strong>.
            </Dialog.Description>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5">
              <code className="select-all font-mono text-sm font-semibold text-[var(--text-primary)]">
                {resetResult?.password}
              </code>
              <button
                type="button"
                onClick={handleCopyReset}
                className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2} />
                    <span>Hotovo</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Kopírovat</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-canvas)] hover:opacity-90"
              >
                Zavřít
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Account Confirmation Dialog */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <Dialog.Title className="font-editorial text-lg font-medium text-[var(--accent)]">
                Smazat uživatelský účet
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={deleting}
                  aria-label="Zavřít"
                  className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Opravdu chcete trvale smazat účet{" "}
              <strong className="text-[var(--text-primary)]">
                {deleteTarget?.email}
              </strong>
              {deleteTarget?.name ? ` (${deleteTarget.name})` : ""}? Tato akce
              je nevratná a odstraní také všechny uložené seznamy, historii
              čtení i záznamy aktivity tohoto uživatele.
            </Dialog.Description>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                Zrušit
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--accent)] bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{deleting ? "Mažu…" : "Trvale smazat"}</span>
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
