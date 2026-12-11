import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations into drizzle/; wrangler applies them (`pnpm db:migrate:local`).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
