import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "Created",
  "Confirmed",
  "Preparing",
  "Ready",
  "Served",
  "BillRequested",
  "Billed",
  "Paid",
  "Completed",
  "Cancelled"
];

export const ORDER_ITEM_STATUSES = ["pending", "preparing", "ready", "served", "cancelled"];

const orderItemSubSchema = new mongoose.Schema(
  {
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItem", required: true },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    dietaryType: { type: String, default: "veg" },
    prepTimeMins: { type: Number, default: 15, min: 1, max: 180 },
    selectedAddons: [
      {
        name: { type: String },
        price: { type: Number, default: 0 }
      }
    ],
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: ORDER_ITEM_STATUSES,
      default: "pending"
    },
    lineTotal: { type: Number, required: true, min: 0 }
  },
  { _id: true }
);

const orderSchema = new mongoose.Schema(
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
      index: true
    },
    waiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true
    },
    orderNumber: { type: String, required: true },
    source: { type: String, enum: ["qr", "waiter", "reception"], default: "qr" },
    customerName: { type: String, default: "Guest" },
    items: { type: [orderItemSubSchema], required: true },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "Confirmed",
      index: true
    },
    subtotal: { type: Number, required: true, min: 0 },
    isPaid: { type: Boolean, default: false },
    specialInstructions: { type: String, default: "" },
    estimatedPrepMins: { type: Number, default: 15, min: 1, max: 180 },
    startedPreparingAt: { type: Date, default: null },
    estimatedReadyAt: { type: Date, default: null },
    preparedAt: { type: Date, default: null },
    servedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

orderSchema.index({ tenantId: 1, branchId: 1, status: 1, createdAt: -1 });
orderSchema.index({ tenantId: 1, sessionId: 1 });

export const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);
