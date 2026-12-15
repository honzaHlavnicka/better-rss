import type { Metadata } from "next";

export const SITE_NAME = "PŘEHLED";
export const FALLBACK_OG_IMAGE_PATH = "/icons/icon-512.png";

export interface StoryMetadataInput {
  id: string;
  headlineCs: string;
  perexCs: string;
  category: string;
  imageUrl: string | null;
  firstPublishedAt: string;
  latestPublishedAt: string;
}

export function buildStorySharePath(clusterId: string): string {
  return `/story/${encodeURIComponent(clusterId)}`;
}

export function buildStoryShareUrl(origin: string, clusterId: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  return `${normalizedOrigin}${buildStorySharePath(clusterId)}`;
}

export function isValidHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Resolve the canonical public origin for Open Graph / Twitter absolute URLs.
 * Prefers reverse-proxy headers (Caddy / Traefik / Nginx) when present, then env URLs.
 */
export function resolveRequestOrigin(
  requestHeaders?: HeaderReader | null,
  env: Record<string, string | undefined> = process.env
): string {
  if (requestHeaders) {
    const forwardedHost = requestHeaders
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host = forwardedHost || requestHeaders.get("host")?.trim();

    if (host) {
      const forwardedProto = requestHeaders
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim();
      const isLocalHost =
        host.startsWith("localhost") ||
        host.startsWith("127.0.0.1") ||
        host.startsWith("[::1]");
      const proto = forwardedProto || (isLocalHost ? "http" : "https");
      return `${proto}://${host}`;
    }
  }

  for (const candidate of [
    env.NEXT_PUBLIC_APP_URL,
    env.AUTH_URL,
    env.NEXTAUTH_URL,
  ]) {
    if (candidate && isValidHttpUrl(candidate)) {
      return new URL(candidate).origin;
    }
  }

  return "http://localhost:3000";
}

export function buildStoryMetadata(
  story: StoryMetadataInput,
  origin: string
): Metadata {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const pageUrl = buildStoryShareUrl(normalizedOrigin, story.id);
  const hasStoryImage = isValidHttpUrl(story.imageUrl);
  const imageUrl = hasStoryImage
    ? story.imageUrl!.trim()
    : `${normalizedOrigin}${FALLBACK_OG_IMAGE_PATH}`;

  const ogImage = hasStoryImage
    ? {
        url: imageUrl,
        alt: story.headlineCs,
      }
    : {
        url: imageUrl,
        width: 512,
        height: 512,
        alt: SITE_NAME,
      };

  return {
    title: `${story.headlineCs} | ${SITE_NAME}`,
    description: story.perexCs,
    alternates: {
      canonical: pageUrl,
    },
    openGraph: {
      type: "article",
      locale: "cs_CZ",
      siteName: SITE_NAME,
      title: story.headlineCs,
      description: story.perexCs,
      url: pageUrl,
      publishedTime: story.firstPublishedAt,
      modifiedTime: story.latestPublishedAt,
      section: story.category,
      images: [ogImage],
    },
    twitter: {
      card: hasStoryImage ? "summary_large_image" : "summary",
      title: story.headlineCs,
      description: story.perexCs,
      images: [imageUrl],
    },
  };
}
