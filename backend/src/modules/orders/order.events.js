import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

function extractId(ref) {
  if (!ref) return null;
  return String(ref._id || ref);
}

export function publishOrderCreated({ order, table }) {
  const waiterId = extractId(order.waiterId);
  const tableId = extractId(order.tableId);
  const branchId = extractId(order.branchId);

  const targetRooms = [
    rooms.branch(branchId),
    rooms.kitchen(branchId),
    waiterId ? rooms.waiter(waiterId) : null,
    tableId ? rooms.table(tableId) : null
  ];

  emitToRooms(targetRooms, SOCKET_EVENTS.ORDER_CREATED, { order, table });
  if (table) {
    emitToRooms(targetRooms, SOCKET_EVENTS.TABLE_STATUS_UPDATED, { table });
  }
}

export function publishOrderUpdated({ order, itemReady = null }) {
  const waiterId = extractId(order.waiterId);
  const tableId = extractId(order.tableId);
  const branchId = extractId(order.branchId);

  const targetRooms = [
    rooms.branch(branchId),
    rooms.kitchen(branchId),
    waiterId ? rooms.waiter(waiterId) : null,
    tableId ? rooms.table(tableId) : null
  ];

  if (itemReady) {
    emitToRooms(targetRooms, SOCKET_EVENTS.ORDER_ITEM_READY, { order, item: itemReady });
  }
  if (order.status === "Served") {
    emitToRooms(targetRooms, SOCKET_EVENTS.ORDER_SERVED, { order });
  }
  emitToRooms(targetRooms, SOCKET_EVENTS.ORDER_UPDATED, { order });
}
