"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type DocumentView } from "@/lib/api";
import ChatPanel from "@/components/ChatPanel";
import DocumentsPanel from "@/components/DocumentsPanel";

export default function ChatPage() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentView[]>([]);
  const [ready, setReady] = useState(false);

  const loadDocuments = useCallback(() => {
    api.listDocuments().then((d) => setDocuments(d.documents)).catch(() => {});
  }, []);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setEmail(res.user.email);
        setReady(true);
        loadDocuments();
      })
      .catch(() => router.replace("/login"));
  }, [router, loadDocuments]);

  // A freshly uploaded document indexes server-side; poll briefly so its status
  // flips from "processing" to "ready" without a manual refresh.
  useEffect(() => {
    if (!documents.some((d) => d.status === "processing")) return;
    const timer = setInterval(loadDocuments, 2000);
    return () => clearInterval(timer);
  }, [documents, loadDocuments]);

  async function logout() {
    await api.logout();
    router.replace("/login");
  }

  if (!ready) {
    return <main className="flex min-h-screen items-center justify-center text-slate-400">Loading…</main>;
  }

  return (
    <main className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold">ViralLens</h1>
        <div className="flex items-center gap-4 text-sm text-slate-500">
          <span>{email}</span>
          <button onClick={logout} className="hover:text-brand">Sign out</button>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <DocumentsPanel documents={documents} onChanged={loadDocuments} />
        <ChatPanel />
      </div>
    </main>
  );
}
