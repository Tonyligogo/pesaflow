import * as SQLite from "expo-sqlite";

import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";

import { getDatabaseEncryptionKey } from "./encryption";
import { seedCategories } from "./seed/categories";

import migrations from "../../drizzle/migrations";
import * as schema from "./schema";

export const DATABASE_NAME = "pesaflow.db";

interface ForeignKeyViolation {
  table: string;
  rowid: number | null;
  parent: string;
  fkid: number;
}

/**
 * Verify that the database contains no invalid
 * foreign key relationships.
 */
async function validateDatabaseIntegrity(
  sqlite: SQLite.SQLiteDatabase,
): Promise<void> {
  const violations = await sqlite.getAllAsync<ForeignKeyViolation>(
    "PRAGMA foreign_key_check;",
  );

  if (violations.length > 0) {
    if (__DEV__) {
      console.warn("[DB] Foreign key violations:", violations);
    }

    throw new Error(
      `Database integrity check failed: ${violations.length} foreign key violation(s)`,
    );
  }
}

/**
 * Initialize the encrypted database, apply migrations,
 * and prepare it for application usage.
 */
async function initializeDatabase() {
  const key = await getDatabaseEncryptionKey();

  // Validate the 256-bit hexadecimal encryption key.
  if (!/^[a-f0-9]{64}$/.test(key)) {
    throw new Error("Invalid database encryption key");
  }

  const sqlite = await SQLite.openDatabaseAsync(DATABASE_NAME);

  try {
    // Unlock the encrypted database.
    await sqlite.execAsync(`PRAGMA key = "x'${key}'";`);

    // Verify SQLCipher availability.
    const cipher = await sqlite.getFirstAsync<{
      cipher_version: string;
    }>("PRAGMA cipher_version;");

    if (!cipher?.cipher_version) {
      throw new Error("SQLCipher is not available");
    }

    // Verify that the database can be decrypted.
    await sqlite.getFirstAsync("SELECT count(*) FROM sqlite_master;");

    // Configure SQLite.
    await sqlite.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
    `);

    // Ensure the existing database is consistent.
    await validateDatabaseIntegrity(sqlite);

    // Initialize Drizzle ORM.
    const db = drizzle(sqlite, { schema });

    // Temporarily disable foreign key enforcement
    // to support migrations that reconstruct tables.
    // This must happen outside the migration transaction.
    await sqlite.execAsync("PRAGMA foreign_keys = OFF;");

    try {
      await migrate(db, migrations);
    } finally {
      // Always restore foreign key enforcement,
      // even when a migration fails.
      await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    }

    // Confirm foreign key enforcement is enabled.
    const foreignKeys = await sqlite.getFirstAsync<{
      foreign_keys: number;
    }>("PRAGMA foreign_keys;");

    if (foreignKeys?.foreign_keys !== 1) {
      throw new Error("Failed to enable foreign key enforcement");
    }

    // Verify that migrations preserved database integrity.
    await validateDatabaseIntegrity(sqlite);

    // Seed default application data.
    await seedCategories(db);

    if (__DEV__) {
      console.log("[DB] Initialization completed");
    }

    return {
      sqlite,
      db,
      cipherVersion: cipher.cipher_version,
    };
  } catch (error) {
    // Release the connection without masking
    // the original initialization error.
    try {
      await sqlite.closeAsync();
    } catch {
      if (__DEV__) {
        console.warn("[DB] Failed to close database connection");
      }
    }

    throw error;
  }
}

export type Database = Awaited<ReturnType<typeof initializeDatabase>>;

export type DrizzleDatabase = Database["db"];

export type DatabaseReader = Pick<DrizzleDatabase, "select" | "selectDistinct">;

export type DatabaseWriter = DatabaseReader &
  Pick<DrizzleDatabase, "insert" | "update" | "delete">;

let databasePromise: Promise<Database> | undefined;

/**
 * Return the existing database instance or initialize
 * it once if it has not been initialized.
 */
export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = initializeDatabase().catch((error) => {
      databasePromise = undefined;
      throw error;
    });
  }

  return databasePromise;
}
