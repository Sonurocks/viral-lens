import { config } from "../config";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseRetryMs(text: string): number | null {
  const m = text.match(/"retryDelay":\s*"(\d+)s"/);
  return m ? Number(m[1]) * 1000 : null;
}

async function callGemini(path: string, body: unknown, attempt = 0): Promise<any> {
  const res = await fetch(`${BASE}/${path}?key=${config.gemini.apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if ((res.status === 429 || res.status === 503) && attempt < 6) {
    const text = await res.text();
    const waitMs = parseRetryMs(text) ?? Math.min(60000, 2000 * 2 ** attempt);
    await sleep(waitMs + 500);
    return callGemini(path, body, attempt + 1);
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini ${path} failed (${res.status}): ${text.slice(0, 500)}`);
  }
  return res.json();
}

export async function embedTexts(texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const model = `models/${config.gemini.embedModel}`;
  const out: Float32Array[] = [];

  const batchSize = 100;
  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize);
    const data = await callGemini(`${model}:batchEmbedContents`, {
      requests: slice.map((text) => ({
        model,
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
      })),
    });
    for (const e of data.embeddings) out.push(Float32Array.from(e.values));
  }
  return out;
}

export async function embedQuery(text: string): Promise<Float32Array> {
  const model = `models/${config.gemini.embedModel}`;
  const data = await callGemini(`${model}:embedContent`, {
    model,
    content: { parts: [{ text }] },
    taskType: "RETRIEVAL_QUERY",
  });
  return Float32Array.from(data.embedding.values);
}

export async function generateAnswer(system: string, user: string): Promise<string> {
  const data = await callGemini(`models/${config.gemini.chatModel}:generateContent`, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 1024 },
  });
  const text = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
  return text.trim();
}
