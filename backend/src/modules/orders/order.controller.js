import { Table } from "../tables/table.model.js";
import { ROLES } from "../roles/roles.constants.js";
import { AppError } from "../../utils/AppError.js";
import {
  createOrderForTable,
  listOrdersForContext,
  transitionOrderStatus,
  transitionOrderItemStatus
} from "./order.service.js";

export async function listOrdersController(req, res) {
  const orders = await listOrdersForContext(req.tenantContext, req.query);
  res.json({ success: true, data: orders });
}

export async function createStaffOrderController(req, res) {
  const { tenantId, branchId, userId, role } = req.tenantContext;
  const table = await Table.findOne({ _id: req.body.tableId, tenantId, branchId, isActive: true });
  if (!table) {
    throw new AppError("Table not found in this branch", 404, "TABLE_NOT_FOUND");
  }

  if (
    role === ROLES.WAITER &&
    table.assignedWaiterId &&
    String(table.assignedWaiterId) !== String(userId)
  ) {
    throw new AppError("This table is assigned to another waiter", 403, "TABLE_NOT_ASSIGNED");
  }

  const result = await createOrderForTable({
    table,
    itemsInput: req.body.items,
    source: role === ROLES.WAITER ? "waiter" : "reception",
    customerName: req.body.customerName || "Table Guest",
    specialInstructions: req.body.specialInstructions || "",
    actingWaiterId: role === ROLES.WAITER ? userId : null
  });

  res.status(201).json({ success: true, data: result.order });
}

export async function updateOrderStatusController(req, res) {
  const updated = await transitionOrderStatus({
    orderId: req.params.orderId,
    nextStatus: req.body.status,
    estimatedPrepMins: req.body.estimatedPrepMins ?? null,
    tenantContext: req.tenantContext
  });
  res.json({ success: true, data: updated });
}

export async function updateOrderItemStatusController(req, res) {
  const updated = await transitionOrderItemStatus({
    orderId: req.params.orderId,
    itemId: req.params.itemId,
    nextItemStatus: req.body.status,
    tenantContext: req.tenantContext
  });
  res.json({ success: true, data: updated });
}
