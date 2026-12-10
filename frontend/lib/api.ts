const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface Citation {
  documentId: string;
  documentName: string;
  page: number;
  section: string | null;
  score: number;
  snippet: string;
}

export interface Answer {
  answer: string;
  citations: Citation[];
  grounded: boolean;
}

export interface DocumentView {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  pageCount: number;
  status: string;
  error: string | null;
  createdAt: number;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    credentials: "include",
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}

export const api = {
  signup: (email: string, password: string) =>
    request<{ user: { id: string; email: string } }>("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<{ user: { id: string; email: string } }>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),

  me: () => request<{ user: { id: string; email: string } }>("/auth/me"),

  listDocuments: () => request<{ documents: DocumentView[] }>("/documents"),

  uploadDocument: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ document: DocumentView }>("/documents", { method: "POST", body });
  },

  deleteDocument: (id: string) =>
    request<{ ok: true }>(`/documents/${id}`, { method: "DELETE" }),

  ask: (question: string) =>
    request<Answer>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
};
