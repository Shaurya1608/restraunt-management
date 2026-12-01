import express from "express";
import { Order } from "../orders/order.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  updateOrderStatusSchema,
  updateOrderItemStatusSchema
} from "../orders/order.validation.js";
import {
  transitionOrderStatus,
  transitionOrderItemStatus
} from "../orders/order.service.js";

const router = express.Router();

router.use(authenticate, tenantContext);

router.get(
  "/orders",
  authorize("kitchen.orders.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const statuses = req.query.includeReady === "false"
      ? ["Created", "Confirmed", "Preparing"]
      : ["Created", "Confirmed", "Preparing", "Ready"];

    const orders = await Order.find({
      tenantId,
      branchId,
      status: { $in: statuses }
    })
      .populate("tableId", "tableNumber zone")
      .populate("waiterId", "name")
      .sort({ createdAt: 1 })
      .lean();

    res.json({ success: true, data: orders });
  })
);

router.patch(
  "/orders/:orderId/status",
  authorize("kitchen.orders.update"),
  validate({ body: updateOrderStatusSchema }),
  asyncHandler(async (req, res) => {
    const updated = await transitionOrderStatus({
      orderId: req.params.orderId,
      nextStatus: req.body.status,
      estimatedPrepMins: req.body.estimatedPrepMins ?? null,
      tenantContext: req.tenantContext
    });
    res.json({ success: true, data: updated });
  })
);

router.patch(
  "/orders/:orderId/items/:itemId",
  authorize("kitchen.orders.update"),
  validate({ body: updateOrderItemStatusSchema }),
  asyncHandler(async (req, res) => {
    const updated = await transitionOrderItemStatus({
      orderId: req.params.orderId,
      itemId: req.params.itemId,
      nextItemStatus: req.body.status,
      tenantContext: req.tenantContext
    });
    res.json({ success: true, data: updated });
  })
);

export default router;
