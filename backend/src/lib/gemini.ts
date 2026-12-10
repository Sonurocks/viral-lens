import { config } from "../config";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

async function callGemini(path: string, body: unknown): Promise<any> {
  const res = await fetch(`${BASE}/${path}?key=${config.gemini.apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini ${path} failed (${res.status}): ${text.slice(0, 500)}`);
  }
  return res.json();
}

// Embeds many texts. Gemini's batch endpoint keeps order, so results line up
// with the input array one-to-one.
export async function embedTexts(texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const model = `models/${config.gemini.embedModel}`;
  const out: Float32Array[] = [];

  // Batch in groups to stay well under request-size limits.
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
