import express from "express";
import { z } from "zod";
import { Bill } from "./bill.model.js";
import { generateConsolidatedBillForTable } from "./billing.service.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";

const router = express.Router();

router.use(authenticate, tenantContext);

const generateBillSchema = z.object({
  tableId: z.string().min(1),
  discountAmount: z.number().min(0).optional().default(0),
  discountReason: z.string().max(120).optional().default("")
});

router.get(
  "/",
  authorize("billing.manage", "billing.request"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const filter = { tenantId, branchId };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.tableId) filter.tableId = req.query.tableId;

    const bills = await Bill.find(filter)
      .populate("tableId", "tableNumber zone status")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ success: true, data: bills });
  })
);

router.get(
  "/table/:tableId/active",
  authorize("billing.manage", "billing.request", "tables.view", "tables.assigned.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const bill = await Bill.findOne({
      tableId: req.params.tableId,
      tenantId,
      branchId,
      status: { $in: ["unpaid", "partial"] }
    })
      .populate("tableId", "tableNumber zone")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: bill });
  })
);

router.post(
  "/generate",
  authorize("billing.manage", "billing.request"),
  validate({ body: generateBillSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId, permissions } = req.tenantContext;
    const canDiscount = permissions.includes("billing.manage");

    const { bill } = await generateConsolidatedBillForTable({
      tableId: req.body.tableId,
      tenantId,
      branchId,
      discountAmount: canDiscount ? req.body.discountAmount : 0,
      discountReason: canDiscount ? req.body.discountReason : "",
      generatedBy: userId
    });

    res.status(201).json({ success: true, data: bill });
  })
);

router.get(
  "/:billId",
  authorize("billing.manage", "billing.request"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const bill = await Bill.findOne({ _id: req.params.billId, tenantId, branchId })
      .populate("tableId", "tableNumber zone")
      .lean();
    if (!bill) throw new AppError("Bill not found", 404, "BILL_NOT_FOUND");
    res.json({ success: true, data: bill });
  })
);

export default router;
