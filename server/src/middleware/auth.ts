const jwt = require("jsonwebtoken");
const { findSessionById, findUserById } = require("../lib/store");
import type { NextFunction, Request, Response } from "express";
import type { AuthTokenPayload } from "../types";

function auth(req: Request, res: Response, next: NextFunction) {
  // Read the Bearer token from the Authorization header.
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Missing token" });
  }

  try {
    // Verify the token signature and decode its payload.
    const payload = jwt.verify(token, process.env.JWT_SECRET) as AuthTokenPayload;
    // Check whether the session still exists and is not revoked.
    const session = findSessionById(payload.sid);
    if (!session || session.revokedAt) {
      return res.status(401).json({ message: "Session revoked" });
    }

    // Make sure the session has not expired.
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      return res.status(401).json({ message: "Session expired" });
    }

    // Load the user and attach both user and session to the request.
    const user = findUserById(payload.sub);
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    req.user = user;
    req.session = session;
    return next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

module.exports = { auth };
