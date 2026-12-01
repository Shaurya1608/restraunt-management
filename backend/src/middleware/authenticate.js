import jwt from "jsonwebtoken";
import { env } from "../config/environment.js";
import { User } from "../modules/users/user.model.js";
import { AppError } from "../utils/AppError.js";

export function extractToken(req) {
  if (req.cookies?.access_token) {
    return req.cookies.access_token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return null;
}

export async function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    return next(new AppError("Authentication required", 401, "UNAUTHENTICATED"));
  }
  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findOne({
      _id: decoded.sub,
      tenantId: decoded.tenantId,
      isActive: true
    })
      .select("tenantId email name tokenVersion isActive")
      .lean();

    if (!user) {
      return next(new AppError("Account is disabled or no longer exists", 401, "ACCOUNT_INACTIVE"));
    }

    if (typeof decoded.tv === "number" && user.tokenVersion !== decoded.tv) {
      return next(
        new AppError("Session was invalidated. Please sign in again.", 401, "SESSION_REVOKED")
      );
    }

    req.user = {
      userId: String(user._id),
      tenantId: String(user.tenantId),
      email: user.email,
      name: user.name
    };
    return next();
  } catch {
    return next(new AppError("Invalid or expired session token", 401, "INVALID_TOKEN"));
  }
}
