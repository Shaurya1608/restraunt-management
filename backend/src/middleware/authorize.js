import { AppError } from "../utils/AppError.js";

/**
 * Requires AT LEAST ONE of the listed permissions (or pass authorizeAll for AND semantics).
 * This allows endpoints like GET /orders to accept either "orders.view" (manager/owner)
 * OR "orders.assigned.view" (waiter), while service logic scopes results accordingly.
 */
export function authorize(...allowedPermissions) {
  return (req, _res, next) => {
    if (!req.tenantContext) {
      return next(new AppError("Tenant context not initialized", 403, "NO_TENANT_CONTEXT"));
    }
    const userPerms = req.tenantContext.permissions || [];
    const hasAccess = allowedPermissions.some((perm) => userPerms.includes(perm));
    if (!hasAccess) {
      return next(
        new AppError(
          `Insufficient permissions. Required one of: ${allowedPermissions.join(", ")}`,
          403,
          "FORBIDDEN"
        )
      );
    }
    return next();
  };
}
