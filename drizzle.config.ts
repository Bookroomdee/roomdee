import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv"; // 1. เพิ่มตัวนี้เข้ามา

// 2. สั่งให้โหลดค่าจากไฟล์ .env.local มาเก็บไว้ในเครื่อง
dotenv.config({ path: ".env.local" });

export default defineConfig({
  schema: "./src/shared/db/schema",
  out: "./src/shared/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    host: process.env.DB_HOST!,
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER!,
    password: process.env.DB_PASSWORD!,
    database: process.env.DB_NAME!,
    ssl: "require",
  },
});
