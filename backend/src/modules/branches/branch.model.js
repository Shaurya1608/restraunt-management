import mongoose from "mongoose";
import { nanoid } from "nanoid";

const branchSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    address: { type: String, default: "" },
    phone: { type: String, default: "" },
    zones: {
      type: [String],
      default: ["Main Hall", "Garden Patio", "Private Lounge"]
    },
    kdsToken: {
      type: String,
      unique: true,
      sparse: true,
      default: () => `kds-${nanoid(12)}`
    },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

branchSchema.index({ tenantId: 1, code: 1 }, { unique: true });

export const Branch = mongoose.models.Branch || mongoose.model("Branch", branchSchema);
