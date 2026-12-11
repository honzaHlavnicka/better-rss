import { z } from "zod";
import { STORY_CATEGORIES } from "@/lib/constants";
import type { JsonSchemaSpec } from "./client";

export const REJECTION_CODES = [
  "sport",
  "bulvar",
  "bizar",
  "pr_sleva",
  "drobnost",
  "ostatni",
] as const;

export type RejectionCode = (typeof REJECTION_CODES)[number];

export const categorySchema = z.enum(STORY_CATEGORIES);
export const rejectionCodeSchema = z.enum(REJECTION_CODES);

// =============================================================================
// Krok B1: Dávková triage (compact JSON schema)
// =============================================================================

export const triageB1ItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  rel: z.boolean(),
  rej: rejectionCodeSchema.nullable(),
  cat: categorySchema.nullable(),
  cb: z
    .number()
    .min(1)
    .max(10)
    .transform((v) => Math.round(v))
    .nullable(),
  fetch: z.boolean(),
});

export const triageB1BatchSchema = z.object({
  items: z.array(triageB1ItemSchema),
});

export type TriageB1Item = z.infer<typeof triageB1ItemSchema>;
export type TriageB1BatchResult = z.infer<typeof triageB1BatchSchema>;

export const TRIAGE_B1_JSON_SCHEMA: JsonSchemaSpec = {
  name: "triage_b1_batch",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["items"],
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["idx", "rel", "rej", "cat", "cb", "fetch"],
          properties: {
            idx: { type: "integer" },
            rel: { type: "boolean" },
            rej: {
              anyOf: [
                { type: "string", enum: [...REJECTION_CODES] },
                { type: "null" },
              ],
            },
            cat: {
              anyOf: [
                { type: "string", enum: [...STORY_CATEGORIES] },
                { type: "null" },
              ],
            },
            cb: {
              anyOf: [
                { type: "integer", minimum: 1, maximum: 10 },
                { type: "null" },
              ],
            },
            fetch: { type: "boolean" },
          },
        },
      },
    },
  },
};

// 100% statický system prompt (bez proměnných/data) pro maximální hit-rate prefix cachingu
export const TRIAGE_B1_SYSTEM_PROMPT = `Jsi editor zpravodajského agregátoru. Hodnotíš dávku článků (idx, sourceName, title, snippet) a pro každý idx vrátíš kompaktní rozhodnutí.

VYŘAĎ (rel=false, cat=null, cb=null, fetch=false):
- "bulvar": bulvár, celebrity, vztahy slavných, reality show, horoskopy, kvízy, lifestyle ("5 tipů...").
- "pr_sleva": PR, reklama, komerční sdělení, slevy, nákupní průvodce.
- "bizar": bizarní kuriozity bez dopadu (virály, zvířata, vtipy).
- "sport": běžné sportovní výsledky, zápasy, přestupy, tabulky (PONECH jen olympijské medaile ČR, velké kauzy nebo tragédie).
- "drobnost": lokální drobnost mimo Prahu bez širšího dopadu.
- "ostatni": jiný zjevný balast.

PONECH (rel=true, rej=null):
1. Politika, ekonomika, makroekonomie, legislativa, daně, rozpočet, energetika, ekologie a klimatické dopady.
2. IT, technologie, kyberbezpečnost, věda, AI, vesmír, průmysl a infrastruktura.
3. Zásadní domácí a světové události ovlivňující větší počet lidí.
4. PRAHA 6 & PRAHA (cat="Praha 6 & Praha"):
   - JAKÁKOLIV událost týkající se Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) — i lokální drobnost (uzavírka, havárie vody, oprava, místní akce, rozhodnutí radnice).
   - Pro celou Prahu ponech středně a více důležité události (doprava, MHD, metro, tramvaje, velké investice, magistrát).

POLE:
- idx: přesné číslo ze vstupu (vrať přesně 1 záznam pro každý vstupní idx).
- rel: true/false.
- rej: kód důvodu při rel=false, jinak null.
- cat: při rel=true jedna z ("Politika"|"Ekonomika"|"IT & Věda"|"Svět & Společnost"|"Praha 6 & Praha"|"Ostatní"), při rel=false vždy null.
- cb: při rel=true skóre clickbaitu 1 (věcný) až 10 (extrémní clickbait), při rel=false vždy null.
- fetch: true POUZE pokud rel=true A ZÁROVEŇ je titulek clickbaitový/vágní nebo snippet má pod ~200 znaků či postrádá klíčová fakta.`;

// =============================================================================
// Krok B2: Dávkový český přepis + extrakce klíčových bodů
// =============================================================================

export const rewriteB2ItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  still_relevant: z.boolean(),
  headline_cs: z.string(),
  perex_cs: z.string(),
  facts_cs: z.string(),
  density: z
    .number()
    .min(1)
    .max(10)
    .transform((v) => Math.round(v)),
});

export const rewriteB2BatchSchema = z.object({
  items: z.array(rewriteB2ItemSchema),
});

export type RewriteB2Item = z.infer<typeof rewriteB2ItemSchema>;
export type RewriteB2BatchResult = z.infer<typeof rewriteB2BatchSchema>;

export const REWRITE_B2_JSON_SCHEMA: JsonSchemaSpec = {
  name: "rewrite_b2_batch",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["items"],
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "idx",
            "still_relevant",
            "headline_cs",
            "perex_cs",
            "facts_cs",
            "density",
          ],
          properties: {
            idx: { type: "integer" },
            still_relevant: { type: "boolean" },
            headline_cs: { type: "string" },
            perex_cs: { type: "string" },
            facts_cs: { type: "string" },
            density: { type: "integer", minimum: 1, maximum: 10 },
          },
        },
      },
    },
  },
};

// 100% statický system prompt pro Krok B2
export const REWRITE_B2_SYSTEM_PROMPT = `Jsi šéfredaktor seriózního českého zpravodajského přehledu (styl ČTK / The Economist / iROZHLAS). Zpracováváš dávku článků (mohou být česky i cizojazyčně) a pro každý idx vrátíš jednotný český výstup.

1. SEKUNDÁRNÍ KONTROLA (still_relevant):
   - Pokud se po přečtení textu ukáže, že clickbaitový titulek skrýval bulvár, PR/slevu, běžný sport, bizár bez dopadu nebo prázdnou spekulaci, nastav still_relevant=false (u neplatných nech headline_cs="", perex_cs="", facts_cs="", density=1).
   - Zachovej lokální výjimku pro Prahu 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) a významnější události v Praze, plus politiku, ekonomiku, IT, vědu, energetiku a ekologii.

2. ČESKÝ NADPIS (headline_cs):
   - Vždy česky (i u zahraničních článků), věcný, informačně nabitý, 60–115 znaků.
   - Zákaz clickbaitu, řečnických otázek, vykřičníků a tajemných zájmen ("Toto vás překvapí"). Čtenář musí hned z nadpisu pochopit podstatu a výsledek.

3. ČESKÝ PEREX (perex_cs — obrácená pyramida):
   - Přesně 2–4 věcné věty česky.
   - Hlavní fakt a dopad hned v první větě; další věty doplní klíčový kontext, čísla, datum či příčinu.
   - Žádná omáčka ("Článek rozebírá..."), nevymýšlej si nic nad rámec textu.

4. KLÍČOVÉ BODY (facts_cs):
   - Stručný heslovitý souhrn ověřitelných faktů česky (kdo, co, kdy, kde, čísla; max 3–5 krátkých odrážek oddělených středníkem nebo novým řádkem) pro pozdější syntézu více zdrojů.

5. HUSTOTA INFORMACÍ (density, 1–10):
   - 1–3: povrchní převzatá zpráva bez detailů; 4–6: běžná zpráva; 7–10: konkrétní čísla, primární zdroj, vysoký kontext.`;

// =============================================================================
// Krok D: Podmíněná syntéza sloučeného clusteru (>= 2 články)
// =============================================================================

export const synthesizeDSchema = z.object({
  headline_cs: z.string().min(5).max(240),
  perex_cs: z.string().min(20).max(1200),
  category: categorySchema,
});

export type SynthesizeDResult = z.infer<typeof synthesizeDSchema>;

export const SYNTHESIZE_D_JSON_SCHEMA: JsonSchemaSpec = {
  name: "synthesize_cluster_d",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["headline_cs", "perex_cs", "category"],
    properties: {
      headline_cs: { type: "string" },
      perex_cs: { type: "string" },
      category: { type: "string", enum: [...STORY_CATEGORIES] },
    },
  },
};

// 100% statický system prompt pro Krok D
export const SYNTHESIZE_D_SYSTEM_PROMPT = `Jsi šéfredaktor českého zpravodajského přehledu (styl ČTK / The Economist / iROZHLAS).
Dostaneš české nadpisy, perexy a klíčové body z několika zdrojů pokrývajících tutéž událost. Slouč je do jednoho přesného, aktuálního a věcného shrnutí.

PRAVIDLA:
- headline_cs: věcný český nadpis (60–115 znaků), nulový clickbait, žádné řečnické otázky ani vykřičníky.
- perex_cs: 2–4 věty česky v obrácené pyramidě — nejdůležitější a nejnovější fakt + dopad hned v 1. větě, poté sjednocený kontext a konkrétní čísla ze všech zdrojů. Bez omáčky.
- category: jedna z ("Politika"|"Ekonomika"|"IT & Věda"|"Svět & Společnost"|"Praha 6 & Praha"|"Ostatní"). Pokud se událost týká Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) nebo významného dění v Praze, použij "Praha 6 & Praha".
- Vycházej výhradně z dodaných podkladů.`;
