import { Router, type Response } from "express";
import { z } from "zod";
import { config } from "../config";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { AuthError, issueToken, login, signup } from "../services/auth.service";

export const authRouter = Router();

const credentials = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

function setCookie(res: Response, token: string) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSecure ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

authRouter.post("/signup", asyncHandler(async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }
  try {
    const user = await signup(parsed.data.email, parsed.data.password);
    setCookie(res, issueToken(user));
    res.status(201).json({ user });
  } catch (err) {
    if (err instanceof AuthError) res.status(409).json({ error: err.message });
    else throw err;
  }
}));

authRouter.post("/login", asyncHandler(async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }
  try {
    const user = await login(parsed.data.email, parsed.data.password);
    setCookie(res, issueToken(user));
    res.json({ user });
  } catch (err) {
    if (err instanceof AuthError) res.status(401).json({ error: err.message });
    else throw err;
  }
}));

authRouter.post("/logout", (_req, res) => {
  res.clearCookie("token");
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});
