import mongoose from "mongoose";
import { ROLES } from "../roles/roles.constants.js";

const staffAssignmentSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      index: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Branch",
      required: true,
      index: true
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: {
      type: String,
      enum: [
        ROLES.OWNER,
        ROLES.ADMIN,
        ROLES.MANAGER,
        ROLES.RECEPTION,
        ROLES.WAITER,
        ROLES.KITCHEN
      ],
      required: true
    },
    isPrimary: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

staffAssignmentSchema.index({ tenantId: 1, branchId: 1, userId: 1 }, { unique: true });

export const StaffAssignment =
  mongoose.models.StaffAssignment || mongoose.model("StaffAssignment", staffAssignmentSchema);
