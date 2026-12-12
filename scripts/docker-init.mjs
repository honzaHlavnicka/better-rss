import path from "node:path";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

async function waitForDb(pool, retries = 20) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (attempt === retries) throw err;
      console.log(`[init] Waiting for PostgreSQL (${attempt}/${retries})...`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = new Pool({ connectionString });
  try {
    await waitForDb(pool);

    console.log("[init] Ensuring pgvector extension...");
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");

    const db = drizzle(pool);
    const migrationsFolder = path.resolve(process.cwd(), "drizzle");
    console.log(`[init] Running Drizzle migrations from ${migrationsFolder}...`);
    await migrate(db, { migrationsFolder });
    console.log("[init] Database migrations up to date.");

    // Recover any pipeline_runs left stuck in RUNNING after an unclean restart
    const recovered = await pool.query(
      `UPDATE pipeline_runs
       SET status = 'FAILED',
           finished_at = NOW(),
           stage = 'Přerušeno',
           progress_text = 'Běh byl přerušen restartem serveru.',
           error_message = COALESCE(error_message, 'Běh byl přerušen restartem serveru.')
       WHERE status = 'RUNNING'`
    );
    if (recovered.rowCount && recovered.rowCount > 0) {
      console.log(`[init] Marked ${recovered.rowCount} stale RUNNING pipeline run(s) as FAILED.`);
    }

    // Idempotent initial admin user seed
    const seedEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const seedPassword = process.env.SEED_ADMIN_PASSWORD;

    if (seedEmail && seedPassword) {
      const existing = await pool.query(
        "SELECT id FROM users WHERE email = $1 LIMIT 1",
        [seedEmail]
      );
      if (existing.rowCount === 0) {
        const userId = crypto.randomUUID();
        const passwordHash = await bcrypt.hash(seedPassword, 12);
        await pool.query(
          "INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)",
          [userId, seedEmail, passwordHash]
        );
        await pool.query(
          "INSERT INTO user_lists (id, user_id, name) VALUES ($1, $2, $3)",
          [crypto.randomUUID(), userId, "Přečíst později"]
        );
        console.log(`[init] Seeded initial admin user: ${seedEmail}`);
      } else {
        console.log(`[init] Admin user already exists: ${seedEmail}`);
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[init] Startup initialization failed:", err);
  process.exit(1);
});
