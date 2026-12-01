import express from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  createStaffOrderSchema,
  updateOrderStatusSchema,
  updateOrderItemStatusSchema
} from "./order.validation.js";
import {
  listOrdersController,
  createStaffOrderController,
  updateOrderStatusController,
  updateOrderItemStatusController
} from "./order.controller.js";

const router = express.Router();

router.use(authenticate, tenantContext);

router.get(
  "/",
  authorize("orders.view", "orders.assigned.view", "kitchen.orders.view"),
  asyncHandler(listOrdersController)
);

router.post(
  "/",
  authorize("orders.create"),
  validate({ body: createStaffOrderSchema }),
  asyncHandler(createStaffOrderController)
);

router.patch(
  "/:orderId/status",
  authorize("orders.update", "kitchen.orders.update"),
  validate({ body: updateOrderStatusSchema }),
  asyncHandler(updateOrderStatusController)
);

router.patch(
  "/:orderId/items/:itemId",
  authorize("orders.update", "kitchen.orders.update"),
  validate({ body: updateOrderItemStatusSchema }),
  asyncHandler(updateOrderItemStatusController)
);

export default router;
