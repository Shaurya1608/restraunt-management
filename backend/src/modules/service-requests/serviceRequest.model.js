import mongoose from "mongoose";

const serviceRequestSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Branch",
      required: true,
      index: true
    },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
      required: true,
      index: true
    },
    waiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true
    },
    type: {
      type: String,
      enum: ["water", "napkins", "call_waiter", "request_bill", "cutlery", "other"],
      required: true
    },
    note: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "acknowledged", "resolved"],
      default: "pending",
      index: true
    },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

serviceRequestSchema.index({ tenantId: 1, branchId: 1, status: 1, createdAt: -1 });

export const ServiceRequest =
  mongoose.models.ServiceRequest || mongoose.model("ServiceRequest", serviceRequestSchema);
