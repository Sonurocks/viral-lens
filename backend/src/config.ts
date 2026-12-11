import "dotenv/config";
import path from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

const dataDir = path.resolve(process.env.DATA_DIR ?? "./data");

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  jwtSecret: required("JWT_SECRET"),
  gemini: {
    apiKey: required("GEMINI_API_KEY"),
    embedModel: process.env.GEMINI_EMBED_MODEL ?? "text-embedding-004",
    chatModel: process.env.GEMINI_CHAT_MODEL ?? "gemini-2.0-flash",
  },
  dataDir,
  dbPath: path.join(dataDir, "viral-lens.db"),
  uploadsDir: path.join(dataDir, "uploads"),
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  // Retrieval knobs
  chunkSize: 1200,
  chunkOverlap: 200,
  topK: 6,
  // Below this cosine score we treat retrieval as "nothing relevant found".
  minScore: 0.55,
} as const;
