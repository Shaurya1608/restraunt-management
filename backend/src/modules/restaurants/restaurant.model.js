import mongoose from "mongoose";

const restaurantSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    tagline: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    currency: { type: String, default: "INR" },
    currencySymbol: { type: String, default: "₹" },
    taxConfig: {
      taxName: { type: String, default: "GST" },
      taxPercentage: { type: Number, default: 5, min: 0, max: 50 },
      serviceChargePercentage: { type: Number, default: 5, min: 0, max: 30 }
    },
    contactEmail: { type: String, default: "" },
    contactPhone: { type: String, default: "" },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

restaurantSchema.index({ tenantId: 1, name: 1 });

export const Restaurant =
  mongoose.models.Restaurant || mongoose.model("Restaurant", restaurantSchema);
