"use client";

import { useCallback, useEffect, useState } from "react";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type { PipelineRunDTO } from "@/types/news";

interface UsePipelinePollingOptions {
  onCompleted: () => Promise<void> | void;
  onLastRunChange: (run: PipelineRunDTO) => void;
  onCooldownHit?: (info: {
    retryAfterMinutes: number;
    nextAvailableAt: string | null;
    lastRunAt: string | null;
  }) => void;
}

export function usePipelinePolling({
  onCompleted,
  onLastRunChange,
  onCooldownHit,
}: UsePipelinePollingOptions) {
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [pipelineStage, setPipelineStage] = useState<string | null>(null);
  const [pipelineProgressText, setPipelineProgressText] = useState<
    string | null
  >(null);
  const [pipelineBanner, setPipelineBanner] = useState<string | null>(null);

  const pipelineRunning = Boolean(activeRunId);

  const resumeIfRunning = useCallback((run: PipelineRunDTO | null) => {
    if (run && run.status === "RUNNING") {
      setActiveRunId(run.id);
      setPipelineStage(run.stage ?? "Aktualizuji");
      setPipelineProgressText(run.progressText ?? null);
    }
  }, []);

  useEffect(() => {
    if (!activeRunId) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/pipeline/status?runId=${encodeURIComponent(activeRunId)}`,
          { cache: "no-store" }
        );
        if (await handleSuspendedResponse(res)) return;
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const run: PipelineRunDTO | null = data.run ?? null;
        if (!run || cancelled) return;

        onLastRunChange(run);
        setPipelineStage(run.stage ?? null);
        setPipelineProgressText(run.progressText ?? null);

        if (run.status === "COMPLETED") {
          setActiveRunId(null);
          setPipelineStage(null);
          setPipelineProgressText(null);
          const totalTokens =
            (run.promptTokens ?? 0) +
            (run.completionTokens ?? 0) +
            (run.embeddingTokens ?? 0);
          setPipelineBanner(
            `Aktualizováno: +${run.publishedCount} článků (${run.clustersCreated ?? 0} nových událostí, ${run.junkCount} vyřazeno, ${totalTokens.toLocaleString("cs-CZ")} tokenů).`
          );
          await onCompleted();
        } else if (run.status === "FAILED") {
          setActiveRunId(null);
          setPipelineStage(null);
          setPipelineProgressText(null);
          setPipelineBanner(
            `Aktualizace selhala: ${run.errorMessage ?? "neznámá chyba"}`
          );
        }
      } catch {
        // Ignore transient network blip and retry next tick
      }
    };

    const interval = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeRunId, onCompleted, onLastRunChange]);

  const triggerManualRefresh = useCallback(async () => {
    if (pipelineRunning) return;
    setPipelineBanner(null);
    setPipelineStage("Spouštím");
    setPipelineProgressText("Připravuji aktualizaci…");
    try {
      const res = await fetch("/api/pipeline/run", { method: "POST" });
      if (await handleSuspendedResponse(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPipelineStage(null);
        setPipelineProgressText(null);
        if (res.status === 429 && typeof data.retryAfterMinutes === "number") {
          onCooldownHit?.({
            retryAfterMinutes: data.retryAfterMinutes,
            nextAvailableAt: data.nextAvailableAt ?? null,
            lastRunAt: data.lastRunAt ?? null,
          });
        }
        setPipelineBanner(data.error ?? "Aktualizace se nezdařila.");
        return;
      }
      if (data.runId) {
        setActiveRunId(data.runId);
        setPipelineStage("Stahuji zdroje");
        setPipelineProgressText("Kontroluji zdroje na pozadí…");
      }
    } catch {
      setPipelineStage(null);
      setPipelineProgressText(null);
      setPipelineBanner("Chyba spojení při spouštění aktualizace.");
    }
  }, [pipelineRunning, onCooldownHit]);

  const dismissBanner = useCallback(() => {
    setPipelineBanner(null);
  }, []);

  return {
    pipelineRunning,
    pipelineStage,
    pipelineProgressText,
    pipelineBanner,
    resumeIfRunning,
    triggerManualRefresh,
    dismissBanner,
  };
}
