import OpenAI from "openai";
import type { ZodType, ZodTypeDef } from "zod";
import type { ProviderBreakdown } from "@/db/schema";

export type PipelineStage =
  | "triageB1"
  | "rewriteB2"
  | "clusterJudgeC"
  | "embeddingC"
  | "synthesizeD";

export type ProviderKind = "gemini" | "openai";

export interface StageTokenUsage {
  calls: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

export interface JsonSchemaSpec {
  name: string;
  schema: Record<string, unknown>;
}

const GEMINI_RETRY_DELAYS_MS = [6_000, 18_000, 35_000] as const;
const GEMINI_MIN_INTERVAL_MS = 4_200; // ~14 RPM cap to stay under Gemini Free Tier 15 RPM
const CONSECUTIVE_PRIMARY_FAILURES_LIMIT = 2;

export const RETRY_POLICY_SUMMARY =
  "429/5xx čekání 6 s → 18 s → 35 s (max 3 pokusy, respektuje Retry-After); po 2 selháních v běhu přepnutí zbytku běhu na OpenAI fallback";

export class TokenUsageTracker {
  private readonly stages: Record<PipelineStage, StageTokenUsage> = {
    triageB1: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
    rewriteB2: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
    clusterJudgeC: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
    embeddingC: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
    synthesizeD: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
  };

  private readonly providers: ProviderBreakdown = {
    gemini: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
    },
    openai: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      embedTokens: 0,
      costUsd: 0,
    },
  };

  private primaryRequests = 0;
  private fallbackRequests = 0;
  private rateLimitWaits = 0;
  private consecutivePrimaryFailures = 0;
  private fallbackLockedForRun = false;

  isFallbackLockedForRun(): boolean {
    return this.fallbackLockedForRun;
  }

  recordPrimarySuccess(): void {
    this.consecutivePrimaryFailures = 0;
  }

  recordPrimaryExhaustedFailure(): void {
    this.consecutivePrimaryFailures += 1;
    if (this.consecutivePrimaryFailures >= CONSECUTIVE_PRIMARY_FAILURES_LIMIT) {
      this.fallbackLockedForRun = true;
    }
  }

  recordRateLimitWait(): void {
    this.rateLimitWaits += 1;
  }

  record(options: {
    stage: PipelineStage;
    provider: ProviderKind;
    model: string;
    isFallback: boolean;
    promptTokens: number;
    completionTokens: number;
    cachedTokens?: number;
    reasoningTokens?: number;
  }): void {
    const cached = options.cachedTokens ?? 0;
    const reasoning = options.reasoningTokens ?? 0;
    const bucket = this.stages[options.stage];
    bucket.calls += 1;
    bucket.promptTokens += options.promptTokens;
    bucket.cachedTokens += cached;
    bucket.completionTokens += options.completionTokens;
    bucket.reasoningTokens += reasoning;
    bucket.totalTokens += options.promptTokens + options.completionTokens;

    if (options.stage !== "embeddingC") {
      if (options.isFallback) {
        this.fallbackRequests += 1;
      } else {
        this.primaryRequests += 1;
      }
    }

    if (options.provider === "gemini") {
      this.providers.gemini.calls += 1;
      this.providers.gemini.promptTokens += options.promptTokens;
      this.providers.gemini.cachedTokens += cached;
      this.providers.gemini.completionTokens += options.completionTokens;
      this.providers.gemini.reasoningTokens += reasoning;
      // Gemini Free Tier is $0.00
      this.providers.gemini.costUsd = 0;
    } else {
      this.providers.openai.calls += 1;
      if (options.stage === "embeddingC") {
        this.providers.openai.embedTokens += options.promptTokens;
        const embedRate = getEmbedRatePer1M(options.model);
        this.providers.openai.costUsd +=
          (options.promptTokens / 1_000_000) * embedRate;
      } else {
        this.providers.openai.promptTokens += options.promptTokens;
        this.providers.openai.cachedTokens += cached;
        this.providers.openai.completionTokens += options.completionTokens;
        this.providers.openai.reasoningTokens += reasoning;
        const rate = getOpenAiChatRate(options.model);
        const uncachedInput = Math.max(0, options.promptTokens - cached);
        this.providers.openai.costUsd +=
          (uncachedInput / 1_000_000) * rate.input +
          (cached / 1_000_000) * rate.cachedInput +
          (options.completionTokens / 1_000_000) * rate.output;
      }
    }
  }

  getTotals() {
    const promptTokens =
      this.stages.triageB1.promptTokens +
      this.stages.rewriteB2.promptTokens +
      this.stages.clusterJudgeC.promptTokens +
      this.stages.synthesizeD.promptTokens;
    const cachedTokens =
      this.stages.triageB1.cachedTokens +
      this.stages.rewriteB2.cachedTokens +
      this.stages.clusterJudgeC.cachedTokens +
      this.stages.synthesizeD.cachedTokens;
    const completionTokens =
      this.stages.triageB1.completionTokens +
      this.stages.rewriteB2.completionTokens +
      this.stages.clusterJudgeC.completionTokens +
      this.stages.synthesizeD.completionTokens;
    const reasoningTokens =
      this.stages.triageB1.reasoningTokens +
      this.stages.rewriteB2.reasoningTokens +
      this.stages.clusterJudgeC.reasoningTokens +
      this.stages.synthesizeD.reasoningTokens;
    const embeddingTokens = this.stages.embeddingC.promptTokens;
    const apiCalls =
      this.stages.triageB1.calls +
      this.stages.rewriteB2.calls +
      this.stages.clusterJudgeC.calls +
      this.stages.embeddingC.calls +
      this.stages.synthesizeD.calls;

    const openaiCost =
      Math.round(this.providers.openai.costUsd * 1_000_000) / 1_000_000;
    const providerBreakdown: ProviderBreakdown = {
      gemini: { ...this.providers.gemini, costUsd: 0 },
      openai: { ...this.providers.openai, costUsd: openaiCost },
    };

    return {
      apiCalls,
      primaryRequests: this.primaryRequests,
      fallbackRequests: this.fallbackRequests,
      rateLimitWaits: this.rateLimitWaits,
      promptTokens,
      cachedTokens,
      completionTokens,
      reasoningTokens,
      embeddingTokens,
      estimatedCostUsd: openaiCost,
      grandTotalTokens: promptTokens + completionTokens + embeddingTokens,
      providerBreakdown,
      byStage: { ...this.stages },
    };
  }
}

export function getModelConfig() {
  return {
    triageModel: process.env.AI_TRIAGE_MODEL || "gemini-3.5-flash-lite",
    rewriteModel: process.env.AI_REWRITE_MODEL || "gemini-3.5-flash-lite",
    fallbackModel: process.env.AI_FALLBACK_MODEL || "gpt-6-luna",
    embeddingModel: process.env.AI_EMBEDDING_MODEL || "text-embedding-3-small",
  };
}

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function hasOpenAiApiKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function getProviderKind(model: string): ProviderKind {
  const lower = model.toLowerCase();
  return lower.startsWith("gemini-") || lower.startsWith("models/gemini-")
    ? "gemini"
    : "openai";
}

export function getProviderForModel(model: string): "Google Gemini" | "OpenAI" {
  return getProviderKind(model) === "gemini" ? "Google Gemini" : "OpenAI";
}

interface ModelRatePer1M {
  input: number;
  cachedInput: number;
  output: number;
}

function getOpenAiChatRate(model: string): ModelRatePer1M {
  const m = model.toLowerCase();
  if (m.includes("gpt-6-luna") || m.includes("luna")) {
    return { input: 0.1, cachedInput: 0.01, output: 0.5 };
  }
  if (m.includes("gpt-6.1-terra") || m.includes("terra")) {
    return { input: 1.0, cachedInput: 0.05, output: 5.0 };
  }
  if (m.includes("gpt-4o-mini")) {
    return { input: 0.15, cachedInput: 0.075, output: 0.6 };
  }
  return { input: 0.1, cachedInput: 0.01, output: 0.5 };
}

function getEmbedRatePer1M(model: string): number {
  const m = model.toLowerCase();
  if (m.includes("text-embedding-3-small")) return 0.02;
  if (m.includes("text-embedding-3-large")) return 0.13;
  return 0.02;
}

export function estimateRunCostUsd(
  totals: ReturnType<TokenUsageTracker["getTotals"]>
): number {
  return totals.estimatedCostUsd;
}

let cachedOpenAI: OpenAI | null = null;
let cachedGeminiOpenAI: OpenAI | null = null;

function getClientForProvider(provider: ProviderKind): OpenAI {
  if (provider === "gemini") {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      throw new Error("GEMINI_API_KEY is missing");
    }
    if (!cachedGeminiOpenAI) {
      cachedGeminiOpenAI = new OpenAI({
        apiKey: geminiKey,
        baseURL:
          process.env.GEMINI_OPENAI_BASE_URL ||
          "https://generativelanguage.googleapis.com/v1beta/openai/",
        maxRetries: 0, // We manage retry + backoff + fallback explicitly
      });
    }
    return cachedGeminiOpenAI;
  }

  if (!cachedOpenAI) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        "OPENAI_API_KEY is missing. Set it in .env to run OpenAI fallback/embeddings."
      );
    }
    cachedOpenAI = new OpenAI({
      apiKey,
      baseURL: process.env.OPENAI_BASE_URL || undefined,
      maxRetries: 1,
    });
  }
  return cachedOpenAI;
}

// Serial RPM throttle for Gemini Free Tier so concurrent callers don't burst RPM
let geminiQueue: Promise<void> = Promise.resolve();
let lastGeminiCallTs = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireGeminiRateSlot(): Promise<void> {
  const next = geminiQueue.then(async () => {
    const elapsed = Date.now() - lastGeminiCallTs;
    const waitMs = GEMINI_MIN_INTERVAL_MS - elapsed;
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastGeminiCallTs = Date.now();
  });
  geminiQueue = next.catch(() => {});
  await next;
}

function supportsCustomTemperature(model: string): boolean {
  const normalized = model.toLowerCase();
  if (
    normalized.startsWith("gpt-5") ||
    normalized.startsWith("gpt-6") ||
    /^o[1-9]/.test(normalized)
  ) {
    return false;
  }
  return true;
}

function getPreferredReasoningEffort(
  model: string
): "none" | "minimal" | null {
  const normalized = model.toLowerCase();
  if (normalized.includes("gemini-3")) {
    return "minimal";
  }
  if (
    normalized.includes("gemini-2.5") ||
    normalized.startsWith("gpt-6") ||
    normalized.startsWith("gpt-5")
  ) {
    return "none";
  }
  return null;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function extractUsageDetails(
  usage: OpenAI.Completions.CompletionUsage | undefined
): {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
} {
  if (!usage) {
    return {
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      reasoningTokens: 0,
    };
  }
  const extended = usage as OpenAI.Completions.CompletionUsage & {
    prompt_tokens_details?: { cached_tokens?: number };
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  return {
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    cachedTokens: extended.prompt_tokens_details?.cached_tokens ?? 0,
    reasoningTokens: extended.completion_tokens_details?.reasoning_tokens ?? 0,
  };
}

function parseRetryAfterMs(err: unknown): number | null {
  const headers = (err as { headers?: Headers | Record<string, string> })
    ?.headers;
  if (!headers) return null;
  let val: string | null = null;
  if (typeof (headers as Headers).get === "function") {
    val = (headers as Headers).get("retry-after");
  } else {
    const rec = headers as Record<string, string>;
    val = rec["retry-after"] ?? rec["Retry-After"] ?? null;
  }
  if (!val) return null;
  const sec = Number(val);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(60_000, Math.max(2_000, Math.round(sec * 1000)));
  }
  return null;
}

function isRetryableStatus(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return status === 429 || (typeof status === "number" && status >= 500 && status < 600);
}

async function callSingleChatCompletion(options: {
  provider: ProviderKind;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  jsonSchema?: JsonSchemaSpec;
}): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const client = getClientForProvider(options.provider);
  const tempField = supportsCustomTemperature(options.model)
    ? { temperature: 0.1 }
    : {};

  const preferredEffort = getPreferredReasoningEffort(options.model);

  const attemptCall = async (
    useSchema: boolean,
    effort: "none" | "minimal" | null
  ) => {
    const body: Record<string, unknown> = {
      model: options.model,
      messages: [
        { role: "system", content: options.systemPrompt },
        { role: "user", content: options.userPrompt },
      ],
      response_format:
        useSchema && options.jsonSchema
          ? {
              type: "json_schema",
              json_schema: {
                name: options.jsonSchema.name,
                strict: true,
                schema: options.jsonSchema.schema,
              },
            }
          : { type: "json_object" },
      ...tempField,
      ...(effort ? { reasoning_effort: effort } : {}),
    };

    return client.chat.completions.create(
      body as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming
    );
  };

  const wantSchema = Boolean(options.jsonSchema);

  try {
    return await attemptCall(wantSchema, preferredEffort);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status !== 400) throw err;

    // Gracefully strip reasoning_effort or strict json_schema if rejected with 400
    if (preferredEffort) {
      try {
        return await attemptCall(wantSchema, null);
      } catch (err2) {
        if ((err2 as { status?: number })?.status !== 400 || !wantSchema) {
          throw err2;
        }
        return await attemptCall(false, null);
      }
    }

    if (wantSchema) {
      return await attemptCall(false, null);
    }

    throw err;
  }
}

export async function generateStructuredJson<T>(options: {
  stage: Exclude<PipelineStage, "embeddingC">;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T, ZodTypeDef, unknown>;
  jsonSchema?: JsonSchemaSpec;
  tracker: TokenUsageTracker;
}): Promise<T> {
  const { fallbackModel } = getModelConfig();
  const primaryProvider = getProviderKind(options.model);

  const canTryPrimary =
    primaryProvider === "gemini"
      ? hasGeminiApiKey() && !options.tracker.isFallbackLockedForRun()
      : hasOpenAiApiKey();

  if (canTryPrimary) {
    const maxWaits = primaryProvider === "gemini" ? GEMINI_RETRY_DELAYS_MS.length : 1;

    for (let attempt = 0; attempt <= maxWaits; attempt++) {
      try {
        if (primaryProvider === "gemini") {
          await acquireGeminiRateSlot();
        }

        const response = await callSingleChatCompletion({
          provider: primaryProvider,
          model: options.model,
          systemPrompt: options.systemPrompt,
          userPrompt: options.userPrompt,
          jsonSchema: options.jsonSchema,
        });

        const content = response.choices[0]?.message?.content;
        if (!content) {
          throw new Error(`Empty LLM response in stage ${options.stage}`);
        }

        const parsedJson = extractJsonObject(content);
        const validated = options.schema.parse(parsedJson);

        const usage = extractUsageDetails(response.usage);
        options.tracker.record({
          stage: options.stage,
          provider: primaryProvider,
          model: options.model,
          isFallback: false,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          cachedTokens: usage.cachedTokens,
          reasoningTokens: usage.reasoningTokens,
        });
        options.tracker.recordPrimarySuccess();

        return validated;
      } catch (err) {
        const retryable = isRetryableStatus(err);
        if (retryable && attempt < maxWaits) {
          const waitMs =
            parseRetryAfterMs(err) ??
            GEMINI_RETRY_DELAYS_MS[attempt] ??
            15_000;
          options.tracker.recordRateLimitWait();
          console.warn(
            `[ai] ${primaryProvider} (${options.model}) rate-limited/transient error in ${options.stage} (attempt ${attempt + 1}/${maxWaits + 1}); waiting ${Math.round(waitMs / 1000)}s…`
          );
          await sleep(waitMs);
          continue;
        }

        const msg = err instanceof Error ? err.message : String(err);
        if (primaryProvider === "gemini" && hasOpenAiApiKey()) {
          options.tracker.recordPrimaryExhaustedFailure();
          console.warn(
            `[ai] Primary Gemini failed in ${options.stage} (${msg.slice(0, 120)}); falling back to OpenAI ${fallbackModel}${
              options.tracker.isFallbackLockedForRun()
                ? " (switching rest of run to fallback)"
                : ""
            }.`
          );
          break;
        }

        throw err;
      }
    }
  } else if (primaryProvider === "gemini" && !hasGeminiApiKey()) {
    console.warn(
      `[ai] GEMINI_API_KEY missing; routing ${options.stage} directly to OpenAI fallback ${fallbackModel}.`
    );
  }

  // Fallback execution on OpenAI (AI_FALLBACK_MODEL, default gpt-6-luna)
  const fallbackProvider = getProviderKind(fallbackModel);
  const response = await callSingleChatCompletion({
    provider: fallbackProvider,
    model: fallbackModel,
    systemPrompt: options.systemPrompt,
    userPrompt: options.userPrompt,
    jsonSchema: options.jsonSchema,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty fallback LLM response in stage ${options.stage}`);
  }

  const parsedJson = extractJsonObject(content);
  const validated = options.schema.parse(parsedJson);

  const usage = extractUsageDetails(response.usage);
  options.tracker.record({
    stage: options.stage,
    provider: fallbackProvider,
    model: fallbackModel,
    isFallback: true,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    cachedTokens: usage.cachedTokens,
    reasoningTokens: usage.reasoningTokens,
  });

  return validated;
}

/**
 * Generate 1536-dimensional embeddings for multiple texts in a SINGLE batched API call.
 * Kept on OpenAI `text-embedding-3-small` for pgvector space compatibility.
 */
export async function generateEmbeddingsBatch(options: {
  texts: string[];
  model: string;
  tracker: TokenUsageTracker;
}): Promise<number[][]> {
  if (options.texts.length === 0) return [];

  const provider = getProviderKind(options.model);
  const client = getClientForProvider(provider);
  const sanitized = options.texts.map(
    (t) => t.replace(/\s+/g, " ").trim().slice(0, 6000) || "zpráva"
  );

  const MAX_EMBED_BATCH = 200;
  const results: number[][] = [];

  for (let i = 0; i < sanitized.length; i += MAX_EMBED_BATCH) {
    const batch = sanitized.slice(i, i + MAX_EMBED_BATCH);
    const response = await client.embeddings.create({
      model: options.model,
      input: batch,
      dimensions: 1536,
    });

    const promptTokens = response.usage?.prompt_tokens ?? 0;
    options.tracker.record({
      stage: "embeddingC",
      provider,
      model: options.model,
      isFallback: false,
      promptTokens,
      completionTokens: 0,
    });

    const sorted = [...response.data].sort((a, b) => a.index - b.index);
    if (sorted.length !== batch.length) {
      throw new Error(
        `Embedding batch size mismatch: expected ${batch.length}, got ${sorted.length}`
      );
    }

    for (const item of sorted) {
      if (!item.embedding || item.embedding.length !== 1536) {
        throw new Error(
          `Invalid embedding length: expected 1536, got ${item.embedding?.length ?? 0}`
        );
      }
      results.push(item.embedding);
    }
  }

  return results;
}

export async function generateEmbedding(options: {
  text: string;
  model: string;
  tracker: TokenUsageTracker;
}): Promise<number[]> {
  const [vector] = await generateEmbeddingsBatch({
    texts: [options.text],
    model: options.model,
    tracker: options.tracker,
  });
  return vector;
}
