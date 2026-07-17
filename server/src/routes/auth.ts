const express = require("express");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { auth } = require("../middleware/auth");
const { openDatabase } = require("../lib/database");
const {
  createSession,
  createUser,
  findUserByEmail,
  revokeSession,
  raise
} = require("../lib/store");
import type { NextFunction, Request, Response } from "express";
import type { LoginBody, RegisterBody, Session, User } from "../types";

const router = express.Router();

function signToken(userId: string, sessionId: string): string {
  // Issue a JWT that points to a server-side session record.
  return jwt.sign(
    { sub: userId, sid: sessionId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "12h" }
  );
}

function createAuthSession(userId: string): { token: string; session: Session } {
  // Let JWT define the expiry, then reuse its exp claim for the session row.
  const sessionId = crypto.randomUUID();
  const token = signToken(userId, sessionId);
  const decoded = jwt.decode(token);

  if (!decoded || typeof decoded.exp !== "number") {
    throw raise(500, "Failed to decode token expiry");
  }

  const expiresAt = new Date(decoded.exp * 1000).toISOString();
  const session = createSession(userId, expiresAt, sessionId);
  return { token, session };
}

function deriveDisplayName(email: string): string {
  const localPart = String(email).trim().split("@")[0] || "";
  return localPart || String(email).trim();
}

function authPayload(user: User, token: string, sessionId: string): { token: string; sessionId: string; user: User } {
  // Keep the response shape consistent for both register and login.
  return {
    token,
    sessionId,
    user: {
      id: user.id,
      name: user.name,
      email: user.email
    }
  };
}

router.post("/register", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = (req.body || {}) as RegisterBody;
    // Basic input validation before touching the database.
    if (!email || !String(email).trim() || !password) {
      throw raise(400, "Email and password are required");
    }

    // Prevent duplicate email accounts.
    if (findUserByEmail(email)) {
      throw raise(409, "Email already registered");
    }

    // Hash the password before storing it.
    const passwordHash = await bcrypt.hash(password, 12);
    const user = createUser({ name: deriveDisplayName(email), email, passwordHash });
    // Create a fresh session and return a signed token for it.
    const { token, session } = createAuthSession(user.id);

    return res.status(201).json(authPayload(user, token, session.id));
  } catch (error) {
    return next(error);
  }
});

router.post("/login", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = (req.body || {}) as LoginBody;
    // Login also starts with simple input validation.
    if (!email || !String(email).trim() || !password) {
      throw raise(400, "Email and password are required");
    }

    // Look up the account by email first.
    const user = findUserByEmail(email);
    if (!user) {
      throw raise(401, "Invalid credentials");
    }

    // Compare the submitted password with the stored hash.
    const db = openDatabase();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
    const valid = await bcrypt.compare(password, row.passwordHash);
    if (!valid) {
      throw raise(401, "Invalid credentials");
    }

    const { token, session } = createAuthSession(user.id);

    // Return the same payload shape as register.
    return res.json(authPayload(user, token, session.id));
  } catch (error) {
    return next(error);
  }
});

// Return the current signed-in user.
router.get("/me", auth, async (req: Request, res: Response) => {
  return res.json({ user: req.user });
});

// Revoke the current session so the token can no longer be used.
router.post("/logout", auth, async (req: Request, res: Response) => {
  revokeSession(req.session.id);
  return res.status(204).send();
});

module.exports = router;
