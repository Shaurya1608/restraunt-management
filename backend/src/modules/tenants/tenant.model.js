import mongoose from "mongoose";

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    plan: { type: String, enum: ["starter", "growth", "pro", "enterprise"], default: "pro" },
    status: { type: String, enum: ["active", "suspended", "trial"], default: "active" }
  },
  { timestamps: true }
);

export const Tenant = mongoose.models.Tenant || mongoose.model("Tenant", tenantSchema);
