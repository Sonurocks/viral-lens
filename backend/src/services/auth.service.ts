import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { db, type UserRow } from "../db";
import { newId } from "../lib/id";

export interface AuthUser {
  id: string;
  email: string;
}

export class AuthError extends Error {}

export async function signup(email: string, password: string): Promise<AuthUser> {
  const normalized = email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(normalized);
  if (existing) throw new AuthError("An account with this email already exists");

  const user: UserRow = {
    id: newId(),
    email: normalized,
    password: await bcrypt.hash(password, 10),
    created_at: Date.now(),
  };
  db.prepare("INSERT INTO users (id, email, password, created_at) VALUES (?, ?, ?, ?)").run(
    user.id,
    user.email,
    user.password,
    user.created_at,
  );
  return { id: user.id, email: user.email };
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const normalized = email.trim().toLowerCase();
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(normalized) as UserRow | undefined;
  if (!row || !(await bcrypt.compare(password, row.password))) {
    throw new AuthError("Invalid email or password");
  }
  return { id: row.id, email: row.email };
}

export function issueToken(user: AuthUser): string {
  return jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: "7d" });
}

export function verifyToken(token: string): AuthUser {
  const payload = jwt.verify(token, config.jwtSecret) as { sub: string; email: string };
  return { id: payload.sub, email: payload.email };
}
