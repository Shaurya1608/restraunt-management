import mongoose from "mongoose";

const billSchema = new mongoose.Schema(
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
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DiningSession",
      required: true,
      unique: true
    },
    billNumber: { type: String, required: true },
    orderIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Order" }],
    lineItems: [
      {
        name: String,
        quantity: Number,
        unitPrice: Number,
        lineTotal: Number
      }
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, default: "" },
    taxName: { type: String, default: "GST" },
    taxPercentage: { type: Number, default: 5 },
    taxAmount: { type: Number, required: true, min: 0 },
    serviceChargePercentage: { type: Number, default: 0 },
    serviceChargeAmount: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["unpaid", "partial", "paid", "void"],
      default: "unpaid",
      index: true
    },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    paidAt: { type: Date, default: null }
  },
  { timestamps: true }
);

billSchema.index({ tenantId: 1, branchId: 1, createdAt: -1 });

export const Bill = mongoose.models.Bill || mongoose.model("Bill", billSchema);
