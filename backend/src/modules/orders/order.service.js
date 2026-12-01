import { nanoid } from "nanoid";
import { Order } from "./order.model.js";
import { MenuItem } from "../menu/menu.model.js";
import { Table } from "../tables/table.model.js";
import { DiningSession } from "../tables/diningSession.model.js";
import { Bill } from "../billing/bill.model.js";
import { generateConsolidatedBillForTable } from "../billing/billing.service.js";
import { ROLES } from "../roles/roles.constants.js";
import { AppError } from "../../utils/AppError.js";
import { publishOrderCreated, publishOrderUpdated } from "./order.events.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

function roundCurrency(val) {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export async function createOrderForTable({
  table,
  itemsInput,
  source = "qr",
  customerName = "Guest",
  guestCount = 2,
  specialInstructions = "",
  actingWaiterId = null
}) {
  if (table.status === "Cleaning") {
    throw new AppError(
      "This table is currently being cleaned and will be ready shortly.",
      400,
      "TABLE_CLEANING"
    );
  }

  const menuItemIds = [...new Set(itemsInput.map((i) => i.menuItemId))];
  const dbMenuItems = await MenuItem.find({
    _id: { $in: menuItemIds },
    tenantId: table.tenantId,
    branchId: table.branchId
  }).lean();

  const itemMap = new Map(dbMenuItems.map((m) => [String(m._id), m]));

  let subtotal = 0;
  const orderItems = itemsInput.map((entry) => {
    const menuDoc = itemMap.get(String(entry.menuItemId));
    if (!menuDoc) {
      throw new AppError(`Menu item ${entry.menuItemId} is invalid for this branch`, 400, "INVALID_MENU_ITEM");
    }
    if (!menuDoc.isAvailable) {
      throw new AppError(`"${menuDoc.name}" is currently sold out`, 400, "ITEM_UNAVAILABLE");
    }

    const selectedAddons = (entry.selectedAddonNames || [])
      .map((addonName) => menuDoc.addons?.find((a) => a.name === addonName))
      .filter(Boolean)
      .map((a) => ({ name: a.name, price: a.price }));

    const addonsUnitSum = selectedAddons.reduce((acc, a) => acc + a.price, 0);
    const effectiveUnitPrice = menuDoc.price + addonsUnitSum;
    const lineTotal = roundCurrency(effectiveUnitPrice * entry.quantity);
    subtotal = roundCurrency(subtotal + lineTotal);

    return {
      menuItemId: menuDoc._id,
      name: menuDoc.name,
      unitPrice: menuDoc.price,
      quantity: entry.quantity,
      dietaryType: menuDoc.dietaryType,
      prepTimeMins: menuDoc.prepTimeMins || 15,
      selectedAddons,
      notes: entry.notes || "",
      status: "pending",
      lineTotal
    };
  });

  const estimatedPrepMins = Math.max(
    5,
    ...orderItems.map((it) => Number(it.prepTimeMins) || 15)
  );

  // Ensure an active DiningSession exists on the table
  let session = null;
  if (table.activeSessionId) {
    session = await DiningSession.findOne({
      _id: table.activeSessionId,
      tenantId: table.tenantId,
      status: { $ne: "closed" }
    });
  }

  const effectiveWaiterId = table.assignedWaiterId || actingWaiterId || null;

  if (!session) {
    session = await DiningSession.create({
      tenantId: table.tenantId,
      restaurantId: table.restaurantId,
      branchId: table.branchId,
      tableId: table._id,
      waiterId: effectiveWaiterId,
      guestName: customerName || "Guest",
      guestCount: guestCount || 2,
      status: "open"
    });
  } else if (session.status === "billed") {
    // Customer ordered another round before paying — reopen session so next bill consolidates all orders
    session.status = "open";
    await session.save();
  }

  const orderNumber = `ORD-${nanoid(6).toUpperCase()}`;

  const createdOrder = await Order.create({
    tenantId: table.tenantId,
    restaurantId: table.restaurantId,
    branchId: table.branchId,
    tableId: table._id,
    sessionId: session._id,
    waiterId: effectiveWaiterId,
    orderNumber,
    source,
    customerName: customerName || session.guestName || "Guest",
    items: orderItems,
    status: "Confirmed",
    subtotal,
    estimatedPrepMins,
    specialInstructions
  });

  table.activeSessionId = session._id;
  if (!table.currentGuestCount) {
    table.currentGuestCount = guestCount || 2;
  }
  table.status = "Serving";
  await table.save();

  // If an unpaid bill was already generated for this dining session, keep it synced automatically
  const existingUnpaidBill = await Bill.findOne({
    sessionId: session._id,
    tenantId: table.tenantId,
    status: { $in: ["unpaid", "partial"] }
  }).lean();

  if (existingUnpaidBill) {
    await generateConsolidatedBillForTable({
      tableId: table._id,
      tenantId: table.tenantId,
      branchId: table.branchId,
      discountAmount: existingUnpaidBill.discountAmount || 0,
      discountReason: existingUnpaidBill.discountReason || "",
      keepTableStatus: true
    }).catch(() => {});
  }

  const [populatedOrder, populatedTable] = await Promise.all([
    Order.findById(createdOrder._id)
      .populate("tableId", "tableNumber zone status")
      .populate("waiterId", "name")
      .lean(),
    Table.findById(table._id)
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .lean()
  ]);

  publishOrderCreated({ order: populatedOrder, table: populatedTable });

  return { order: populatedOrder, table: populatedTable };
}

export async function listOrdersForContext(tenantContext, query = {}) {
  const { tenantId, branchId, userId, role } = tenantContext;
  const filter = { tenantId, branchId };

  if (role === ROLES.WAITER) {
    const assignedTables = await Table.find({
      tenantId,
      branchId,
      assignedWaiterId: userId
    })
      .select("_id")
      .lean();
    const assignedTableIds = assignedTables.map((t) => t._id);

    filter.$or = [{ waiterId: userId }, { tableId: { $in: assignedTableIds } }];
  }

  if (query.status) {
    const statuses = String(query.status)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (statuses.length) {
      filter.status = { $in: statuses };
    }
  }

  if (query.tableId) {
    filter.tableId = query.tableId;
  }

  if (query.activeOnly === "true") {
    filter.status = { $nin: ["Completed", "Cancelled"] };
  }

  return Order.find(filter)
    .populate("tableId", "tableNumber zone status")
    .populate("waiterId", "name email")
    .sort({ createdAt: -1 })
    .limit(150)
    .lean();
}

async function syncSessionAfterCancellation(order) {
  const remainingOrders = await Order.find({
    sessionId: order.sessionId,
    tenantId: order.tenantId,
    status: { $ne: "Cancelled" }
  }).lean();

  const existingUnpaidBill = await Bill.findOne({
    sessionId: order.sessionId,
    tenantId: order.tenantId,
    status: { $in: ["unpaid", "partial"] }
  });

  if (remainingOrders.length === 0) {
    if (existingUnpaidBill) {
      existingUnpaidBill.status = "void";
      await existingUnpaidBill.save();
    }
    const table = await Table.findOneAndUpdate(
      {
        _id: order.tableId,
        tenantId: order.tenantId,
        status: { $in: ["Serving", "BillRequested", "PaymentPending", "Ordering"] }
      },
      { $set: { status: "Occupied" } },
      { new: true }
    )
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .lean();

    if (table) {
      emitToRooms(
        [
          rooms.branch(order.branchId),
          table.assignedWaiterId ? rooms.waiter(table.assignedWaiterId) : null,
          rooms.table(order.tableId)
        ],
        SOCKET_EVENTS.TABLE_STATUS_UPDATED,
        { table }
      );
    }
    return;
  }

  if (existingUnpaidBill) {
    await generateConsolidatedBillForTable({
      tableId: order.tableId,
      tenantId: order.tenantId,
      branchId: order.branchId,
      discountAmount: existingUnpaidBill.discountAmount || 0,
      discountReason: existingUnpaidBill.discountReason || "",
      keepTableStatus: true
    }).catch(() => {});
  }
}

async function finalizePrepaidSessionIfAllServed(order) {
  if (order.status !== "Served") return;

  const paidBill = await Bill.findOne({
    sessionId: order.sessionId,
    tenantId: order.tenantId,
    status: "paid"
  }).lean();
  if (!paidBill) return;

  const unservedRemaining = await Order.countDocuments({
    sessionId: order.sessionId,
    tenantId: order.tenantId,
    status: { $in: ["Created", "Confirmed", "Preparing", "Ready"] }
  });
  if (unservedRemaining > 0) return;

  await Order.updateMany(
    { sessionId: order.sessionId, tenantId: order.tenantId, status: "Served" },
    { $set: { status: "Completed" } }
  );
  await DiningSession.updateOne(
    { _id: order.sessionId, tenantId: order.tenantId },
    { $set: { status: "closed", closedAt: new Date() } }
  );
  const table = await Table.findOneAndUpdate(
    { _id: order.tableId, tenantId: order.tenantId },
    { $set: { status: "Cleaning", activeSessionId: null, currentGuestCount: 0 } },
    { new: true }
  )
    .populate("assignedWaiterId", "name email")
    .lean();

  if (table) {
    emitToRooms(
      [
        rooms.branch(order.branchId),
        table.assignedWaiterId ? rooms.waiter(table.assignedWaiterId._id) : null,
        rooms.table(order.tableId)
      ],
      SOCKET_EVENTS.TABLE_STATUS_UPDATED,
      { table }
    );
  }
}

export async function cancelCustomerOrder({ table, orderId }) {
  const order = await Order.findOne({
    _id: orderId,
    tableId: table._id,
    tenantId: table.tenantId
  });
  if (!order) {
    throw new AppError("Order not found for this table", 404, "ORDER_NOT_FOUND");
  }
  if (!["Created", "Confirmed"].includes(order.status)) {
    throw new AppError(
      "Kitchen has already started preparing this order. Please contact your waiter to modify it.",
      400,
      "CANNOT_CANCEL_AFTER_PREP"
    );
  }

  order.status = "Cancelled";
  order.subtotal = 0;
  order.items.forEach((it) => {
    it.status = "cancelled";
  });
  await order.save();

  await syncSessionAfterCancellation(order);

  const populated = await Order.findById(order._id)
    .populate("tableId", "tableNumber zone status")
    .populate("waiterId", "name email")
    .lean();

  publishOrderUpdated({ order: populated });
  return populated;
}

function computeEstimatedPrepMins(items = []) {
  const active = items.filter((it) => it.status !== "cancelled");
  if (active.length === 0) return 15;
  return Math.max(5, ...active.map((it) => Number(it.prepTimeMins) || 15));
}

function applyPreparationTiming(order, overridePrepMins = null) {
  const prepMins =
    overridePrepMins && Number.isFinite(Number(overridePrepMins))
      ? Math.max(1, Math.min(180, Math.round(Number(overridePrepMins))))
      : order.estimatedPrepMins || computeEstimatedPrepMins(order.items);
  const now = new Date();
  if (!order.startedPreparingAt) {
    order.startedPreparingAt = now;
  }
  order.estimatedPrepMins = prepMins;
  order.estimatedReadyAt = new Date(
    (overridePrepMins ? now.getTime() : order.startedPreparingAt.getTime()) + prepMins * 60_000
  );
}

export async function transitionOrderStatus({
  orderId,
  nextStatus,
  tenantContext,
  estimatedPrepMins = null
}) {
  const { tenantId, branchId, userId, role } = tenantContext;
  const order = await Order.findOne({ _id: orderId, tenantId, branchId });
  if (!order) {
    throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
  }

  if (role === ROLES.WAITER) {
    const table = await Table.findOne({ _id: order.tableId, tenantId }).lean();
    const isAssigned =
      String(order.waiterId) === String(userId) ||
      (table && String(table.assignedWaiterId) === String(userId));
    if (!isAssigned) {
      throw new AppError("Waiters can only update orders on their assigned tables", 403, "FORBIDDEN");
    }
  }

  order.status = nextStatus;

  if (nextStatus === "Preparing") {
    applyPreparationTiming(order, estimatedPrepMins);
    order.items.forEach((it) => {
      if (it.status === "pending") it.status = "preparing";
    });
  } else if (nextStatus === "Ready") {
    order.preparedAt = new Date();
    order.items.forEach((it) => {
      if (it.status !== "cancelled" && it.status !== "served") it.status = "ready";
    });
  } else if (nextStatus === "Served") {
    order.servedAt = new Date();
    order.items.forEach((it) => {
      if (it.status !== "cancelled") it.status = "served";
    });
  } else if (nextStatus === "Cancelled") {
    order.subtotal = 0;
    order.items.forEach((it) => {
      it.status = "cancelled";
    });
  }

  await order.save();

  if (nextStatus === "Cancelled") {
    await syncSessionAfterCancellation(order);
  } else if (nextStatus === "Served") {
    await finalizePrepaidSessionIfAllServed(order);
  }

  const populated = await Order.findById(order._id)
    .populate("tableId", "tableNumber zone status")
    .populate("waiterId", "name email")
    .lean();

  publishOrderUpdated({
    order: populated,
    itemReady: nextStatus === "Ready" ? { allItemsReady: true } : null
  });

  return populated;
}

export async function transitionOrderItemStatus({ orderId, itemId, nextItemStatus, tenantContext }) {
  const { tenantId, branchId, userId, role } = tenantContext;
  const order = await Order.findOne({ _id: orderId, tenantId, branchId });
  if (!order) {
    throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
  }

  if (role === ROLES.WAITER) {
    const table = await Table.findOne({ _id: order.tableId, tenantId }).lean();
    const isAssigned =
      String(order.waiterId) === String(userId) ||
      (table && String(table.assignedWaiterId) === String(userId));
    if (!isAssigned) {
      throw new AppError("Waiters can only update orders on their assigned tables", 403, "FORBIDDEN");
    }
  }

  const item = order.items.id(itemId);
  if (!item) {
    throw new AppError("Order item not found", 404, "ITEM_NOT_FOUND");
  }

  item.status = nextItemStatus;

  const activeItems = order.items.filter((i) => i.status !== "cancelled");
  order.subtotal = roundCurrency(activeItems.reduce((acc, i) => acc + (i.lineTotal || 0), 0));

  if (activeItems.length === 0) {
    order.status = "Cancelled";
  } else if (activeItems.every((i) => i.status === "served")) {
    order.status = "Served";
    order.servedAt = new Date();
  } else if (activeItems.every((i) => i.status === "ready" || i.status === "served")) {
    order.status = "Ready";
    order.preparedAt = new Date();
  } else if (activeItems.some((i) => i.status === "preparing" || i.status === "ready")) {
    if (order.status === "Created" || order.status === "Confirmed") {
      order.status = "Preparing";
      applyPreparationTiming(order);
    }
  }

  await order.save();

  if (nextItemStatus === "cancelled") {
    await syncSessionAfterCancellation(order);
  } else if (order.status === "Served") {
    await finalizePrepaidSessionIfAllServed(order);
  }

  const populated = await Order.findById(order._id)
    .populate("tableId", "tableNumber zone status")
    .populate("waiterId", "name email")
    .lean();

  publishOrderUpdated({
    order: populated,
    itemReady: nextItemStatus === "ready" ? item.toObject() : null
  });

  return populated;
}
