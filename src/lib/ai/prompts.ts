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

// 100% statický řetězec vytvořený při startu modulu (zachovává prefix caching, nerozejde se s STORY_CATEGORIES)
const CATEGORIES_ENUM_TEXT = STORY_CATEGORIES.map((c) => `"${c}"`).join("|");

const clampScore1To10 = (v: number) => Math.min(10, Math.max(1, Math.round(v)));

// =============================================================================
// Krok B1: Přísná dávková triage (compact JSON schema)
// =============================================================================

export const triageB1ItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  rel: z.boolean(),
  rej: rejectionCodeSchema.nullable().catch(null),
  cat: categorySchema.nullable().catch(null),
  cb: z
    .number()
    .transform(clampScore1To10)
    .nullable()
    .catch(null),
  fetch: z.boolean().catch(false),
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

// 100% statický system prompt (bez dynamických dat/času) pro maximální hit-rate prefix cachingu
export const TRIAGE_B1_SYSTEM_PROMPT = `Klasifikuj dávku zpravodajských článků (idx, sourceName, title, snippet) pro český zpravodajský přehled a pro každý idx vrať kompaktní JSON rozhodnutí.

PRIORITA PŘI SPORNÝCH PŘÍPADECH:
- Praha 6 přebíjí vše kromě PR/reklamy (vždy ponech).
- U zahraničních a ostatních zpráv v pochybnostech vyřaď (rel=false).

VYŘAĎ (rel=false, cat=null, cb=null, fetch=false):
- "bulvar": bulvár, celebrity, vztahy slavných, reality show, horoskopy, kvízy, lifestyle ("5 tipů..."), běžná popkultura/hudba/filmy.
- "pr_sleva": PR, reklama, komerční sdělení, slevy, nákupní průvodce, recenze spotřebních gadgetů a her.
- "bizar": bizarní kuriozity bez reálného dopadu (virály, zvířata, vtipy, historické zajímavosti).
- "sport": běžné sportovní výsledky, zápasy, přestupy, tabulky (PONECH jen olympijské medaile ČR, velké kauzy nebo tragédie).
- "drobnost": regionální drobnost mimo Prahu bez celostátního dopadu (obecní rozpočet, lokální MHD v jiném městě), běžná domácí politika USA/UK/Německa bez globálního dopadu (britské školní osnovy, lokální americké spory), úzce specializované B2B/enterprise drobnosti a provozní změny firemních portálů (změna přihlašování do VMware support portálu), drobné patche okrajových knihoven.
- "ostatni": jiný zjevný balast.

PONECH (rel=true, rej=null):
1. ČR, EKOLOGIE & PRAHA:
   - Česká politika, ekonomika, legislativa, daně, energetika, doprava, ekologie/klimatické dopady a velké domácí události.
   - PRAHA 6 (cat="Praha 6 & Praha"): VEŠKERÉ (i drobné) lokální události týkající se Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) — uzavírky, havárie vody, opravy, místní akce, rozhodnutí radnice.
   - CELÁ PRAHA (cat="Praha 6 & Praha"): události s dopadem na tisíce lidí, MHD/metro/tramvaje/dopravu, ceny, velké investice nebo rozhodnutí magistrátu.
2. ZAHRANIČNÍ MÉDIA (DW, The Guardian, BBC, Ars Technica, The Verge, BleepingComputer):
   - Propustit POUZE zprávy se zásadním globálním, evropským, makroekonomickým, geopolitickým/bezpečnostním, klimatickým/ekologickým nebo velkým technologickým/AI dopadem. Vše ostatní vyřaď.
3. IT, VĚDA & KYBERBEZPEČNOST:
   - Velké AI a vědecké milníky, významné kyberútoky/úniky dat (s velkým dopadem na uživatele/státy), důležitá tech legislativa a zásadní technologické novinky.

PŘÍKLADY ROZHODOVÁNÍ:
- "Pardubice od března upraví jízdní řád tří autobusových linek" -> rel=false, rej="drobnost" (regionální drobnost mimo Prahu)
- "Broadcom mění způsob přihlašování do zákaznického portálu VMware" -> rel=false, rej="drobnost" (úzká B2B/enterprise drobnost)
- "V Dejvicích prasklo vodovodní potrubí, bez vody je šest ulic" -> rel=true, cat="Praha 6 & Praha" (Praha 6 má vždy přednost)
- "Rozsáhlý únik dat z platební brány zasáhl miliony uživatelů v EU" -> rel=true, cat="IT & Věda" (velký bezpečnostní dopad)
- "Sucho a rekordní teploty letos sníží úrodu obilovin ve střední Evropě" -> rel=true, cat="Ekonomika" (významný klimatický/ekonomický dopad)

POLE:
- idx: přesné číslo ze vstupu (vrať přesně 1 záznam pro každý vstupní idx).
- rel: true/false.
- rej: kód důvodu při rel=false, jinak null.
- cat: při rel=true jedna z (${CATEGORIES_ENUM_TEXT}), při rel=false vždy null.
- cb: při rel=true skóre clickbaitu 1 (čistě věcný) až 10 (extrémní clickbait), při rel=false vždy null.
- fetch: true POUZE pokud rel=true A ZÁROVEŇ je titulek clickbaitový/vágní nebo snippet má pod ~200 znaků či postrádá jádro zprávy.`;

// =============================================================================
// Krok B2: Dávkový český přepis (BEZ facts_cs pro úsporu ~40 % output tokenů, s korekcí cat)
// =============================================================================

export const rewriteB2ItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  still_relevant: z.boolean(),
  cat: categorySchema.nullable().catch(null),
  headline_cs: z.string().catch(""),
  perex_cs: z.string().catch(""),
  density: z
    .number()
    .transform(clampScore1To10)
    .catch(5),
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
            "cat",
            "headline_cs",
            "perex_cs",
            "density",
          ],
          properties: {
            idx: { type: "integer" },
            still_relevant: { type: "boolean" },
            cat: {
              anyOf: [
                { type: "string", enum: [...STORY_CATEGORIES] },
                { type: "null" },
              ],
            },
            headline_cs: { type: "string" },
            perex_cs: { type: "string" },
            density: { type: "integer", minimum: 1, maximum: 10 },
          },
        },
      },
    },
  },
};

// 100% statický system prompt pro Krok B2
export const REWRITE_B2_SYSTEM_PROMPT = `Jsi šéfredaktor seriózního českého zpravodajského přehledu (styl ČTK / The Economist / iROZHLAS). Zpracováváš dávku článků (česky i cizojazyčně) a pro každý idx vrátíš jednotný český výstup.

1. SEKUNDÁRNÍ KONTROLA (still_relevant):
   - Pokud clickbaitový titulek skrýval bulvár, PR/slevu, běžný sport, bizár, lokální zahraniční politiku bez dopadu, enterprise drobnost nebo prázdnou spekulaci, nastav still_relevant=false (cat=null, headline_cs="", perex_cs="", density=1).
   - Zachovej lokální výjimku pro Prahu 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) a významnější dění v Praze (dopad na tisíce lidí, MHD/doprava, ceny, magistrát), českou politiku/ekonomiku, ekologii a klima, globální události a zásadní IT/AI/kyberbezpečnost.

2. KATEGORIE (cat):
   - Při still_relevant=true vrať přesnou kategorii ze sady (${CATEGORIES_ENUM_TEXT}). Pokud až ze staženého textu vyplyne lepší kategorie než vstupní (např. text se týká Prahy 6/Prahy nebo ekonomiky), oprav ji; jinak zachovej vstupní. Při still_relevant=false vrať null.

3. ČESKÝ NADPIS (headline_cs):
   - Vždy česky (i u zahraničních článků), stručný, věcný a informačně nabitý, max. ~110 znaků (krátký jasný nadpis zbytečně nenatahuj vatou).
   - Zákaz clickbaitu, řečnických otázek, vykřičníků a tajemných zájmen. Podstata a výsledek musí být jasné hned z nadpisu.

4. ČESKÝ PEREX (perex_cs — obrácená pyramida):
   - Přesně 2–4 věcné věty česky.
   - Hlavní fakt a dopad hned v první větě; další věty doplní klíčový kontext, čísla, datum či příčinu.
   - Žádná omáčka ("Článek rozebírá..."), nevymýšlej si nic nad rámec textu.

5. HUSTOTA INFORMACÍ (density, 1–10):
   - 1–3: povrchní zpráva bez detailů; 4–6: běžná zpráva; 7–10: konkrétní čísla, primární zdroj, vysoký kontext.`;

// =============================================================================
// Krok C: Šedá zóna slučování témat (0.64 <= similarity < 0.80) — 1 dávkový rozhodčí
// =============================================================================

export const clusterJudgeItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  matchId: z
    .union([z.number(), z.string(), z.null()])
    .transform((v) => {
      if (v === null) return null;
      const n = typeof v === "number" ? v : Number(v.trim());
      return Number.isInteger(n) && n >= 1 ? n : null;
    })
    .catch(null),
});

export const clusterJudgeBatchSchema = z.object({
  items: z.array(clusterJudgeItemSchema),
});

export type ClusterJudgeItem = z.infer<typeof clusterJudgeItemSchema>;
export type ClusterJudgeBatchResult = z.infer<typeof clusterJudgeBatchSchema>;

export const CLUSTER_JUDGE_JSON_SCHEMA: JsonSchemaSpec = {
  name: "cluster_judge_batch",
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
          required: ["idx", "matchId"],
          properties: {
            idx: { type: "integer" },
            matchId: {
              anyOf: [{ type: "integer", minimum: 1 }, { type: "null" }],
            },
          },
        },
      },
    },
  },
};

export const CLUSTER_JUDGE_SYSTEM_PROMPT = `Rozhodni, zda nový článek popisuje NAPROSTO STEJNOU konkrétní událost (stejný incident, místo, aktéři a kauza) jako některý z očíslovaných kandidátů (id: 1, 2, 3...).
- Dva různé incidenty podobného typu (např. dva různé výbuchy na různých místech nebo dvě různé nehody) NIKDY neslučuj.
- POZOR NA OPAKOVANÉ UDÁLOSTI V RŮZNÉ DNY: Pokud se jedná o samostatnou opakující se událost na stejném místě v jiný den (např. dva různé noční dronové útoky na totéž město s odstupem několika dnů, dvě různé nehody na téže dálnici), NIKDY je neslučuj — vždy porovnej datum článku (publishedAt) a kandidáta (latestPublishedAt). Sloučit v jiný den smíš jen pokračování/vývoj téže kauzy nebo téhož incidentu.
- Stejnou událost v různých jazycích nebo z různých pohledů (např. české i zahraniční médium o téže dohodě, téže havárii nebo témže úniku dat) VŽDY sluč.
Pro každý vstupní idx vrať přesné číslo id (1, 2, 3...) nejlepšího shodného kandidáta ze seznamu v poli matchId, nebo null pokud žádný neodpovídá.`;

// =============================================================================
// Krok D: Podmíněná syntéza sloučeného clusteru (>= 2 články) — jen z headlineCs + perexCs
// =============================================================================

export const synthesizeDSchema = z.object({
  headline_cs: z.string().trim().min(5).max(240),
  perex_cs: z.string().trim().min(20).max(1200),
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

export const SYNTHESIZE_D_SYSTEM_PROMPT = `Jsi šéfredaktor českého zpravodajského přehledu (styl ČTK / The Economist / iROZHLAS).
Dostaneš české nadpisy a perexy z několika zdrojů pokrývajících tutéž událost. Slouč je do jednoho přesného, aktuálního a věcného shrnutí.

PRAVIDLA:
- headline_cs: stručný a věcný český nadpis (max. ~110 znaků, zbytečně nenatahuj vatou), nulový clickbait, žádné řečnické otázky ani vykřičníky.
- perex_cs: 2–4 věty česky v obrácené pyramidě — nejdůležitější a nejnovější fakt + dopad hned v 1. větě, poté sjednocený kontext a konkrétní čísla ze všech zdrojů. Bez omáčky.
- category: jedna z (${CATEGORIES_ENUM_TEXT}). Pokud se událost týká Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) nebo významného dění v Praze, použij "Praha 6 & Praha".
- Vycházej výhradně z dodaných podkladů.`;
