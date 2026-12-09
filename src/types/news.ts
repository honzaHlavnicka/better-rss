export interface StoryArticleDTO {
  id: string;
  clusterId: string | null;
  sourceId: string;
  sourceName: string;
  sourcePriority: number;
  originalTitle: string;
  url: string;
  language: string;
  informationDensityScore: number | null;
  publishedAt: string | null;
  fetchedAt: string;
}

export interface StoryClusterDTO {
  id: string;
  headlineCs: string;
  perexCs: string;
  category: string;
  bestArticleId: string | null;
  createdAt: string;
  updatedAt: string;
  isRead: boolean;
  readAt: string | null;
  articles: StoryArticleDTO[];
  listIds: string[];
}

export interface UserListDTO {
  id: string;
  name: string;
  createdAt: string;
  itemCount: number;
}

export interface JunkArticleDTO {
  id: string;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  url: string;
  language: string;
  rejectionReason: string | null;
  publishedAt: string | null;
  fetchedAt: string;
}

export interface PipelineRunDTO {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  publishedCount: number;
  junkCount: number;
  promptTokens: number;
  completionTokens: number;
  embeddingTokens: number;
}

export type FeedViewMode = "unread" | "read" | "list" | "junk";
