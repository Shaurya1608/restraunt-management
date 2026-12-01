import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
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
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bill",
      required: true,
      index: true
    },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
      required: true
    },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, default: "INR" },
    method: {
      type: String,
      enum: ["razorpay", "cash", "card", "upi"],
      required: true
    },
    provider: {
      type: String,
      enum: ["razorpay", "sandbox", "manual"],
      default: "manual"
    },
    providerOrderId: { type: String, default: "" },
    providerPaymentId: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded"],
      default: "pending",
      index: true
    },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

paymentSchema.index({ tenantId: 1, branchId: 1, status: 1, createdAt: -1 });

export const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
