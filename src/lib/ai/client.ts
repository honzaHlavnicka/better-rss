import OpenAI from "openai";
import type { ZodType, ZodTypeDef } from "zod";

export type PipelineStage =
  | "triageB1"
  | "rewriteB2"
  | "embeddingC"
  | "synthesizeD";

export interface StageTokenUsage {
  calls: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface JsonSchemaSpec {
  name: string;
  schema: Record<string, unknown>;
}

export class TokenUsageTracker {
  private readonly stages: Record<PipelineStage, StageTokenUsage> = {
    triageB1: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
    rewriteB2: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
    embeddingC: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
    synthesizeD: {
      calls: 0,
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
  };

  record(
    stage: PipelineStage,
    promptTokens: number,
    completionTokens: number,
    cachedTokens = 0
  ): void {
    const bucket = this.stages[stage];
    bucket.calls += 1;
    bucket.promptTokens += promptTokens;
    bucket.cachedTokens += cachedTokens;
    bucket.completionTokens += completionTokens;
    bucket.totalTokens += promptTokens + completionTokens;
  }

  getTotals() {
    const promptTokens =
      this.stages.triageB1.promptTokens +
      this.stages.rewriteB2.promptTokens +
      this.stages.synthesizeD.promptTokens;
    const cachedTokens =
      this.stages.triageB1.cachedTokens +
      this.stages.rewriteB2.cachedTokens +
      this.stages.synthesizeD.cachedTokens;
    const completionTokens =
      this.stages.triageB1.completionTokens +
      this.stages.rewriteB2.completionTokens +
      this.stages.synthesizeD.completionTokens;
    const embeddingTokens = this.stages.embeddingC.promptTokens;
    const apiCalls =
      this.stages.triageB1.calls +
      this.stages.rewriteB2.calls +
      this.stages.embeddingC.calls +
      this.stages.synthesizeD.calls;

    return {
      apiCalls,
      promptTokens,
      cachedTokens,
      completionTokens,
      embeddingTokens,
      grandTotalTokens: promptTokens + completionTokens + embeddingTokens,
      byStage: { ...this.stages },
    };
  }
}

export function getModelConfig() {
  return {
    triageModel: process.env.AI_TRIAGE_MODEL || "gpt-6-luna",
    embeddingModel: process.env.AI_EMBEDDING_MODEL || "text-embedding-3-small",
    rewriteModel: process.env.AI_REWRITE_MODEL || "gpt-6-luna",
  };
}

export function getProviderForModel(model: string): "Google Gemini" | "OpenAI" {
  const lower = model.toLowerCase();
  return lower.startsWith("gemini-") || lower.startsWith("models/gemini-")
    ? "Google Gemini"
    : "OpenAI";
}

interface ModelRatePer1M {
  input: number;
  cachedInput: number;
  output: number;
}

function getChatRate(model: string): ModelRatePer1M {
  const m = model.toLowerCase();
  if (m.includes("gpt-6-luna") || m.includes("luna")) {
    return { input: 0.1, cachedInput: 0.01, output: 0.5 };
  }
  if (m.includes("gpt-6.1-terra") || m.includes("terra")) {
    return { input: 1.0, cachedInput: 0.05, output: 5.0 };
  }
  if (m.includes("gemini-2.5-flash-lite")) {
    return { input: 0.1, cachedInput: 0.01, output: 0.4 };
  }
  if (m.includes("gemini-2.5-flash")) {
    return { input: 0.15, cachedInput: 0.015, output: 0.6 };
  }
  if (m.includes("gpt-4o-mini")) {
    return { input: 0.15, cachedInput: 0.075, output: 0.6 };
  }
  return { input: 0.15, cachedInput: 0.02, output: 0.6 };
}

function getEmbedRatePer1M(model: string): number {
  const m = model.toLowerCase();
  if (m.includes("text-embedding-3-small")) return 0.02;
  if (m.includes("text-embedding-3-large")) return 0.13;
  if (m.includes("gemini-embedding")) return 0.15;
  return 0.02;
}

export function estimateRunCostUsd(
  totals: ReturnType<TokenUsageTracker["getTotals"]>
): number {
  const { triageModel, rewriteModel, embeddingModel } = getModelConfig();
  const triageRate = getChatRate(triageModel);
  const rewriteRate = getChatRate(rewriteModel);
  const embedRate = getEmbedRatePer1M(embeddingModel);

  const calcStage = (stage: StageTokenUsage, rate: ModelRatePer1M) => {
    const uncachedInput = Math.max(0, stage.promptTokens - stage.cachedTokens);
    return (
      (uncachedInput / 1_000_000) * rate.input +
      (stage.cachedTokens / 1_000_000) * rate.cachedInput +
      (stage.completionTokens / 1_000_000) * rate.output
    );
  };

  const cost =
    calcStage(totals.byStage.triageB1, triageRate) +
    calcStage(totals.byStage.rewriteB2, triageRate) +
    calcStage(totals.byStage.synthesizeD, rewriteRate) +
    (totals.embeddingTokens / 1_000_000) * embedRate;

  return Math.round(cost * 1_000_000) / 1_000_000;
}

let cachedOpenAI: OpenAI | null = null;
let cachedGeminiOpenAI: OpenAI | null = null;

function isGeminiModel(model: string): boolean {
  const lower = model.toLowerCase();
  return lower.startsWith("gemini-") || lower.startsWith("models/gemini-");
}

function getClientForModel(model: string): OpenAI {
  if (isGeminiModel(model)) {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      throw new Error(
        `GEMINI_API_KEY is missing for Gemini model "${model}". Set it in .env.`
      );
    }
    if (!cachedGeminiOpenAI) {
      cachedGeminiOpenAI = new OpenAI({
        apiKey: geminiKey,
        baseURL:
          process.env.GEMINI_OPENAI_BASE_URL ||
          "https://generativelanguage.googleapis.com/v1beta/openai/",
      });
    }
    return cachedGeminiOpenAI;
  }

  if (!cachedOpenAI) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error(
        "OPENAI_API_KEY is missing. Set it in .env to run the AI pipeline."
      );
    }
    cachedOpenAI = new OpenAI({
      apiKey,
      baseURL: process.env.OPENAI_BASE_URL || undefined,
    });
  }
  return cachedOpenAI;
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

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function extractCachedTokens(
  usage: OpenAI.Completions.CompletionUsage | undefined
): number {
  if (!usage) return 0;
  const details = (
    usage as OpenAI.Completions.CompletionUsage & {
      prompt_tokens_details?: { cached_tokens?: number };
    }
  ).prompt_tokens_details;
  return details?.cached_tokens ?? 0;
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
  const client = getClientForModel(options.model);
  const tempField = supportsCustomTemperature(options.model)
    ? { temperature: 0.1 }
    : {};

  let response: OpenAI.Chat.Completions.ChatCompletion;

  if (options.jsonSchema) {
    try {
      response = await client.chat.completions.create({
        model: options.model,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: options.userPrompt },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: options.jsonSchema.name,
            strict: true,
            schema: options.jsonSchema.schema,
          },
        },
        ...tempField,
      });
    } catch (err) {
      // Fallback to json_object only if a custom/compatible provider rejects strict json_schema (HTTP 400)
      const status = (err as { status?: number })?.status;
      if (status !== 400) throw err;
      console.warn(
        `[ai] Provider rejected json_schema in ${options.stage}, falling back to json_object.`
      );
      response = await client.chat.completions.create({
        model: options.model,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: options.userPrompt },
        ],
        response_format: { type: "json_object" },
        ...tempField,
      });
    }
  } else {
    response = await client.chat.completions.create({
      model: options.model,
      messages: [
        { role: "system", content: options.systemPrompt },
        { role: "user", content: options.userPrompt },
      ],
      response_format: { type: "json_object" },
      ...tempField,
    });
  }

  const usage = response.usage;
  if (usage) {
    options.tracker.record(
      options.stage,
      usage.prompt_tokens ?? 0,
      usage.completion_tokens ?? 0,
      extractCachedTokens(usage)
    );
  }

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty LLM response in stage ${options.stage}`);
  }

  const parsedJson = extractJsonObject(content);
  return options.schema.parse(parsedJson);
}

/**
 * Generate 1536-dimensional embeddings for multiple texts in a SINGLE batched API call.
 * Supports both OpenAI (`text-embedding-3-small`) and Google Gemini (`gemini-embedding-001` with dimensions: 1536).
 */
export async function generateEmbeddingsBatch(options: {
  texts: string[];
  model: string;
  tracker: TokenUsageTracker;
}): Promise<number[][]> {
  if (options.texts.length === 0) return [];

  const client = getClientForModel(options.model);
  const sanitized = options.texts.map((t) =>
    t.replace(/\s+/g, " ").trim().slice(0, 6000) || "zpráva"
  );

  // Batch up to 100 inputs per request (covers an entire pipeline run in 1 API call)
  const MAX_EMBED_BATCH = 100;
  const results: number[][] = [];

  for (let i = 0; i < sanitized.length; i += MAX_EMBED_BATCH) {
    const batch = sanitized.slice(i, i + MAX_EMBED_BATCH);
    const response = await client.embeddings.create({
      model: options.model,
      input: batch,
      dimensions: 1536,
    });

    const promptTokens = response.usage?.prompt_tokens ?? 0;
    options.tracker.record("embeddingC", promptTokens, 0, 0);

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
