"use client";

import { useEffect, useState } from "react";
import { handleSuspendedResponse } from "@/lib/client-auth";
import type { FeedCounts } from "@/components/feed/FeedSidebar";
import type { PipelineRunDTO, UserListDTO } from "@/types/news";

const EMPTY_COUNTS: FeedCounts = {
  unread: 0,
  seen: 0,
  read: 0,
  junk: 0,
  brokenSources: 0,
};

/**
 * Lightweight hook used by /system and /admin pages to populate sidebar counts,
 * custom lists, and last update time so the left rail matches the main feed.
 */
export function useSidebarMeta() {
  const [counts, setCounts] = useState<FeedCounts>(EMPTY_COUNTS);
  const [lists, setLists] = useState<UserListDTO[]>([]);
  const [lastRun, setLastRun] = useState<PipelineRunDTO | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [metaRes, listsRes] = await Promise.all([
          fetch("/api/stories?view=unread&limit=1", { cache: "no-store" }),
          fetch("/api/lists", { cache: "no-store" }),
        ]);
        if (
          (await handleSuspendedResponse(metaRes)) ||
          (await handleSuspendedResponse(listsRes)) ||
          cancelled
        ) {
          return;
        }
        if (metaRes.ok) {
          const meta = await metaRes.json();
          if (!cancelled) {
            if (meta.counts) setCounts(meta.counts);
            if (meta.lastRun) setLastRun(meta.lastRun);
          }
        }
        if (listsRes.ok) {
          const listsJson = await listsRes.json();
          if (!cancelled) {
            setLists(listsJson.lists ?? []);
          }
        }
      } catch {
        // Keep empty defaults on transient error
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { counts, lists, lastRun };
}
