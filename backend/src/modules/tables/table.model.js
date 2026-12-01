import mongoose from "mongoose";

export const TABLE_STATUSES = [
  "Available",
  "Occupied",
  "Ordering",
  "Serving",
  "BillRequested",
  "PaymentPending",
  "Cleaning"
];

const tableSchema = new mongoose.Schema(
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
    tableNumber: { type: String, required: true, trim: true },
    zone: { type: String, default: "Main Hall", trim: true },
    capacity: { type: Number, default: 4, min: 1, max: 30 },
    status: {
      type: String,
      enum: TABLE_STATUSES,
      default: "Available",
      index: true
    },
    qrToken: { type: String, required: true, unique: true, index: true },
    assignedWaiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true
    },
    activeSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DiningSession",
      default: null
    },
    currentGuestCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

tableSchema.index({ tenantId: 1, branchId: 1, tableNumber: 1 }, { unique: true });

export const Table = mongoose.models.Table || mongoose.model("Table", tableSchema);
