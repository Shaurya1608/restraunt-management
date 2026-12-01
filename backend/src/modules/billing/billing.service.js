import { nanoid } from "nanoid";
import { Bill } from "./bill.model.js";
import { Order } from "../orders/order.model.js";
import { Table } from "../tables/table.model.js";
import { DiningSession } from "../tables/diningSession.model.js";
import { Restaurant } from "../restaurants/restaurant.model.js";
import { AppError } from "../../utils/AppError.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

function roundCurrency(val) {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export async function generateConsolidatedBillForTable({
  tableId,
  tenantId,
  branchId,
  discountAmount = 0,
  discountReason = "",
  generatedBy = null,
  keepTableStatus = false
}) {
  const table = await Table.findOne({ _id: tableId, tenantId, branchId });
  if (!table) {
    throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
  }
  if (!table.activeSessionId) {
    throw new AppError("No active dining session on this table", 400, "NO_ACTIVE_SESSION");
  }

  const orders = await Order.find({
    tenantId,
    branchId,
    sessionId: table.activeSessionId,
    status: { $nin: ["Cancelled"] }
  }).lean();

  if (!orders.length) {
    throw new AppError("No active orders found to bill for this table", 400, "NO_ORDERS_TO_BILL");
  }

  const restaurant = await Restaurant.findOne({ _id: table.restaurantId, tenantId }).lean();
  const taxName = restaurant?.taxConfig?.taxName ?? "GST";
  const taxPercentage = restaurant?.taxConfig?.taxPercentage ?? 5;
  const serviceChargePercentage = restaurant?.taxConfig?.serviceChargePercentage ?? 5;

  const lineItems = [];
  let subtotal = 0;

  for (const ord of orders) {
    for (const item of ord.items) {
      if (item.status === "cancelled") continue;
      const addonLabel = item.selectedAddons?.length
        ? ` (+${item.selectedAddons.map((a) => a.name).join(", ")})`
        : "";
      lineItems.push({
        name: `${item.name}${addonLabel}`,
        quantity: item.quantity,
        unitPrice: roundCurrency(item.lineTotal / item.quantity),
        lineTotal: item.lineTotal
      });
      subtotal = roundCurrency(subtotal + item.lineTotal);
    }
  }

  const cappedDiscount = Math.min(Math.max(0, discountAmount), subtotal);
  const taxableBase = roundCurrency(subtotal - cappedDiscount);
  const taxAmount = roundCurrency((taxableBase * taxPercentage) / 100);
  const serviceChargeAmount = roundCurrency((taxableBase * serviceChargePercentage) / 100);
  const grandTotal = roundCurrency(taxableBase + taxAmount + serviceChargeAmount);

  let existingBill = await Bill.findOne({ sessionId: table.activeSessionId, tenantId });
  if (existingBill && existingBill.status === "paid") {
    throw new AppError("This session's bill has already been paid", 400, "BILL_ALREADY_PAID");
  }

  const billPayload = {
    tenantId,
    restaurantId: table.restaurantId,
    branchId,
    tableId: table._id,
    sessionId: table.activeSessionId,
    billNumber: existingBill?.billNumber || `INV-${nanoid(6).toUpperCase()}`,
    orderIds: orders.map((o) => o._id),
    lineItems,
    subtotal,
    discountAmount: cappedDiscount,
    discountReason,
    taxName,
    taxPercentage,
    taxAmount,
    serviceChargePercentage,
    serviceChargeAmount,
    grandTotal,
    generatedBy
  };

  const bill = await Bill.findOneAndUpdate(
    { sessionId: table.activeSessionId, tenantId },
    { $set: billPayload },
    { upsert: true, new: true }
  ).populate("tableId", "tableNumber zone");

  await Order.updateMany(
    {
      _id: { $in: orders.map((o) => o._id) },
      tenantId,
      status: { $in: ["Served", "BillRequested"] }
    },
    { $set: { status: "Billed" } }
  );

  await DiningSession.updateOne(
    { _id: table.activeSessionId, tenantId },
    { $set: { status: "billed" } }
  );

  // Architectural rule: Do NOT mark table Available when bill is generated; move to PaymentPending
  if (!keepTableStatus) {
    table.status = "PaymentPending";
    await table.save();
  }

  const populatedTable = await Table.findById(table._id)
    .populate("assignedWaiterId", "name email")
    .populate("activeSessionId", "guestName guestCount openedAt status")
    .lean();

  const targetRooms = [
    rooms.branch(branchId),
    table.assignedWaiterId ? rooms.waiter(table.assignedWaiterId) : null,
    rooms.table(table._id)
  ];

  emitToRooms(targetRooms, SOCKET_EVENTS.BILL_GENERATED, { bill: bill.toObject(), table: populatedTable });
  emitToRooms(targetRooms, SOCKET_EVENTS.TABLE_STATUS_UPDATED, { table: populatedTable });

  return { bill, table: populatedTable };
}
