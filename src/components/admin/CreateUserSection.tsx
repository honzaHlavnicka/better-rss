"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, RefreshCw, UserPlus, X } from "lucide-react";
import type { AdminUserDTO } from "@/types/news";

interface CreateUserSectionProps {
  onCreateUser: (payload: {
    email: string;
    name?: string;
    password: string;
    canManualRefresh: boolean;
    canViewSystem: boolean;
  }) => Promise<AdminUserDTO>;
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

export function CreateUserSection({ onCreateUser }: CreateUserSectionProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [canManualRefresh, setCanManualRefresh] = useState(false);
  const [canViewSystem, setCanViewSystem] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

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
      const created = await onCreateUser({
        email: email.trim(),
        name: name.trim() || undefined,
        password,
        canManualRefresh,
        canViewSystem,
      });
      setCreatedCredentials({ email: created.email, password });
      setEmail("");
      setName("");
      setPassword("");
      setCanManualRefresh(false);
      setCanViewSystem(false);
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
          <div className="space-y-0.5">
            <p className="font-medium text-emerald-800 dark:text-emerald-300">
              Účet vytvořen — zkopírujte jednorázové přístupové údaje:
            </p>
            <p className="font-mono text-[var(--text-primary)]">
              {createdCredentials.email} ·{" "}
              <span className="select-all font-semibold">
                {createdCredentials.password}
              </span>
            </p>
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

        <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-[var(--border-subtle)] pt-4">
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

          <button
            type="submit"
            disabled={submitting}
            className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{submitting ? "Zakládám…" : "Vytvořit uživatele"}</span>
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
    </section>
  );
}
