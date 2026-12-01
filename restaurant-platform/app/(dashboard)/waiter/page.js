"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  BellRing,
  Plus,
  Receipt,
  Sparkles,
  UtensilsCrossed,
  Clock
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useAuthStore } from "@/features/authentication/authStore";
import { useRealtime } from "@/hooks/useRealtime";
import { formatCookingStatusLine, getRemainingMinutes } from "@/lib/eta";
import {
  Card,
  StatusBadge,
  DietaryDot,
  LiveIndicator,
  Modal,
  useToastStore
} from "@/components/ui/primitives";

export default function WaiterDashboardPage() {
  const { user, restaurant, activeBranch } = useAuthStore();
  const { pushToast } = useToastStore();

  const [tab, setTab] = useState("tables");
  const [tables, setTables] = useState([]);
  const [orders, setOrders] = useState([]);
  const [requests, setRequests] = useState([]);
  const [menuItems, setMenuItems] = useState([]);

  const [orderModalTable, setOrderModalTable] = useState(null);
  const [cart, setCart] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const symbol = restaurant?.currencySymbol || "₹";

  const loadWaiterData = useCallback(async () => {
    try {
      const [tbls, ords, reqs, menu] = await Promise.all([
        apiRequest("/tables"),
        apiRequest("/orders?activeOnly=true"),
        apiRequest("/service-requests"),
        apiRequest("/menu")
      ]);
      setTables(tbls || []);
      setOrders(ords || []);
      setRequests(reqs || []);
      setMenuItems((menu.items || []).filter((i) => i.isAvailable));
    } catch (err) {
      pushToast({ title: "Unable to refresh waiter feed", description: err.message, tone: "error" });
    }
  }, [pushToast]);

  useEffect(() => {
    loadWaiterData();
  }, [loadWaiterData, activeBranch?.id]);

  const { connected } = useRealtime({
    deps: [activeBranch?.id, user?.id],
    onSync: loadWaiterData,
    handlers: {
      "order:created": ({ order }) => {
        pushToast({
          title: `New Order • Table ${order.tableId?.tableNumber || ""}`,
          description: `${order.items.length} item(s) sent to kitchen`
        });
        loadWaiterData();
      },
      "order:item-ready": ({ order }) => {
        pushToast({
          title: `Order Ready for Pickup!`,
          description: `Table ${order.tableId?.tableNumber || ""} (${order.orderNumber})`,
          tone: "success"
        });
        loadWaiterData();
      },
      "order:updated": () => loadWaiterData(),
      "order:served": () => loadWaiterData(),
      "table:created": () => loadWaiterData(),
      "table:status-updated": () => loadWaiterData(),
      "table:assigned": () => loadWaiterData(),
      "service:requested": ({ serviceRequest }) => {
        pushToast({
          title: `Table ${serviceRequest.tableId?.tableNumber || ""} needs assistance`,
          description: serviceRequest.type.replace("_", " ").toUpperCase()
        });
        loadWaiterData();
      },
      "service:updated": () => loadWaiterData(),
      "bill:generated": () => loadWaiterData(),
      "payment:completed": () => loadWaiterData(),
      "menu:availability-updated": () => loadWaiterData(),
      "menu:updated": () => loadWaiterData()
    }
  });

  const readyOrders = orders.filter((o) => o.status === "Ready");

  async function markOrderServed(orderId) {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: { status: "Served" }
      });
      loadWaiterData();
      pushToast({ title: "Marked as Served", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function generateTableBill(tableId) {
    try {
      const bill = await apiRequest("/bills/generate", {
        method: "POST",
        body: { tableId }
      });
      loadWaiterData();
      pushToast({
        title: `Bill ${bill.billNumber} ready`,
        description: `Total: ${symbol}${bill.grandTotal}`,
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Bill error", description: err.message, tone: "error" });
    }
  }

  async function markTableClean(tableId) {
    try {
      await apiRequest(`/tables/${tableId}/status`, {
        method: "PATCH",
        body: { status: "Available" }
      });
      loadWaiterData();
      pushToast({ title: "Table marked clean & available", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function cancelOrder(orderId) {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: { status: "Cancelled" }
      });
      loadWaiterData();
      pushToast({ title: "Order cancelled" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function cancelOrderItem(orderId, itemId) {
    try {
      await apiRequest(`/orders/${orderId}/items/${itemId}`, {
        method: "PATCH",
        body: { status: "cancelled" }
      });
      loadWaiterData();
      pushToast({ title: "Item cancelled" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleRequestAction(requestId, status) {
    try {
      await apiRequest(`/service-requests/${requestId}`, {
        method: "PATCH",
        body: { status }
      });
      loadWaiterData();
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function submitWaiterOrder() {
    if (!orderModalTable) return;
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
    if (!items.length) return;

    try {
      await apiRequest("/orders", {
        method: "POST",
        body: {
          tableId: orderModalTable._id,
          customerName: "Table Guest",
          items
        }
      });
      setCart({});
      setOrderModalTable(null);
      loadWaiterData();
      pushToast({ title: "Order sent to Kitchen", tone: "success" });
    } catch (err) {
      pushToast({ title: "Order failed", description: err.message, tone: "error" });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Waiter Station</h1>
          <p className="text-xs text-slate-500">
            Assigned tables &amp; live pickup notifications for {user?.name}
          </p>
        </div>
        <LiveIndicator connected={connected} />
      </div>

      {/* Ready Pickup Banner */}
      {readyOrders.length > 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Ready at Kitchen Pass ({readyOrders.length})
            </div>
          </div>
          <div className="mt-2.5 space-y-2">
            {readyOrders.map((ord) => (
              <div
                key={ord._id}
                className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white p-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Table {ord.tableId?.tableNumber} • {ord.orderNumber}
                  </div>
                  <div className="text-xs text-slate-600">
                    {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                  </div>
                </div>
                <button
                  onClick={() => markOrderServed(ord._id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Serve
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Mobile Segment Switcher */}
      <div className="grid grid-cols-3 rounded-2xl border border-slate-200 bg-white p-1 text-xs font-medium shadow-sm">
        <button
          onClick={() => setTab("tables")}
          className={`rounded-xl py-2.5 transition ${
            tab === "tables" ? "bg-slate-900 text-white" : "text-slate-600"
          }`}
        >
          My Tables ({tables.length})
        </button>
        <button
          onClick={() => setTab("orders")}
          className={`rounded-xl py-2.5 transition ${
            tab === "orders" ? "bg-slate-900 text-white" : "text-slate-600"
          }`}
        >
          Active Orders ({orders.length})
        </button>
        <button
          onClick={() => setTab("calls")}
          className={`rounded-xl py-2.5 transition ${
            tab === "calls" ? "bg-slate-900 text-white" : "text-slate-600"
          }`}
        >
          Guest Calls ({requests.length})
        </button>
      </div>

      {tab === "tables" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {tables.map((tbl) => {
            const cookingOrder = orders.find(
              (o) => (o.tableId?._id || o.tableId) === tbl._id && o.status === "Preparing"
            );
            return (
              <Card key={tbl._id} className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-base font-semibold text-slate-900">{tbl.tableNumber}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {tbl.zone} • {tbl.capacity}p
                    </span>
                  </div>
                  <StatusBadge status={tbl.status} />
                </div>
                {cookingOrder ? (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    <Clock className="h-3 w-3" />
                    Cooking • ~{getRemainingMinutes(cookingOrder, nowMs)}m left
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-2">
                  {tbl.status === "Cleaning" ? (
                    <button
                      onClick={() => markTableClean(tbl._id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Mark Clean
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => setOrderModalTable(tbl)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-medium text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Take Order
                      </button>
                      {["Serving", "BillRequested"].includes(tbl.status) ? (
                        <button
                          onClick={() => generateTableBill(tbl._id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Bill
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {tab === "orders" ? (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-400">
              No active orders on your assigned tables.
            </Card>
          ) : (
            orders.map((ord) => (
              <Card key={ord._id} className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-semibold text-slate-900">
                      Table {ord.tableId?.tableNumber}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">{ord.orderNumber}</span>
                    <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                      {formatCookingStatusLine(ord, nowMs)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ord.status} />
                    {["Created", "Confirmed", "Preparing"].includes(ord.status) ? (
                      <button
                        onClick={() => cancelOrder(ord._id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                      >
                        Cancel
                      </button>
                    ) : null}
                  </div>
                </div>
                <ul className="mt-2.5 space-y-1 text-xs text-slate-600">
                  {ord.items.map((it) => (
                    <li key={it._id} className="flex items-center justify-between">
                      <span className={it.status === "cancelled" ? "line-through text-slate-400" : ""}>
                        {it.quantity}× {it.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={it.status} />
                        {["pending", "preparing"].includes(it.status) ? (
                          <button
                            onClick={() => cancelOrderItem(ord._id, it._id)}
                            title="Cancel dish"
                            className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
                {ord.status === "Ready" ? (
                  <button
                    onClick={() => markOrderServed(ord._id)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white"
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    Deliver &amp; Mark Served
                  </button>
                ) : null}
              </Card>
            ))
          )}
        </div>
      ) : null}

      {tab === "calls" ? (
        <div className="space-y-3">
          {requests.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-400">
              No pending guest requests on your tables.
            </Card>
          ) : (
            requests.map((sr) => (
              <Card key={sr._id} className="flex items-center justify-between p-4">
                <div className="flex items-start gap-3">
                  <BellRing className="mt-0.5 h-4 w-4 text-rose-600" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Table {sr.tableId?.tableNumber} •{" "}
                      <span className="capitalize">{sr.type.replace("_", " ")}</span>
                    </div>
                    {sr.note ? <p className="text-xs text-slate-500">{sr.note}</p> : null}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {sr.status === "pending" ? (
                    <button
                      onClick={() => handleRequestAction(sr._id, "acknowledged")}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      On it
                    </button>
                  ) : null}
                  <button
                    onClick={() => handleRequestAction(sr._id, "resolved")}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Resolve
                  </button>
                </div>
              </Card>
            ))
          )}
        </div>
      ) : null}

      <Modal
        open={Boolean(orderModalTable)}
        onClose={() => setOrderModalTable(null)}
        title={`Take Order — Table ${orderModalTable?.tableNumber || ""}`}
      >
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {menuItems.map((item) => {
            const qty = cart[item._id] || 0;
            return (
              <div
                key={item._id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
              >
                <div className="flex items-center gap-2">
                  <DietaryDot type={item.dietaryType} />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {symbol}
                      {item.price}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      setCart((c) => ({ ...c, [item._id]: Math.max(0, (c[item._id] || 0) - 1) }))
                    }
                    className="h-7 w-7 rounded-lg border border-slate-200 text-xs"
                  >
                    -
                  </button>
                  <span className="w-4 text-center text-xs font-semibold">{qty}</span>
                  <button
                    onClick={() => setCart((c) => ({ ...c, [item._id]: (c[item._id] || 0) + 1 }))}
                    className="h-7 w-7 rounded-lg bg-slate-900 text-xs text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <button
          onClick={submitWaiterOrder}
          className="mt-4 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
        >
          Send to Kitchen
        </button>
      </Modal>
    </div>
  );
}
