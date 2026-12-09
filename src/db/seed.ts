import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

async function seed() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to run seed");
  }

  const email = (
    process.env.SEED_ADMIN_EMAIL ?? "admin@example.com"
  )
    .trim()
    .toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "admin12345";

  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });

  try {
    const existing = await db
      .select({ id: schema.users.id, email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);

    let userId: string;
    if (existing.length > 0) {
      userId = existing[0].id;
      console.log(`[seed] Admin user already exists: ${email}`);
    } else {
      const passwordHash = await bcrypt.hash(password, 12);
      const [created] = await db
        .insert(schema.users)
        .values({
          email,
          passwordHash,
        })
        .returning({ id: schema.users.id });
      userId = created.id;
      console.log(`[seed] Created admin user: ${email}`);

      // Create one default editorial reading list for convenience
      await db.insert(schema.userLists).values({
        userId,
        name: "Přečíst později",
      });
      console.log(`[seed] Created default list "Přečíst později"`);
    }
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error("[seed] Seed failed:", err);
  process.exit(1);
});
