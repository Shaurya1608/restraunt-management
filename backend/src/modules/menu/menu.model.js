import mongoose from "mongoose";

const menuCategorySchema = new mongoose.Schema(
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
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

menuCategorySchema.index({ tenantId: 1, branchId: 1, sortOrder: 1 });

const menuItemSchema = new mongoose.Schema(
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
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MenuCategory",
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    imageUrl: { type: String, default: "" },
    dietaryType: {
      type: String,
      enum: ["veg", "non-veg", "vegan", "egg"],
      default: "veg"
    },
    prepTimeMins: { type: Number, default: 15, min: 1 },
    tags: { type: [String], default: [] },
    addons: [
      {
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 }
      }
    ],
    isAvailable: { type: Boolean, default: true, index: true },
    isFeatured: { type: Boolean, default: false }
  },
  { timestamps: true }
);

menuItemSchema.index({ tenantId: 1, branchId: 1, categoryId: 1, isAvailable: 1 });

export const MenuCategory =
  mongoose.models.MenuCategory || mongoose.model("MenuCategory", menuCategorySchema);
export const MenuItem =
  mongoose.models.MenuItem || mongoose.model("MenuItem", menuItemSchema);
