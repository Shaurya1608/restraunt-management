import express from "express";
import { z } from "zod";
import { nanoid } from "nanoid";
import { Restaurant } from "./restaurant.model.js";
import { Branch } from "../branches/branch.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";

const router = express.Router();

router.use(authenticate, tenantContext);

const updateRestaurantSchema = z.object({
  name: z.string().min(2).optional(),
  tagline: z.string().optional(),
  currency: z.string().min(1).optional(),
  currencySymbol: z.string().min(1).optional(),
  contactEmail: z.string().optional(),
  contactPhone: z.string().optional(),
  taxConfig: z
    .object({
      taxName: z.string().min(1),
      taxPercentage: z.number().min(0).max(50),
      serviceChargePercentage: z.number().min(0).max(30)
    })
    .optional()
});

const createBranchSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(16),
  address: z.string().optional(),
  phone: z.string().optional(),
  zones: z.array(z.string().min(1)).optional()
});

async function ensureBranchKdsTokens(branches) {
  for (const b of branches) {
    if (!b.kdsToken) {
      const token = `kds-${nanoid(12)}`;
      await Branch.updateOne({ _id: b._id }, { $set: { kdsToken: token } });
      b.kdsToken = token;
    }
  }
  return branches;
}

router.get(
  "/current",
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId } = req.tenantContext;
    const [restaurant, branchesRaw, activeBranchRaw] = await Promise.all([
      Restaurant.findOne({ _id: restaurantId, tenantId }).lean(),
      Branch.find({ tenantId, restaurantId, isActive: true }).sort({ createdAt: 1 }).lean(),
      Branch.findOne({ _id: branchId, tenantId }).lean()
    ]);

    const branches = await ensureBranchKdsTokens(branchesRaw);
    const activeBranch = activeBranchRaw
      ? (await ensureBranchKdsTokens([activeBranchRaw]))[0]
      : null;

    res.json({
      success: true,
      data: { restaurant, branches, activeBranch }
    });
  })
);

router.patch(
  "/current",
  authorize("restaurant.manage"),
  validate({ body: updateRestaurantSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId } = req.tenantContext;
    const updated = await Restaurant.findOneAndUpdate(
      { _id: restaurantId, tenantId },
      { $set: req.body },
      { new: true }
    ).lean();

    if (!updated) {
      throw new AppError("Restaurant not found", 404, "NOT_FOUND");
    }

    res.json({ success: true, data: updated });
  })
);

router.get(
  "/branches",
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId } = req.tenantContext;
    const branches = await ensureBranchKdsTokens(
      await Branch.find({ tenantId, restaurantId }).sort({ createdAt: 1 }).lean()
    );
    res.json({ success: true, data: branches });
  })
);

router.post(
  "/branches/:branchId/rotate-kds",
  authorize("restaurant.manage", "branches.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId } = req.tenantContext;
    const updated = await Branch.findOneAndUpdate(
      { _id: req.params.branchId, tenantId },
      { $set: { kdsToken: `kds-${nanoid(12)}` } },
      { new: true }
    ).lean();
    if (!updated) throw new AppError("Branch not found", 404, "NOT_FOUND");
    res.json({ success: true, data: updated });
  })
);

router.post(
  "/branches",
  authorize("branches.manage"),
  validate({ body: createBranchSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId } = req.tenantContext;
    const branch = await Branch.create({
      tenantId,
      restaurantId,
      name: req.body.name,
      code: req.body.code.toUpperCase(),
      address: req.body.address || "",
      phone: req.body.phone || "",
      zones: req.body.zones?.length
        ? req.body.zones
        : ["Main Hall", "Garden Patio", "Private Lounge"]
    });
    res.status(201).json({ success: true, data: branch });
  })
);

export default router;
