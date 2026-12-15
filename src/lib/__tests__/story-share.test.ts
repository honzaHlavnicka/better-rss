import { describe, expect, it } from "vitest";
import { authConfig } from "@/lib/auth.config";
import {
  buildStoryMetadata,
  buildStorySharePath,
  buildStoryShareUrl,
  FALLBACK_OG_IMAGE_PATH,
  resolveRequestOrigin,
  SITE_NAME,
} from "@/lib/story-share";

const BASE_STORY = {
  id: "cluster-123",
  headlineCs: "ČNB ponechala úrokové sazby beze změny",
  perexCs:
    "Bankovní rada České národní banky ponechala základní úrokovou sazbu na stávající úrovni.",
  category: "Ekonomika",
  imageUrl: "https://cdn.example.cz/photos/cnb.jpg",
  firstPublishedAt: "2026-12-15T08:00:00.000Z",
  latestPublishedAt: "2026-12-15T09:30:00.000Z",
};

describe("story share URLs and origin resolution", () => {
  it("builds encoded share paths and absolute URLs", () => {
    expect(buildStorySharePath("abc-123")).toBe("/story/abc-123");
    expect(buildStoryShareUrl("https://news.example.cz/", "abc-123")).toBe(
      "https://news.example.cz/story/abc-123"
    );
  });

  it("prefers x-forwarded-host and x-forwarded-proto headers", () => {
    const headers = new Headers({
      "x-forwarded-host": "prehled.example.cz",
      "x-forwarded-proto": "https",
      host: "127.0.0.1:3000",
    });
    expect(resolveRequestOrigin(headers, {})).toBe("https://prehled.example.cz");
  });

  it("uses http for localhost host headers without forwarded proto", () => {
    const headers = new Headers({ host: "localhost:3000" });
    expect(resolveRequestOrigin(headers, {})).toBe("http://localhost:3000");
  });

  it("falls back to NEXTAUTH_URL when headers are absent", () => {
    expect(
      resolveRequestOrigin(null, { NEXTAUTH_URL: "https://rss.example.cz/app" })
    ).toBe("https://rss.example.cz");
  });
});

describe("buildStoryMetadata", () => {
  it("includes story image in OG and Twitter tags with summary_large_image card", () => {
    const meta = buildStoryMetadata(BASE_STORY, "https://prehled.example.cz");

    expect(meta.title).toBe(`${BASE_STORY.headlineCs} | ${SITE_NAME}`);
    expect(meta.description).toBe(BASE_STORY.perexCs);
    expect(meta.alternates?.canonical).toBe(
      "https://prehled.example.cz/story/cluster-123"
    );

    const og = meta.openGraph as Record<string, unknown>;
    expect(og.type).toBe("article");
    expect(og.title).toBe(BASE_STORY.headlineCs);
    expect(og.description).toBe(BASE_STORY.perexCs);
    expect(og.url).toBe("https://prehled.example.cz/story/cluster-123");
    expect(og.siteName).toBe(SITE_NAME);
    expect(og.images).toEqual([
      {
        url: "https://cdn.example.cz/photos/cnb.jpg",
        alt: BASE_STORY.headlineCs,
      },
    ]);

    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter.card).toBe("summary_large_image");
    expect(twitter.title).toBe(BASE_STORY.headlineCs);
    expect(twitter.description).toBe(BASE_STORY.perexCs);
    expect(twitter.images).toEqual(["https://cdn.example.cz/photos/cnb.jpg"]);
  });

  it("falls back to site PNG logo when story has no image", () => {
    const meta = buildStoryMetadata(
      { ...BASE_STORY, imageUrl: null },
      "https://prehled.example.cz"
    );

    const expectedLogo = `https://prehled.example.cz${FALLBACK_OG_IMAGE_PATH}`;
    const og = meta.openGraph as Record<string, unknown>;
    expect(og.images).toEqual([
      {
        url: expectedLogo,
        width: 512,
        height: 512,
        alt: SITE_NAME,
      },
    ]);

    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter.card).toBe("summary");
    expect(twitter.images).toEqual([expectedLogo]);
  });

  it("falls back to site PNG logo when story imageUrl is invalid", () => {
    const meta = buildStoryMetadata(
      { ...BASE_STORY, imageUrl: "javascript:alert(1)" },
      "https://prehled.example.cz"
    );

    const expectedLogo = `https://prehled.example.cz${FALLBACK_OG_IMAGE_PATH}`;
    const twitter = meta.twitter as Record<string, unknown>;
    expect(twitter.card).toBe("summary");
    expect(twitter.images).toEqual([expectedLogo]);
  });
});

describe("authConfig public /story/* access", () => {
  const authorized = authConfig.callbacks?.authorized;

  it("allows unauthenticated requests to /story/[clusterId]", () => {
    const result = authorized?.({
      auth: null,
      request: {
        nextUrl: new URL("https://prehled.example.cz/story/cluster-123"),
      } as never,
    });
    expect(result).toBe(true);
  });

  it("still blocks unauthenticated requests to home page and stories API", () => {
    const homeResult = authorized?.({
      auth: null,
      request: {
        nextUrl: new URL("https://prehled.example.cz/"),
      } as never,
    });
    expect(homeResult).toBe(false);

    const apiResult = authorized?.({
      auth: null,
      request: {
        nextUrl: new URL("https://prehled.example.cz/api/stories"),
      } as never,
    });
    expect(apiResult).toBeInstanceOf(Response);
    expect((apiResult as Response).status).toBe(401);
  });
});
