"use client";

import { useRef, useState } from "react";
import { api, type DocumentView } from "@/lib/api";

interface Props {
  documents: DocumentView[];
  onChanged: () => void;
}

function StatusBadge({ doc }: { doc: DocumentView }) {
  const map: Record<string, string> = {
    ready: "bg-green-100 text-green-700",
    processing: "bg-amber-100 text-amber-700",
    failed: "bg-red-100 text-red-700",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[doc.status] ?? "bg-slate-100 text-slate-600"}`}>
      {doc.status}
    </span>
  );
}

export default function DocumentsPanel({ documents, onChanged }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      await api.uploadDocument(file);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove(doc: DocumentView) {
    if (!confirm(`Delete "${doc.name}"? This removes the file and everything learned from it.`)) return;
    await api.deleteDocument(doc.id);
    onChanged();
  }

  const active = documents.filter((d) => d.isActive);
  const superseded = documents.filter((d) => !d.isActive);

  return (
    <aside className="flex w-80 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="border-b border-slate-200 p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Your documents</h2>
        <input ref={inputRef} type="file" accept="application/pdf" onChange={onFile} className="hidden" />
        <button
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="mt-3 w-full rounded-lg bg-brand py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {uploading ? "Uploading & indexing…" : "Upload a PDF"}
        </button>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {active.length === 0 && <p className="text-sm text-slate-400">No documents yet.</p>}

        <ul className="space-y-2">
          {active.map((doc) => (
            <li key={doc.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" title={doc.name}>{doc.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    v{doc.version} · {doc.pageCount} pages
                  </p>
                </div>
                <StatusBadge doc={doc} />
              </div>
              {doc.error && <p className="mt-1 text-xs text-red-600">{doc.error}</p>}
              <button
                onClick={() => remove(doc)}
                className="mt-2 text-xs text-slate-400 hover:text-red-600"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>

        {superseded.length > 0 && (
          <div className="mt-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">
              Older versions (not used for answers)
            </p>
            <ul className="space-y-1">
              {superseded.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between text-xs text-slate-400">
                  <span className="truncate">{doc.name} · v{doc.version}</span>
                  <button onClick={() => remove(doc)} className="hover:text-red-600">Delete</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
