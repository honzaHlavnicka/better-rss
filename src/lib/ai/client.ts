import OpenAI from "openai";
import type { ZodType, ZodTypeDef } from "zod";

export type PipelineStage =
  | "triageB1"
  | "factsB2"
  | "embeddingC"
  | "rewriteD";

export interface StageTokenUsage {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export class TokenUsageTracker {
  private readonly stages: Record<PipelineStage, StageTokenUsage> = {
    triageB1: { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    factsB2: { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    embeddingC: {
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
    rewriteD: { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  };

  record(
    stage: PipelineStage,
    promptTokens: number,
    completionTokens: number
  ): void {
    const bucket = this.stages[stage];
    bucket.calls += 1;
    bucket.promptTokens += promptTokens;
    bucket.completionTokens += completionTokens;
    bucket.totalTokens += promptTokens + completionTokens;
  }

  getTotals() {
    const promptTokens =
      this.stages.triageB1.promptTokens +
      this.stages.factsB2.promptTokens +
      this.stages.rewriteD.promptTokens;
    const completionTokens =
      this.stages.triageB1.completionTokens +
      this.stages.factsB2.completionTokens +
      this.stages.rewriteD.completionTokens;
    const embeddingTokens = this.stages.embeddingC.promptTokens;

    return {
      promptTokens,
      completionTokens,
      embeddingTokens,
      grandTotalTokens: promptTokens + completionTokens + embeddingTokens,
      byStage: { ...this.stages },
    };
  }
}

export function getModelConfig() {
  return {
    triageModel: process.env.AI_TRIAGE_MODEL ?? "gpt-6-luna",
    embeddingModel: process.env.AI_EMBEDDING_MODEL ?? "text-embedding-3-small",
    rewriteModel: process.env.AI_REWRITE_MODEL ?? "gpt-6.1-terra",
  };
}

let cachedOpenAI: OpenAI | null = null;
let cachedGeminiOpenAI: OpenAI | null = null;

function getClientForModel(model: string): OpenAI {
  const isGemini = model.toLowerCase().startsWith("gemini-");
  if (isGemini && process.env.GEMINI_API_KEY) {
    if (!cachedGeminiOpenAI) {
      cachedGeminiOpenAI = new OpenAI({
        apiKey: process.env.GEMINI_API_KEY,
        baseURL:
          process.env.GEMINI_OPENAI_BASE_URL ??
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
  // Newer GPT-5/6/o-series models often enforce default temperature only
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

export async function generateStructuredJson<T>(options: {
  stage: Exclude<PipelineStage, "embeddingC">;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T, ZodTypeDef, unknown>;
  tracker: TokenUsageTracker;
}): Promise<T> {
  const client = getClientForModel(options.model);

  const response = await client.chat.completions.create({
    model: options.model,
    messages: [
      { role: "system", content: options.systemPrompt },
      { role: "user", content: options.userPrompt },
    ],
    response_format: { type: "json_object" },
    ...(supportsCustomTemperature(options.model) ? { temperature: 0.1 } : {}),
  });

  const usage = response.usage;
  if (usage) {
    options.tracker.record(
      options.stage,
      usage.prompt_tokens ?? 0,
      usage.completion_tokens ?? 0
    );
  }

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty LLM response in stage ${options.stage}`);
  }

  const parsedJson = extractJsonObject(content);
  return options.schema.parse(parsedJson);
}

export async function generateEmbedding(options: {
  text: string;
  model: string;
  tracker: TokenUsageTracker;
}): Promise<number[]> {
  const client = getClientForModel(options.model);
  const input = options.text.slice(0, 6000).trim();

  const response = await client.embeddings.create({
    model: options.model,
    input,
    dimensions: 1536,
  });

  const promptTokens = response.usage?.prompt_tokens ?? 0;
  options.tracker.record("embeddingC", promptTokens, 0);

  const vector = response.data[0]?.embedding;
  if (!vector || vector.length !== 1536) {
    throw new Error(
      `Invalid embedding length: expected 1536, got ${vector?.length ?? 0}`
    );
  }
  return vector;
}
