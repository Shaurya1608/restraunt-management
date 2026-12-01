import express from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { nanoid } from "nanoid";
import { env } from "../../config/environment.js";
import { Tenant } from "../tenants/tenant.model.js";
import { Restaurant } from "../restaurants/restaurant.model.js";
import { Branch } from "../branches/branch.model.js";
import { User } from "../users/user.model.js";
import { RefreshSession } from "./session.model.js";
import { StaffAssignment } from "../staff/staffAssignment.model.js";
import { ROLES, getPermissionsForRole } from "../roles/roles.constants.js";
import { authenticate } from "../../middleware/authenticate.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { enqueueJob } from "../../jobs/queue.js";

const router = express.Router();

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/[a-z]/, "Password must include at least one lowercase letter")
  .regex(/[0-9]/, "Password must include at least one number");

const registerSchema = z.object({
  ownerName: z.string().min(2).max(80),
  email: z.string().email(),
  password: passwordSchema,
  restaurantName: z.string().min(2).max(100),
  branchName: z.string().min(2).max(80).default("Main Branch"),
  currency: z.string().default("INR"),
  currencySymbol: z.string().default("₹")
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema
});

const forgotPasswordSchema = z.object({
  email: z.string().email()
});

const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: passwordSchema
});

function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      tenantId: String(user.tenantId),
      email: user.email,
      name: user.name,
      tv: user.tokenVersion || 0
    },
    env.jwtSecret,
    { expiresIn: "15m" }
  );
}

async function issueAuthSession(res, req, user) {
  const accessToken = signAccessToken(user);
  const rawRefresh = crypto.randomBytes(40).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await RefreshSession.create({
    userId: user._id,
    tenantId: user.tenantId,
    tokenHash: hashToken(rawRefresh),
    userAgent: (req.headers["user-agent"] || "Browser Session").slice(0, 180),
    ipAddress: req.ip || "",
    expiresAt
  });

  const cookieBase = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.nodeEnv === "production"
  };

  res.cookie("access_token", accessToken, {
    ...cookieBase,
    maxAge: 15 * 60 * 1000
  });
  res.cookie("refresh_token", rawRefresh, {
    ...cookieBase,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  return accessToken;
}

function clearAuthCookies(res) {
  const cookieOpts = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.nodeEnv === "production"
  };
  res.clearCookie("access_token", cookieOpts);
  res.clearCookie("refresh_token", cookieOpts);
}

async function buildSessionPayload(user, preferredBranchId = null) {
  const assignments = await StaffAssignment.find({
    tenantId: user.tenantId,
    userId: user._id,
    isActive: true
  }).lean();

  if (!assignments.length) {
    throw new AppError("Account has no active role assignments", 403, "NO_ASSIGNMENT");
  }

  const isOrgWide = assignments.some(
    (a) => a.role === ROLES.OWNER || a.role === ROLES.ADMIN
  );

  const tenant = await Tenant.findById(user.tenantId).lean();
  const restaurant = await Restaurant.findOne({ tenantId: user.tenantId }).lean();

  let branches = [];
  if (isOrgWide) {
    branches = await Branch.find({ tenantId: user.tenantId, isActive: true }).lean();
  } else {
    const branchIds = assignments.map((a) => a.branchId);
    branches = await Branch.find({
      _id: { $in: branchIds },
      tenantId: user.tenantId,
      isActive: true
    }).lean();
  }

  const activeAssignment =
    (preferredBranchId &&
      assignments.find((a) => String(a.branchId) === String(preferredBranchId))) ||
    assignments.find((a) => a.isPrimary) ||
    assignments[0];

  const activeBranch =
    branches.find((b) => String(b._id) === String(preferredBranchId || activeAssignment.branchId)) ||
    branches[0];

  const role = activeAssignment.role;

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      mustChangePassword: Boolean(user.mustChangePassword),
      lastLoginAt: user.lastLoginAt
    },
    tenant: tenant ? { id: String(tenant._id), name: tenant.name, plan: tenant.plan } : null,
    restaurant: restaurant
      ? {
          id: String(restaurant._id),
          name: restaurant.name,
          slug: restaurant.slug,
          currency: restaurant.currency,
          currencySymbol: restaurant.currencySymbol,
          taxConfig: restaurant.taxConfig
        }
      : null,
    branches: branches.map((b) => ({
      id: String(b._id),
      name: b.name,
      code: b.code,
      zones: b.zones,
      kdsToken: b.kdsToken || null
    })),
    activeBranch: activeBranch
      ? {
          id: String(activeBranch._id),
          name: activeBranch.name,
          code: activeBranch.code,
          zones: activeBranch.zones,
          kdsToken: activeBranch.kdsToken || null
        }
      : null,
    role,
    permissions: getPermissionsForRole(role)
  };
}

const loginLimiter = rateLimit({
  keyPrefix: "auth-login",
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => `${req.ip}:${(req.body?.email || "").toLowerCase()}`
});

const registerLimiter = rateLimit({
  keyPrefix: "auth-register",
  windowMs: 60 * 60 * 1000,
  max: 10
});

router.post(
  "/register",
  registerLimiter,
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => {
    const { ownerName, email, password, restaurantName, branchName, currency, currencySymbol } =
      req.body;

    const existing = await User.findOne({ email: email.toLowerCase() }).lean();
    if (existing) {
      throw new AppError("An account with this email already exists", 409, "EMAIL_EXISTS");
    }

    const baseSlug = restaurantName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const uniqueSlug = `${baseSlug || "restaurant"}-${nanoid(5).toLowerCase()}`;

    const tenant = await Tenant.create({
      name: `${restaurantName} Group`,
      slug: `tenant-${uniqueSlug}`,
      plan: "pro"
    });

    const restaurant = await Restaurant.create({
      tenantId: tenant._id,
      name: restaurantName,
      slug: uniqueSlug,
      currency,
      currencySymbol
    });

    const branch = await Branch.create({
      tenantId: tenant._id,
      restaurantId: restaurant._id,
      name: branchName,
      code: "MAIN"
    });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      tenantId: tenant._id,
      name: ownerName,
      email: email.toLowerCase(),
      passwordHash,
      lastLoginAt: new Date()
    });

    await StaffAssignment.create({
      tenantId: tenant._id,
      restaurantId: restaurant._id,
      branchId: branch._id,
      userId: user._id,
      role: ROLES.OWNER,
      isPrimary: true
    });

    const token = await issueAuthSession(res, req, user);
    const session = await buildSessionPayload(user, branch._id);

    res.status(201).json({
      success: true,
      data: { token, ...session }
    });
  })
);

router.post(
  "/login",
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash");

    if (!user || !(await user.comparePassword(password))) {
      throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }
    if (!user.isActive) {
      throw new AppError(
        "Your staff account has been suspended. Contact your restaurant administrator.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = await issueAuthSession(res, req, user);
    const session = await buildSessionPayload(user);

    res.json({
      success: true,
      data: { token, ...session }
    });
  })
);

router.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const rawRefresh = req.cookies?.refresh_token;
    if (!rawRefresh) {
      throw new AppError("No refresh session cookie", 401, "NO_REFRESH_TOKEN");
    }

    const sessionRecord = await RefreshSession.findOne({
      tokenHash: hashToken(rawRefresh)
    });

    // Reuse detection: if an already-revoked refresh token is replayed, revoke all sessions for that user
    if (sessionRecord && sessionRecord.revokedAt) {
      await User.updateOne({ _id: sessionRecord.userId }, { $inc: { tokenVersion: 1 } });
      await RefreshSession.updateMany(
        { userId: sessionRecord.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      clearAuthCookies(res);
      throw new AppError("Refresh token reuse detected. All sessions revoked.", 401, "REFRESH_REUSE_DETECTED");
    }

    if (!sessionRecord || sessionRecord.expiresAt <= new Date()) {
      clearAuthCookies(res);
      throw new AppError("Refresh session expired or revoked", 401, "REFRESH_REVOKED");
    }

    const existing = sessionRecord;

    const user = await User.findOne({
      _id: existing.userId,
      tenantId: existing.tenantId,
      isActive: true
    });
    if (!user) {
      clearAuthCookies(res);
      throw new AppError("Account is inactive", 401, "ACCOUNT_INACTIVE");
    }

    existing.revokedAt = new Date();
    await existing.save();

    const token = await issueAuthSession(res, req, user);
    const session = await buildSessionPayload(user, req.headers["x-branch-id"] || null);

    res.json({
      success: true,
      data: { token, ...session }
    });
  })
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const rawRefresh = req.cookies?.refresh_token;
    if (rawRefresh) {
      await RefreshSession.updateOne(
        { tokenHash: hashToken(rawRefresh) },
        { $set: { revokedAt: new Date() } }
      );
    }
    clearAuthCookies(res);
    res.json({ success: true, data: { loggedOut: true } });
  })
);

router.post(
  "/logout-all",
  authenticate,
  asyncHandler(async (req, res) => {
    await User.updateOne({ _id: req.user.userId }, { $inc: { tokenVersion: 1 } });
    await RefreshSession.updateMany(
      { userId: req.user.userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    clearAuthCookies(res);
    res.json({ success: true, data: { revokedAll: true } });
  })
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findOne({
      _id: req.user.userId,
      tenantId: req.user.tenantId,
      isActive: true
    }).lean();
    if (!user) {
      throw new AppError("User account not found", 404, "USER_NOT_FOUND");
    }
    const preferredBranchId = req.headers["x-branch-id"] || null;
    const session = await buildSessionPayload(user, preferredBranchId);
    res.json({ success: true, data: session });
  })
);

router.get(
  "/socket-token",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.userId).select("tenantId email name tokenVersion").lean();
    const socketToken = signAccessToken(user);
    res.json({ success: true, data: { token: socketToken } });
  })
);

router.get(
  "/sessions",
  authenticate,
  asyncHandler(async (req, res) => {
    const sessions = await RefreshSession.find({
      userId: req.user.userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() }
    })
      .select("userAgent ipAddress createdAt expiresAt")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.json({ success: true, data: sessions });
  })
);

router.post(
  "/change-password",
  authenticate,
  validate({ body: changePasswordSchema }),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.userId).select("+passwordHash");
    if (!user || !(await user.comparePassword(req.body.currentPassword))) {
      throw new AppError("Current password is incorrect", 400, "INVALID_CURRENT_PASSWORD");
    }

    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.mustChangePassword = false;
    await user.save();

    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    const token = await issueAuthSession(res, req, user);
    res.json({ success: true, data: { passwordUpdated: true, token } });
  })
);

router.post(
  "/forgot-password",
  rateLimit({ keyPrefix: "auth-forgot", windowMs: 15 * 60 * 1000, max: 5 }),
  validate({ body: forgotPasswordSchema }),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email.toLowerCase(), isActive: true });
    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      user.passwordResetTokenHash = hashToken(rawToken);
      user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();

      const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
      await enqueueJob("notifications", "password-reset", {
        to: user.email,
        resetUrl
      });

      if (env.nodeEnv === "development") {
        console.log(`[Auth] Password reset link for ${user.email}: ${resetUrl}`);
      }
    }

    res.json({
      success: true,
      data: {
        message: "If an account exists for that email, reset instructions have been queued."
      }
    });
  })
);

router.post(
  "/reset-password",
  validate({ body: resetPasswordSchema }),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({
      passwordResetTokenHash: hashToken(req.body.token),
      passwordResetExpiresAt: { $gt: new Date() }
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");

    if (!user) {
      throw new AppError("Reset token is invalid or has expired", 400, "INVALID_RESET_TOKEN");
    }

    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.mustChangePassword = false;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    res.json({ success: true, data: { reset: true } });
  })
);

export default router;
