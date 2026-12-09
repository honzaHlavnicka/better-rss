import { Pool } from "pg";

/**
 * Idempotentní skript pro naplnění ukázkových redakčních dat (bez nutnosti LLM API klíčů),
 * aby šlo okamžitě otestovat vzhled, filtrování rubrik, seznamy, čtení i Skrytou složku.
 *
 * Použití uvnitř kontejneru:
 *   node scripts/seed-demo.mjs
 * Pro vymazání ukázkových dat:
 *   node scripts/seed-demo.mjs --clean
 */

const DEMO_PREFIX = "demo-";

function fakeUnitVector(seed) {
  const arr = new Array(1536);
  let normSq = 0;
  for (let i = 0; i < 1536; i++) {
    const v = Math.sin(seed * 97 + i * 0.37);
    arr[i] = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq) || 1;
  return `[${arr.map((v) => (v / norm).toFixed(6)).join(",")}]`;
}

const DEMO_STORIES = [
  {
    id: `${DEMO_PREFIX}cluster-praha6`,
    headlineCs:
      "Praha 6 zahájí v pondělí rekonstrukci vodovodu v ulici Jugoslávských partyzánů v Dejvicích",
    perexCs:
      "Od pondělního rána bude částečně omezen provoz v úseku mezi Vítězným náměstím a Zelenou kvůli výměně havarijního vodovodního řadu. Práce potrvají dva týdny, autobusové linky 107 a 147 pojedou po vyznačené objížďce a bez přerušení dodávek pitné vody.",
    category: "Praha 6 & Praha",
    minutesAgo: 22,
    articles: [
      {
        id: `${DEMO_PREFIX}art-p6-1`,
        sourceId: "mc-praha-6",
        sourceName: "MČ Praha 6",
        sourcePriority: 10,
        originalTitle:
          "Oznámení o dopravním omezení: oprava vodovodu v Dejvicích",
        url: "https://www.praha6.cz/aktuality/demo-oprava-vodovodu-dejvice",
        language: "cs",
        density: 9,
        best: true,
      },
      {
        id: `${DEMO_PREFIX}art-p6-2`,
        sourceId: "pid-info",
        sourceName: "PID — Doprava v Praze",
        sourcePriority: 9,
        originalTitle: "Dočasná úprava zastávek linek 107 a 147 v Dejvicích",
        url: "https://pid.cz/demo-uprava-zastavek-dejvice",
        language: "cs",
        density: 8,
        best: false,
      },
    ],
  },
  {
    id: `${DEMO_PREFIX}cluster-ekonomika`,
    headlineCs:
      "ČNB ponechala základní úrokovou sazbu na 3,5 %, inflace v listopadu zpomalila na 2,2 %",
    perexCs:
      "Bankovní rada České národní banky většinou hlasů rozhodla ponechat dvoutýdenní repo sazbu beze změny na 3,5 procenta. Guvernér uvedl, že jádrová inflace v sektoru služeb zůstává zvýšená, přestože celkový růst spotřebitelských cen zpomalil na 2,2 procenta.",
    category: "Ekonomika",
    minutesAgo: 68,
    articles: [
      {
        id: `${DEMO_PREFIX}art-eko-1`,
        sourceId: "irozhlas",
        sourceName: "iROZHLAS",
        sourcePriority: 10,
        originalTitle: "ČNB drží úrokové sazby na 3,5 procenta",
        url: "https://www.irozhlas.cz/demo-cnb-sazby",
        language: "cs",
        density: 9,
        best: true,
      },
      {
        id: `${DEMO_PREFIX}art-eko-2`,
        sourceId: "e15",
        sourceName: "E15",
        sourcePriority: 8,
        originalTitle:
          "Bankovní rada sazby nemění, koruna na rozhodnutí reagovala mírným posílením",
        url: "https://www.e15.cz/demo-cnb-koruna",
        language: "cs",
        density: 8,
        best: false,
      },
      {
        id: `${DEMO_PREFIX}art-eko-3`,
        sourceId: "seznam-zpravy",
        sourceName: "Seznam Zprávy",
        sourcePriority: 7,
        originalTitle:
          "Co rozhodnutí ČNB znamená pro hypotéky na začátku roku?",
        url: "https://www.seznamzpravy.cz/demo-cnb-hypoteky",
        language: "cs",
        density: 6,
        best: false,
      },
    ],
  },
  {
    id: `${DEMO_PREFIX}cluster-it`,
    headlineCs:
      "Evropská komise zveřejnila technické standardy pro povinné hlášení kritických zranitelností podle CRA",
    perexCs:
      "Nová metodika k nařízení Cyber Resilience Act stanovuje 24hodinovou lhůtu pro prvotní nahlášení aktivně zneužívaných chyb v komerčním softwaru a hardwaru agentuře ENISA. Povinnost začne platit od září příštího roku a nevztahuje se na nekomerční open-source projekty.",
    category: "IT & Věda",
    minutesAgo: 145,
    articles: [
      {
        id: `${DEMO_PREFIX}art-it-1`,
        sourceId: "root-cz",
        sourceName: "Root.cz",
        sourcePriority: 8,
        originalTitle: "Cyber Resilience Act: ENISA a nové lhůty hlášení CVE",
        url: "https://www.root.cz/demo-cra-enisa",
        language: "cs",
        density: 9,
        best: true,
      },
      {
        id: `${DEMO_PREFIX}art-it-2`,
        sourceId: "ars-technica",
        sourceName: "Ars Technica",
        sourcePriority: 9,
        originalTitle:
          "EU publishes Cyber Resilience Act vulnerability reporting rules",
        url: "https://arstechnica.com/demo-eu-cra-rules",
        language: "en",
        density: 8,
        best: false,
      },
    ],
  },
  {
    id: `${DEMO_PREFIX}cluster-politika`,
    headlineCs:
      "Sněmovna schválila novelu energetického zákona, která zjednodušuje sdílení elektřiny v bytových domech",
    perexCs:
      "Poslanci ve třetím čtení schválili úpravu energetického zákona rozšiřující komunitní energetiku a zkracující lhůty pro připojení bateriových úložišť. Norma nyní míří do Senátu a podle ministerstva průmyslu by měla nabýt účinnosti od poloviny příštího roku.",
    category: "Politika",
    minutesAgo: 210,
    articles: [
      {
        id: `${DEMO_PREFIX}art-pol-1`,
        sourceId: "ct24",
        sourceName: "ČT24",
        sourcePriority: 10,
        originalTitle:
          "Poslanci schválili novelu energetického zákona pro sdílení elektřiny",
        url: "https://ct24.ceskatelevize.cz/demo-energeticky-zakon",
        language: "cs",
        density: 9,
        best: true,
      },
      {
        id: `${DEMO_PREFIX}art-pol-2`,
        sourceId: "lupa-cz",
        sourceName: "Lupa.cz",
        sourcePriority: 8,
        originalTitle: "Sdílení elektřiny a chytré elektroměry: co mění novela",
        url: "https://www.lupa.cz/demo-sdileni-elektriny",
        language: "cs",
        density: 7,
        best: false,
      },
    ],
  },
  {
    id: `${DEMO_PREFIX}cluster-svet`,
    headlineCs:
      "Německo a Polsko podepsaly dohodu o modernizaci přeshraniční železnice mezi Berlínem a Varšavou",
    perexCs:
      "Oba státy investují v příštích šesti letech 1,8 miliardy eur do zvýšení traťové rychlosti na 200 km/h a nasazení systému ETCS. Cesta vlakem mezi metropolemi se má zkrátit o více než hodinu a ulevit nákladní silniční dopravě.",
    category: "Svět & Společnost",
    minutesAgo: 320,
    articles: [
      {
        id: `${DEMO_PREFIX}art-svet-1`,
        sourceId: "bbc-world",
        sourceName: "BBC News",
        sourcePriority: 9,
        originalTitle:
          "Germany and Poland agree €1.8bn Berlin-Warsaw rail upgrade",
        url: "https://www.bbc.com/news/demo-berlin-warsaw-rail",
        language: "en",
        density: 8,
        best: true,
      },
    ],
  },
];

const DEMO_JUNK = [
  {
    id: `${DEMO_PREFIX}junk-1`,
    sourceId: "seznam-zpravy",
    sourceName: "Seznam Zprávy",
    originalTitle:
      "Neuvěříte, co si známá herečka oblékla na večírek! Fanoušci v šoku",
    url: "https://www.seznamzpravy.cz/demo-bulvar-vecirek",
    language: "cs",
    rejectionReason: "Bulvár a celebrity bez společenského dopadu.",
    minutesAgo: 35,
  },
  {
    id: `${DEMO_PREFIX}junk-2`,
    sourceId: "seznam-zpravy",
    sourceName: "Seznam Zprávy",
    originalTitle:
      "5 triků, jak zhubnout do plavek bez cvičení — číslo 3 vás dostane",
    url: "https://www.seznamzpravy.cz/demo-clickbait-lifestyle",
    language: "cs",
    rejectionReason: "Lifestylový clickbait a PR obsah bez zpravodajské hodnoty.",
    minutesAgo: 95,
  },
  {
    id: `${DEMO_PREFIX}junk-3`,
    sourceId: "ct24",
    sourceName: "ČT24",
    originalTitle:
      "Hokejová extraliga: výsledky 28. kola a přehled střelců",
    url: "https://ct24.ceskatelevize.cz/demo-extraliga-vysledky",
    language: "cs",
    rejectionReason: "Běžné sportovní výsledky ligové soutěže.",
    minutesAgo: 180,
  },
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }

  const cleanOnly = process.argv.includes("--clean");
  const pool = new Pool({ connectionString });

  try {
    if (cleanOnly) {
      await pool.query("DELETE FROM articles WHERE id LIKE $1", [
        `${DEMO_PREFIX}%`,
      ]);
      await pool.query("DELETE FROM story_clusters WHERE id LIKE $1", [
        `${DEMO_PREFIX}%`,
      ]);
      console.log("[seed-demo] Ukázková data byla odstraněna.");
      return;
    }

    const now = Date.now();

    for (let i = 0; i < DEMO_STORIES.length; i++) {
      const story = DEMO_STORIES[i];
      const ts = new Date(now - story.minutesAgo * 60_000);
      const bestArt =
        story.articles.find((a) => a.best) ?? story.articles[0];

      await pool.query(
        `INSERT INTO story_clusters
          (id, headline_cs, perex_cs, category, embedding, best_article_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::vector, $6, $7, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          story.id,
          story.headlineCs,
          story.perexCs,
          story.category,
          fakeUnitVector(i + 1),
          bestArt.id,
          ts,
        ]
      );

      for (const art of story.articles) {
        await pool.query(
          `INSERT INTO articles
            (id, cluster_id, source_id, source_name, source_priority, original_title, url, language, status, extracted_facts, information_density_score, published_at, fetched_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PUBLISHED', $9, $10, $11, $11)
           ON CONFLICT (url) DO NOTHING`,
          [
            art.id,
            story.id,
            art.sourceId,
            art.sourceName,
            art.sourcePriority,
            art.originalTitle,
            art.url,
            art.language,
            story.perexCs,
            art.density,
            ts,
          ]
        );
      }
    }

    for (const junk of DEMO_JUNK) {
      const ts = new Date(now - junk.minutesAgo * 60_000);
      await pool.query(
        `INSERT INTO articles
          (id, cluster_id, source_id, source_name, source_priority, original_title, url, language, status, rejection_reason, published_at, fetched_at)
         VALUES ($1, NULL, $2, $3, 5, $4, $5, $6, 'HIDDEN_JUNK', $7, $8, $8)
         ON CONFLICT (url) DO NOTHING`,
        [
          junk.id,
          junk.sourceId,
          junk.sourceName,
          junk.originalTitle,
          junk.url,
          junk.language,
          junk.rejectionReason,
          ts,
        ]
      );
    }

    console.log(
      `[seed-demo] Vloženo ${DEMO_STORIES.length} ukázkových událostí a ${DEMO_JUNK.length} vyřazených článků.`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed-demo] Failed:", err);
  process.exit(1);
});
