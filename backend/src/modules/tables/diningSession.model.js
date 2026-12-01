import mongoose from "mongoose";

const diningSessionSchema = new mongoose.Schema(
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
    waiterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    guestName: { type: String, default: "Guest" },
    guestPhone: { type: String, default: "" },
    guestCount: { type: Number, default: 2, min: 1 },
    status: {
      type: String,
      enum: ["open", "billed", "closed"],
      default: "open",
      index: true
    },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const DiningSession =
  mongoose.models.DiningSession || mongoose.model("DiningSession", diningSessionSchema);
