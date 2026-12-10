"use client";

import { useRef, useState } from "react";
import { api, type Citation } from "@/lib/api";

interface Message {
  role: "user" | "assistant";
  text: string;
  citations?: Citation[];
  grounded?: boolean;
}

function Citations({ citations }: { citations: Citation[] }) {
  if (citations.length === 0) return null;
  return (
    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Sources</p>
      {citations.map((c, i) => (
        <div key={i} className="rounded-md bg-slate-50 p-2 text-xs">
          <p className="font-medium text-slate-700">
            [{i + 1}] {c.documentName} · page {c.page}
            {c.section ? ` · ${c.section}` : ""}
          </p>
          <p className="mt-1 text-slate-500">&ldquo;{c.snippet}&rdquo;</p>
        </div>
      ))}
    </div>
  );
}

export default function ChatPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;

    setMessages((m) => [...m, { role: "user", text: q }]);
    setQuestion("");
    setBusy(true);
    try {
      const res = await api.ask(q);
      setMessages((m) => [
        ...m,
        { role: "assistant", text: res.answer, citations: res.citations, grounded: res.grounded },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        { role: "assistant", text: err instanceof Error ? err.message : "Something went wrong" },
      ]);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight));
    }
  }

  return (
    <section className="flex flex-1 flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6">
        {messages.length === 0 && (
          <div className="mx-auto mt-20 max-w-md text-center text-slate-400">
            <p className="text-lg font-medium text-slate-500">Ask your documents anything</p>
            <p className="mt-2 text-sm">
              Upload a PDF on the left, then ask a question. Every answer shows exactly where it came from,
              and says &ldquo;I don&rsquo;t know&rdquo; when the answer isn&rsquo;t in your files.
            </p>
          </div>
        )}

        <div className="mx-auto max-w-2xl space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={
                  m.role === "user"
                    ? "max-w-[80%] rounded-2xl bg-brand px-4 py-2 text-sm text-white"
                    : "max-w-[85%] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm"
                }
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.role === "assistant" && m.citations && <Citations citations={m.citations} />}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-slate-400">Thinking…</p>}
        </div>
      </div>

      <form onSubmit={ask} className="border-t border-slate-200 bg-white p-4">
        <div className="mx-auto flex max-w-2xl gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about your documents…"
            className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            Ask
          </button>
        </div>
      </form>
    </section>
  );
}
