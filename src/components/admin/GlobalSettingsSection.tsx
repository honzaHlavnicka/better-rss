"use client";

import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import type { AppSettingsDTO } from "@/types/news";

interface GlobalSettingsSectionProps {
  settings: AppSettingsDTO;
  onSave: (patch: {
    registrationEnabled: boolean;
    userRefreshCooldownMinutes: number;
  }) => Promise<void>;
}

export function GlobalSettingsSection({
  settings,
  onSave,
}: GlobalSettingsSectionProps) {
  const [registrationEnabled, setRegistrationEnabled] = useState(
    settings.registrationEnabled
  );
  const [cooldownInput, setCooldownInput] = useState(
    String(settings.userRefreshCooldownMinutes)
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    const parsedCooldown = Number(cooldownInput);
    if (
      !Number.isInteger(parsedCooldown) ||
      parsedCooldown < 5 ||
      parsedCooldown > 1440
    ) {
      setError("Cooldown musí být celé číslo v rozmezí 5 až 1440 minut.");
      return;
    }

    setSaving(true);
    try {
      await onSave({
        registrationEnabled,
        userRefreshCooldownMinutes: parsedCooldown,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Uložení nastavení se nezdařilo."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
        <h2 className="font-editorial text-xl font-medium">
          Globální nastavení
        </h2>
        <span className="font-meta text-[var(--text-muted)]">app_settings</span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Registration toggle */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-6">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Povolit veřejnou registraci
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Pokud je vypnuto, nové účty může zakládat jen administrátor a
                stránka <code className="font-mono">/register</code> zobrazí
                oznámení.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={registrationEnabled}
              aria-label="Povolit veřejnou registraci"
              onClick={() => setRegistrationEnabled((v) => !v)}
              className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                registrationEnabled
                  ? "border-[var(--accent)] bg-[var(--accent)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                  registrationEnabled
                    ? "translate-x-4 bg-white"
                    : "translate-x-0.5 bg-[var(--text-muted)]"
                }`}
              />
            </button>
          </div>

          {/* Cooldown minutes */}
          <div className="flex flex-col justify-between gap-3">
            <div>
              <label
                htmlFor="user-refresh-cooldown"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                Cooldown ruční aktualizace pro uživatele (min)
              </label>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Minimální odstup od posledního dokončeného běhu pipeline pro
                uživatele s právem ruční aktualizace (min. 5, výchozí 90).
                Administrátor nemá limit.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                id="user-refresh-cooldown"
                type="number"
                min={5}
                max={1440}
                step={1}
                required
                value={cooldownInput}
                onChange={(e) => setCooldownInput(e.target.value)}
                className="w-28 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <span className="font-meta text-[var(--text-muted)]">minut</span>
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
          >
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
          <div className="text-xs">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Nastavení uloženo</span>
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Ukládám…" : "Uložit"}
          </button>
        </div>
      </form>
    </section>
  );
}
