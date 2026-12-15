"use client";

import { useMemo, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Mail,
  RefreshCw,
  UserPlus,
  X,
} from "lucide-react";
import { renderInvitationEmail } from "@/lib/email/invitation-template";
import type { AdminUserDTO } from "@/types/news";

interface InviteEmailStatus {
  attempted: boolean;
  sent: boolean;
  error?: string;
}

interface CreateUserSectionProps {
  emailConfigured: boolean;
  inviterName?: string | null;
  onCreateUser: (payload: {
    email: string;
    name?: string;
    password: string;
    canManualRefresh: boolean;
    canViewSystem: boolean;
    sendInviteEmail: boolean;
  }) => Promise<{
    user: AdminUserDTO;
    inviteEmail?: InviteEmailStatus;
  }>;
}

const LOWER = "abcdefghjkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const ALL = LOWER + UPPER + DIGITS;

function randomIntBrowser(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

function generateClientPassword(): string {
  const chars: string[] = [
    UPPER[randomIntBrowser(UPPER.length)],
    LOWER[randomIntBrowser(LOWER.length)],
    DIGITS[randomIntBrowser(DIGITS.length)],
  ];
  while (chars.length < 12) {
    chars.push(ALL[randomIntBrowser(ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIntBrowser(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

export function CreateUserSection({
  emailConfigured,
  inviterName,
  onCreateUser,
}: CreateUserSectionProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [canManualRefresh, setCanManualRefresh] = useState(false);
  const [canViewSystem, setCanViewSystem] = useState(false);
  const [sendInviteEmail, setSendInviteEmail] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
    inviteEmail?: InviteEmailStatus;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const previewEmail = useMemo(() => {
    if (!previewOpen) return null;
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://news.honzaa.cz";
    return renderInvitationEmail({
      recipientEmail: email.trim() || "uzivatel@domena.cz",
      recipientName: name.trim() || "Jan Novák",
      password: password || "Ab3d-Ef7g-Hj9k",
      inviterName,
      canManualRefresh,
      appUrl: origin,
    });
  }, [previewOpen, email, name, password, inviterName, canManualRefresh]);

  function handleGenerate() {
    setPassword(generateClientPassword());
    setError(null);
  }

  async function handleCopy() {
    if (!createdCredentials) return;
    try {
      await navigator.clipboard.writeText(
        `E-mail: ${createdCredentials.email}\nHeslo: ${createdCredentials.password}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreatedCredentials(null);

    if (password.length < 8) {
      setError("Heslo musí mít alespoň 8 znaků.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreateUser({
        email: email.trim(),
        name: name.trim() || undefined,
        password,
        canManualRefresh,
        canViewSystem,
        sendInviteEmail: emailConfigured && sendInviteEmail,
      });
      setCreatedCredentials({
        email: result.user.email,
        password,
        inviteEmail: result.inviteEmail,
      });
      setEmail("");
      setName("");
      setPassword("");
      setCanManualRefresh(false);
      setCanViewSystem(false);
      setSendInviteEmail(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Založení uživatele se nezdařilo."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
        <h2 className="font-editorial text-xl font-medium">Přidat uživatele</h2>
        <span className="font-meta text-[var(--text-muted)]">
          Výchozí role: USER
        </span>
      </div>

      {createdCredentials && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-emerald-700/40 bg-emerald-500/10 px-4 py-3 text-xs">
          <div className="space-y-1">
            <p className="font-medium text-emerald-800 dark:text-emerald-300">
              {createdCredentials.inviteEmail?.attempted &&
              createdCredentials.inviteEmail.sent
                ? "Účet vytvořen a pozvánka odeslána e-mailem — jednorázové přístupové údaje:"
                : "Účet vytvořen — zkopírujte jednorázové přístupové údaje:"}
            </p>
            <p className="font-mono text-[var(--text-primary)]">
              {createdCredentials.email} ·{" "}
              <span className="select-all font-semibold">
                {createdCredentials.password}
              </span>
            </p>
            {createdCredentials.inviteEmail?.attempted &&
              !createdCredentials.inviteEmail.sent && (
                <p className="flex items-center gap-1.5 text-[var(--accent)]">
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>
                    {createdCredentials.inviteEmail.error ??
                      "Pozvánku se nepodařilo odeslat e-mailem. Přístupové údaje můžete předat ručně."}
                  </span>
                </p>
              )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={2} />
                  <span>Zkopírováno</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Zkopírovat</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setCreatedCredentials(null)}
              aria-label="Zavřít oznámení"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="admin-new-email"
              className="font-meta mb-1.5 block text-[var(--text-secondary)]"
            >
              E-mail *
            </label>
            <input
              id="admin-new-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="uzivatel@domena.cz"
              className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-new-name"
              className="font-meta mb-1.5 block text-[var(--text-secondary)]"
            >
              Jméno (volitelné)
            </label>
            <input
              id="admin-new-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jan Novák"
              className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-new-password"
              className="font-meta mb-1.5 block text-[var(--text-secondary)]"
            >
              Heslo (min. 8 znaků) *
            </label>
            <div className="flex gap-1.5">
              <input
                id="admin-new-password"
                type="text"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Zadejte nebo vygenerujte"
                className="min-w-0 flex-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGenerate}
                title="Vygenerovat silné čitelné heslo"
                className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden sm:inline">Vygenerovat</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--border-subtle)] pt-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                canManualRefresh
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border-strong)] bg-transparent"
              }`}
            >
              {canManualRefresh && <Check className="h-3 w-3" strokeWidth={2.2} />}
            </span>
            <input
              type="checkbox"
              checked={canManualRefresh}
              onChange={(e) => setCanManualRefresh(e.target.checked)}
              className="sr-only"
            />
            <span>Povolit ruční aktualizaci</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                canViewSystem
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border-strong)] bg-transparent"
              }`}
            >
              {canViewSystem && <Check className="h-3 w-3" strokeWidth={2.2} />}
            </span>
            <input
              type="checkbox"
              checked={canViewSystem}
              onChange={(e) => setCanViewSystem(e.target.checked)}
              className="sr-only"
            />
            <span>Povolit přístup do Systém &amp; Zdroje</span>
          </label>

          <div className="flex flex-wrap items-center gap-2.5">
            <label
              className={`flex items-center gap-2 text-xs ${
                emailConfigured
                  ? "cursor-pointer text-[var(--text-secondary)]"
                  : "cursor-not-allowed text-[var(--text-muted)] opacity-70"
              }`}
              title={
                emailConfigured
                  ? "Odešle novému uživateli pozvánku s přístupovými údaji přes Resend"
                  : "Pro odesílání pozvánek nastavte RESEND_API_KEY v .env"
              }
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                  emailConfigured && sendInviteEmail
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border-strong)] bg-transparent"
                }`}
              >
                {emailConfigured && sendInviteEmail && (
                  <Check className="h-3 w-3" strokeWidth={2.2} />
                )}
              </span>
              <input
                type="checkbox"
                disabled={!emailConfigured}
                checked={emailConfigured && sendInviteEmail}
                onChange={(e) => setSendInviteEmail(e.target.checked)}
                className="sr-only"
              />
              <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                Odeslat pozvánku e-mailem
                {!emailConfigured && " (chybí RESEND_API_KEY)"}
              </span>
            </label>

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Eye className="h-3 w-3" strokeWidth={1.75} />
              <span>Náhled</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>
              {submitting
                ? emailConfigured && sendInviteEmail
                  ? "Zakládám a odesílám…"
                  : "Zakládám…"
                : emailConfigured && sendInviteEmail
                  ? "Vytvořit a poslat pozvánku"
                  : "Vytvořit uživatele"}
            </span>
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
          >
            {error}
          </p>
        )}
      </form>

      {/* Invitation Email Preview Dialog */}
      <Dialog.Root open={previewOpen} onOpenChange={setPreviewOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div>
                <Dialog.Title className="font-editorial text-lg font-medium">
                  Náhled e-mailu s pozvánkou
                </Dialog.Title>
                <Dialog.Description className="font-meta mt-0.5 text-[var(--text-muted)]">
                  Předmět: {previewEmail?.subject ?? "Pozvánka do PŘEHLEDU"}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Zavřít náhled"
                  className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </Dialog.Close>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden bg-[#FAF9F6]">
              {previewEmail && (
                <iframe
                  title="Náhled pozvánky"
                  srcDoc={previewEmail.html}
                  sandbox=""
                  className="h-[70vh] w-full border-0"
                />
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
