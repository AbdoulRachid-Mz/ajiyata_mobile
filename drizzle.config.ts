import { defineConfig } from "drizzle-kit";
export default defineConfig({
  dialect: "sqlite",
  driver: "expo",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  // DB_FILE_NAME is a local SQLite file name (e.g. ajiya.db). No secret required.
  // Do NOT point this at a service-account JSON.
  dbCredentials: {
    url: process.env.DB_FILE_NAME || "ajiya.db",
  },
});
