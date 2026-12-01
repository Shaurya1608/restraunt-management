import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User } from "../users/user.model.js";
import { StaffAssignment } from "./staffAssignment.model.js";
import { RefreshSession } from "../auth/session.model.js";
import { Branch } from "../branches/branch.model.js";
import { ROLES } from "../roles/roles.constants.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

const router = express.Router();

router.use(authenticate, tenantContext);

const strongPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[0-9]/, "Include at least one number");

const createStaffSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().optional(),
  password: strongPassword,
  role: z.enum([ROLES.ADMIN, ROLES.MANAGER, ROLES.RECEPTION, ROLES.WAITER, ROLES.KITCHEN]),
  branchId: z.string().optional()
});

const updateAssignmentSchema = z.object({
  role: z
    .enum([ROLES.ADMIN, ROLES.MANAGER, ROLES.RECEPTION, ROLES.WAITER, ROLES.KITCHEN])
    .optional(),
  branchId: z.string().optional(),
  isActive: z.boolean().optional()
});

const adminResetPasswordSchema = z.object({
  newPassword: strongPassword
});

router.get(
  "/",
  authorize("staff.view", "staff.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const allBranches = req.query.scope === "all";
    const filter = { tenantId, ...(allBranches ? {} : { branchId }) };

    const assignments = await StaffAssignment.find(filter)
      .populate("userId", "name email phone isActive lastLoginAt mustChangePassword")
      .populate("branchId", "name code")
      .sort({ createdAt: -1 })
      .lean();

    const formatted = assignments
      .filter((a) => a.userId)
      .map((a) => ({
        assignmentId: String(a._id),
        userId: String(a.userId._id),
        name: a.userId.name,
        email: a.userId.email,
        phone: a.userId.phone,
        role: a.role,
        isActive: a.isActive && a.userId.isActive,
        lastLoginAt: a.userId.lastLoginAt,
        mustChangePassword: Boolean(a.userId.mustChangePassword),
        branch: a.branchId
          ? { id: String(a.branchId._id), name: a.branchId.name, code: a.branchId.code }
          : null
      }));

    res.json({ success: true, data: formatted });
  })
);

router.get(
  "/waiters",
  authorize("tables.view", "tables.manage", "staff.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const waiters = await StaffAssignment.find({
      tenantId,
      branchId,
      role: ROLES.WAITER,
      isActive: true
    })
      .populate("userId", "name email phone isActive")
      .lean();

    res.json({
      success: true,
      data: waiters
        .filter((w) => w.userId?.isActive)
        .map((w) => ({
          userId: String(w.userId._id),
          name: w.userId.name,
          email: w.userId.email
        }))
    });
  })
);

router.post(
  "/",
  authorize("staff.manage"),
  validate({ body: createStaffSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId: currentBranchId } = req.tenantContext;
    const targetBranchId = req.body.branchId || currentBranchId;

    const branch = await Branch.findOne({ _id: targetBranchId, tenantId }).lean();
    if (!branch) {
      throw new AppError("Target branch does not belong to your tenant", 403, "INVALID_BRANCH");
    }

    let user = await User.findOne({ email: req.body.email.toLowerCase() });
    if (user && String(user.tenantId) !== String(tenantId)) {
      throw new AppError("Email is already registered to another organization", 409, "EMAIL_TAKEN");
    }

    if (!user) {
      const passwordHash = await bcrypt.hash(req.body.password, 12);
      user = await User.create({
        tenantId,
        name: req.body.name,
        email: req.body.email.toLowerCase(),
        phone: req.body.phone || "",
        passwordHash,
        mustChangePassword: true
      });
    }

    const assignment = await StaffAssignment.findOneAndUpdate(
      { tenantId, branchId: targetBranchId, userId: user._id },
      {
        $set: {
          restaurantId,
          role: req.body.role,
          isActive: true
        }
      },
      { upsert: true, new: true }
    );

    emitToRooms(
      [rooms.tenant(tenantId), rooms.branch(targetBranchId)],
      SOCKET_EVENTS.STAFF_UPDATED,
      { action: "created", userId: String(user._id) }
    );

    res.status(201).json({
      success: true,
      data: {
        assignmentId: String(assignment._id),
        userId: String(user._id),
        name: user.name,
        email: user.email,
        role: assignment.role,
        branchId: String(targetBranchId)
      }
    });
  })
);

router.patch(
  "/:assignmentId",
  authorize("staff.manage"),
  validate({ body: updateAssignmentSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, userId: actingUserId } = req.tenantContext;
    const existing = await StaffAssignment.findOne({ _id: req.params.assignmentId, tenantId });
    if (!existing) {
      throw new AppError("Staff assignment not found", 404, "NOT_FOUND");
    }

    if (existing.role === ROLES.OWNER) {
      throw new AppError("Owner role assignment cannot be modified here", 403, "OWNER_PROTECTED");
    }

    if (String(existing.userId) === String(actingUserId) && req.body.isActive === false) {
      throw new AppError("You cannot suspend your own active account", 400, "SELF_SUSPEND_BLOCKED");
    }

    if (req.body.branchId) {
      const branch = await Branch.findOne({ _id: req.body.branchId, tenantId }).lean();
      if (!branch) {
        throw new AppError("Target branch does not belong to your tenant", 403, "INVALID_BRANCH");
      }
      existing.branchId = branch._id;
    }

    if (req.body.role) {
      existing.role = req.body.role;
    }
    if (typeof req.body.isActive === "boolean") {
      existing.isActive = req.body.isActive;
    }
    await existing.save();

    if (typeof req.body.isActive === "boolean") {
      await User.updateOne(
        { _id: existing.userId, tenantId },
        { $set: { isActive: req.body.isActive }, $inc: { tokenVersion: 1 } }
      );
    } else if (req.body.role || req.body.branchId) {
      await User.updateOne({ _id: existing.userId, tenantId }, { $inc: { tokenVersion: 1 } });
    }

    if (req.body.isActive === false) {
      await RefreshSession.updateMany(
        { userId: existing.userId, tenantId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    emitToRooms(
      [rooms.tenant(tenantId), rooms.branch(existing.branchId)],
      SOCKET_EVENTS.STAFF_UPDATED,
      { action: "updated", assignmentId: String(existing._id) }
    );

    res.json({ success: true, data: existing });
  })
);

router.post(
  "/:assignmentId/reset-password",
  authorize("staff.manage"),
  validate({ body: adminResetPasswordSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId } = req.tenantContext;
    const assignment = await StaffAssignment.findOne({
      _id: req.params.assignmentId,
      tenantId
    }).lean();
    if (!assignment) {
      throw new AppError("Staff assignment not found", 404, "NOT_FOUND");
    }
    if (assignment.role === ROLES.OWNER && req.tenantContext.role !== ROLES.OWNER) {
      throw new AppError("Only an Owner can reset an Owner password", 403, "OWNER_PROTECTED");
    }

    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    await User.updateOne(
      { _id: assignment.userId, tenantId },
      {
        $set: { passwordHash, mustChangePassword: true },
        $inc: { tokenVersion: 1 }
      }
    );
    await RefreshSession.updateMany(
      { userId: assignment.userId, tenantId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    res.json({ success: true, data: { reset: true } });
  })
);

export default router;
