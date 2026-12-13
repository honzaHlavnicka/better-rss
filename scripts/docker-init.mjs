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

    // Ensure singleton app_settings row (id = 1) exists
    await pool.query(
      `INSERT INTO app_settings (id, registration_enabled, user_refresh_cooldown_minutes)
       VALUES (1, false, 90)
       ON CONFLICT (id) DO NOTHING`
    );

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
          `INSERT INTO users (id, email, password_hash, role, is_suspended, can_manual_refresh, can_view_system)
           VALUES ($1, $2, $3, 'ADMIN', false, true, true)`,
          [userId, seedEmail, passwordHash]
        );
        await pool.query(
          "INSERT INTO user_lists (id, user_id, name) VALUES ($1, $2, $3)",
          [crypto.randomUUID(), userId, "Přečíst později"]
        );
        console.log(`[init] Seeded initial admin user: ${seedEmail}`);
      } else {
        await pool.query(
          `UPDATE users
           SET role = 'ADMIN', can_manual_refresh = true, can_view_system = true
           WHERE email = $1`,
          [seedEmail]
        );
        console.log(`[init] Admin user verified (ADMIN): ${seedEmail}`);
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
