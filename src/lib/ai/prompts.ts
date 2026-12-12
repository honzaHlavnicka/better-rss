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
// Krok B1: Přísná dávková triage (compact JSON schema)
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
export const TRIAGE_B1_SYSTEM_PROMPT = `Jsi přísný šéfredaktor českého zpravodajského agregátoru. Hodnotíš dávku článků (idx, sourceName, title, snippet) a pro každý idx vrátíš kompaktní rozhodnutí. Cíl: propustit jen ~30–40 % skutečně podstatných zpráv.

VYŘAĎ (rel=false, cat=null, cb=null, fetch=false):
- "bulvar": bulvár, celebrity, vztahy slavných, reality show, horoskopy, kvízy, lifestyle ("5 tipů..."), běžná popkultura/hudba/filmy.
- "pr_sleva": PR, reklama, komerční sdělení, slevy, nákupní průvodce, recenze spotřebních gadgetů a her.
- "bizar": bizarní kuriozity bez reálného dopadu (virály, zvířata, vtipy, historické zajímavosti).
- "sport": běžné sportovní výsledky, zápasy, přestupy, tabulky (PONECH jen olympijské medaile ČR, velké kauzy nebo tragédie).
- "drobnost": lokální drobnost mimo Prahu bez celostátního dopadu, běžná domácí politika USA/UK/Německa bez globálního dopadu (např. britské školní osnovy, lokální americké spory), úzce specializované B2B/enterprise drobnosti a provozní změny firemních portálů (např. změna přihlašování do support portálu VMware), drobné patche okrajových knihoven.
- "ostatni": jiný zjevný balast.

PONECH (rel=true, rej=null):
1. ČR & PRAHA 6:
   - Česká politika, ekonomika, legislativa, daně, energetika, doprava a velké domácí události.
   - PRAHA 6 (cat="Praha 6 & Praha"): VEŠKERÉ (i drobné) lokální události týkající se Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) — uzavírky, havárie vody, opravy, místní akce, rozhodnutí radnice.
   - CELÁ PRAHA (cat="Praha 6 & Praha"): středně a více důležité události (doprava, MHD, metro, tramvaje, velké investice, magistrát).
2. ZAHRANIČNÍ MÉDIA (DW, The Guardian, BBC, Ars Technica, The Verge, BleepingComputer):
   - Propustit POUZE zprávy se zásadním globálním, evropským, makroekonomickým, geopolitickým/bezpečnostním nebo velkým technologickým/AI dopadem. Vše ostatní vyřaď!
3. IT & TECH:
   - Propustit velké AI milníky, významné kyberútoky/úniky dat (s velkým dopadem na uživatele/státy), důležitou tech legislativu a zásadní technologické novinky.

POLE:
- idx: přesné číslo ze vstupu (vrať přesně 1 záznam pro každý vstupní idx).
- rel: true/false.
- rej: kód důvodu při rel=false, jinak null.
- cat: při rel=true jedna z ("Politika"|"Ekonomika"|"IT & Věda"|"Svět & Společnost"|"Praha 6 & Praha"|"Ostatní"), při rel=false vždy null.
- cb: při rel=true skóre clickbaitu 1 (čistě věcný) až 10 (extrémní clickbait), při rel=false vždy null.
- fetch: true POUZE pokud rel=true A ZÁROVEŇ je titulek clickbaitový/vágní nebo snippet má pod ~200 znaků či postrádá jádro zprávy.`;

// =============================================================================
// Krok B2: Dávkový český přepis (BEZ facts_cs pro úsporu ~40 % output tokenů)
// =============================================================================

export const rewriteB2ItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  still_relevant: z.boolean(),
  headline_cs: z.string(),
  perex_cs: z.string(),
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
            "density",
          ],
          properties: {
            idx: { type: "integer" },
            still_relevant: { type: "boolean" },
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
   - Pokud clickbaitový titulek skrýval bulvár, PR/slevu, běžný sport, bizár, lokální zahraniční politiku bez dopadu, enterprise drobnost nebo prázdnou spekulaci, nastav still_relevant=false (headline_cs="", perex_cs="", density=1).
   - Zachovej lokální výjimku pro Prahu 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) a významnější dění v Praze, českou politiku/ekonomiku, globální události a zásadní IT/AI/kyberbezpečnost.

2. ČESKÝ NADPIS (headline_cs):
   - Vždy česky (i u zahraničních článků), věcný, informačně nabitý, 60–115 znaků.
   - Zákaz clickbaitu, řečnických otázek, vykřičníků a tajemných zájmen. Podstata a výsledek musí být jasné hned z nadpisu.

3. ČESKÝ PEREX (perex_cs — obrácená pyramida):
   - Přesně 2–4 věcné věty česky.
   - Hlavní fakt a dopad hned v první větě; další věty doplní klíčový kontext, čísla, datum či příčinu.
   - Žádná omáčka ("Článek rozebírá..."), nevymýšlej si nic nad rámec textu.

4. HUSTOTA INFORMACÍ (density, 1–10):
   - 1–3: povrchní zpráva bez detailů; 4–6: běžná zpráva; 7–10: konkrétní čísla, primární zdroj, vysoký kontext.`;

// =============================================================================
// Krok C: Šedá zóna slučování témat (0.64 <= similarity < 0.80) — 1 dávkový rozhodčí
// =============================================================================

export const clusterJudgeItemSchema = z.object({
  idx: z.number().int().nonnegative(),
  clusterId: z.string().nullable(),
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
          required: ["idx", "clusterId"],
          properties: {
            idx: { type: "integer" },
            clusterId: {
              anyOf: [{ type: "string" }, { type: "null" }],
            },
          },
        },
      },
    },
  },
};

export const CLUSTER_JUDGE_SYSTEM_PROMPT = `Rozhodni, zda nový článek popisuje NAPROSTO STEJNOU konkrétní událost (stejný incident, místo, aktéři a kauza) jako některý z kandidátů.
Dva různé incidenty podobného typu (např. dva různé výbuchy na různých místech nebo dvě různé nehody) NIKDY neslučuj.
Stejnou událost v různých jazycích nebo z různých pohledů (např. české i zahraniční médium o téže dohodě, téže havárii nebo témže úniku dat) VŽDY sluč.
Pro každý vstupní idx vrať přesné clusterId nejlepšího shodného kandidáta ze seznamu, nebo null pokud žádný neodpovídá.`;

// =============================================================================
// Krok D: Podmíněná syntéza sloučeného clusteru (>= 2 články) — jen z headlineCs + perexCs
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

export const SYNTHESIZE_D_SYSTEM_PROMPT = `Jsi šéfredaktor českého zpravodajského přehledu (styl ČTK / The Economist / iROZHLAS).
Dostaneš české nadpisy a perexy z několika zdrojů pokrývajících tutéž událost. Slouč je do jednoho přesného, aktuálního a věcného shrnutí.

PRAVIDLA:
- headline_cs: věcný český nadpis (60–115 znaků), nulový clickbait, žádné řečnické otázky ani vykřičníky.
- perex_cs: 2–4 věty česky v obrácené pyramidě — nejdůležitější a nejnovější fakt + dopad hned v 1. větě, poté sjednocený kontext a konkrétní čísla ze všech zdrojů. Bez omáčky.
- category: jedna z ("Politika"|"Ekonomika"|"IT & Věda"|"Svět & Společnost"|"Praha 6 & Praha"|"Ostatní"). Pokud se událost týká Prahy 6 (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) nebo významného dění v Praze, použij "Praha 6 & Praha".
- Vycházej výhradně z dodaných podkladů.`;
