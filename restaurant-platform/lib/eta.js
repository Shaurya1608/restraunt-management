export function getRemainingMinutes(order, nowMs = Date.now()) {
  if (!order) return null;
  if (
    order.status === "Ready" ||
    order.status === "Served" ||
    order.status === "Completed" ||
    order.status === "Cancelled"
  ) {
    return 0;
  }
  if (order.estimatedReadyAt) {
    const diffMs = new Date(order.estimatedReadyAt).getTime() - nowMs;
    return Math.max(0, Math.ceil(diffMs / 60_000));
  }
  return Number(order.estimatedPrepMins) || 15;
}

export function formatCookingStatusLine(order, nowMs = Date.now()) {
  if (!order) return "";
  if (order.status === "Preparing") {
    const left = getRemainingMinutes(order, nowMs);
    if (left === 0) return "Finishing up in kitchen (almost ready)";
    return `Cooking now • ~${left} min left`;
  }
  if (order.status === "Ready") {
    return "Ready for pickup — coming to your table!";
  }
  if (order.status === "Served") {
    return "Served at your table";
  }
  if (order.status === "Confirmed" || order.status === "Created") {
    return `In kitchen queue • Est. ~${Number(order.estimatedPrepMins) || 15} min`;
  }
  return order.status;
}
