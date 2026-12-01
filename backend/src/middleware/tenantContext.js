import mongoose from "mongoose";
import { StaffAssignment } from "../modules/staff/staffAssignment.model.js";
import { Branch } from "../modules/branches/branch.model.js";
import { getPermissionsForRole, ROLES } from "../modules/roles/roles.constants.js";
import { AppError } from "../utils/AppError.js";

/**
 * Resolves tenantId, restaurantId, branchId, role, and permissions strictly from the
 * authenticated user's StaffAssignment records in MongoDB — NEVER trusting client tenantId.
 */
export async function tenantContext(req, _res, next) {
  try {
    if (!req.user?.tenantId || !req.user?.userId) {
      throw new AppError("Authenticated user required before tenant context", 401, "UNAUTHENTICATED");
    }

    const requestedBranchId = req.headers["x-branch-id"] || req.query.branchId || null;

    const assignments = await StaffAssignment.find({
      tenantId: req.user.tenantId,
      userId: req.user.userId,
      isActive: true
    }).lean();

    if (!assignments.length) {
      throw new AppError("No active staff role assignment found for this account", 403, "NO_ASSIGNMENT");
    }

    const hasOrgWideRole = assignments.some(
      (a) => a.role === ROLES.OWNER || a.role === ROLES.ADMIN
    );

    let activeAssignment = null;

    if (requestedBranchId) {
      if (!mongoose.Types.ObjectId.isValid(requestedBranchId)) {
        throw new AppError("Invalid X-Branch-Id header", 400, "INVALID_BRANCH_ID");
      }
      activeAssignment = assignments.find(
        (a) => String(a.branchId) === String(requestedBranchId)
      );

      // Owners and Admins can switch to any active branch inside their own tenant
      if (!activeAssignment && hasOrgWideRole) {
        const branch = await Branch.findOne({
          _id: requestedBranchId,
          tenantId: req.user.tenantId,
          isActive: true
        }).lean();

        if (!branch) {
          throw new AppError("Branch not found in your organization", 403, "CROSS_TENANT_FORBIDDEN");
        }
        const topRole = assignments.find((a) => a.role === ROLES.OWNER) ? ROLES.OWNER : ROLES.ADMIN;
        activeAssignment = {
          tenantId: req.user.tenantId,
          restaurantId: branch.restaurantId,
          branchId: branch._id,
          userId: req.user.userId,
          role: topRole
        };
      }

      if (!activeAssignment) {
        throw new AppError("You do not have access to this branch", 403, "BRANCH_FORBIDDEN");
      }
    } else {
      activeAssignment = assignments.find((a) => a.isPrimary) || assignments[0];
    }

    req.tenantContext = {
      tenantId: String(activeAssignment.tenantId),
      restaurantId: String(activeAssignment.restaurantId),
      branchId: String(activeAssignment.branchId),
      userId: String(req.user.userId),
      role: activeAssignment.role,
      permissions: getPermissionsForRole(activeAssignment.role)
    };

    return next();
  } catch (err) {
    return next(err);
  }
}
