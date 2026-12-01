"use client";

import { useCallback, useEffect, useState } from "react";
import { ChefHat, Clock, Check, Flame, AlertOctagon } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useRealtime } from "@/hooks/useRealtime";
import { getRemainingMinutes } from "@/lib/eta";
import {
  Card,
  StatusBadge,
  DietaryDot,
  LiveIndicator,
  Modal,
  useToastStore
} from "@/components/ui/primitives";

function getElapsedMinutes(createdAt) {
  return Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
}

export function KitchenBoard({ mode = "staff", kdsToken = null, branchId = null }) {
  const { pushToast } = useToastStore();

  const [headerMeta, setHeaderMeta] = useState(null);
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("ALL");
  const [stockModal, setStockModal] = useState(false);
  const [menuItems, setMenuItems] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [prepChoices, setPrepChoices] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const isStandalone = mode === "kds" && Boolean(kdsToken);

  const loadKitchenQueue = useCallback(async () => {
    try {
      if (isStandalone) {
        const data = await apiRequest(`/public/kds/${kdsToken}`);
        setHeaderMeta({
          restaurantName: data.restaurant?.name,
          branchName: data.branch?.name
        });
        setOrders(data.orders || []);
        setMenuItems(data.menuItems || []);
        setLoadError("");
      } else {
        const data = await apiRequest("/kitchen/orders");
        setOrders(data || []);
        setLoadError("");
      }
    } catch (err) {
      setLoadError(err.message);
      pushToast({ title: "KDS sync error", description: err.message, tone: "error" });
    }
  }, [isStandalone, kdsToken, pushToast]);

  const loadMenuFor86 = useCallback(async () => {
    try {
      if (isStandalone) {
        const data = await apiRequest(`/public/kds/${kdsToken}`);
        setMenuItems(data.menuItems || []);
      } else {
        const data = await apiRequest("/menu");
        setMenuItems(data.items || []);
      }
    } catch {}
  }, [isStandalone, kdsToken]);

  useEffect(() => {
    loadKitchenQueue();
    const timer = setInterval(loadKitchenQueue, 30000);
    return () => clearInterval(timer);
  }, [loadKitchenQueue, branchId]);

  const { connected } = useRealtime({
    kdsToken: isStandalone ? kdsToken : null,
    deps: [branchId, kdsToken],
    onSync: loadKitchenQueue,
    handlers: {
      "order:created": ({ order }) => {
        pushToast({
          title: `New Order • Table ${order.tableId?.tableNumber || ""}`,
          description: `${order.orderNumber} (${order.items?.length || 0} dishes)`
        });
        loadKitchenQueue();
      },
      "order:updated": () => loadKitchenQueue(),
      "order:item-ready": () => loadKitchenQueue(),
      "order:served": () => loadKitchenQueue(),
      "payment:completed": () => loadKitchenQueue(),
      "menu:availability-updated": () => loadMenuFor86(),
      "menu:updated": () => loadMenuFor86()
    }
  });

  async function updateTicketStatus(orderId, status, estimatedPrepMins = null) {
    try {
      const path = isStandalone
        ? `/public/kds/${kdsToken}/orders/${orderId}/status`
        : `/kitchen/orders/${orderId}/status`;
      await apiRequest(path, {
        method: "PATCH",
        body: estimatedPrepMins ? { status, estimatedPrepMins } : { status }
      });
      loadKitchenQueue();
      pushToast({
        title:
          status === "Ready"
            ? "Order marked Ready — Waiters & Managers notified!"
            : estimatedPrepMins
            ? `Cooking started • ~${estimatedPrepMins} min ETA sent to Table`
            : `Ticket marked ${status}`,
        tone: status === "Ready" ? "success" : "default"
      });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function toggleDishReady(orderId, item) {
    const nextStatus = item.status === "ready" ? "preparing" : "ready";
    try {
      const path = isStandalone
        ? `/public/kds/${kdsToken}/orders/${orderId}/items/${item._id}`
        : `/kitchen/orders/${orderId}/items/${item._id}`;
      await apiRequest(path, {
        method: "PATCH",
        body: { status: nextStatus }
      });
      loadKitchenQueue();
      if (nextStatus === "ready") {
        pushToast({
          title: `${item.name} marked Ready`,
          description: "Waiters & Managers notified",
          tone: "success"
        });
      }
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function toggleStock86(item) {
    try {
      const path = isStandalone
        ? `/public/kds/${kdsToken}/menu/${item._id}/availability`
        : `/menu/items/${item._id}/availability`;
      await apiRequest(path, {
        method: "PATCH",
        body: { isAvailable: !item.isAvailable }
      });
      loadMenuFor86();
      pushToast({
        title: `${item.name} is now ${!item.isAvailable ? "In Stock" : "86'd (Sold Out)"}`
      });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  if (loadError && isStandalone) {
    return (
      <Card className="mx-auto mt-12 max-w-md p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">Kitchen Display Unavailable</h2>
        <p className="mt-1 text-xs text-slate-500">{loadError}</p>
      </Card>
    );
  }

  const filteredOrders = filter === "ALL" ? orders : orders.filter((o) => o.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {headerMeta?.restaurantName
                ? `${headerMeta.restaurantName} — Kitchen Display`
                : "Kitchen Display System"}
            </h1>
            <p className="text-xs text-slate-500">
              {headerMeta?.branchName ? `${headerMeta.branchName} • ` : ""}
              Live preparation queue • Tap a dish or <strong>Mark All Ready</strong> to notify
              waiters &amp; managers
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              loadMenuFor86();
              setStockModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <AlertOctagon className="h-3.5 w-3.5 text-amber-600" />
            86 / Item Stock
          </button>
          <LiveIndicator connected={connected} />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "ALL", label: `All Active (${orders.length})` },
          {
            id: "Confirmed",
            label: `New (${orders.filter((o) => o.status === "Confirmed").length})`
          },
          {
            id: "Preparing",
            label: `Preparing (${orders.filter((o) => o.status === "Preparing").length})`
          },
          { id: "Ready", label: `Ready (${orders.filter((o) => o.status === "Ready").length})` }
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-xl border px-4 py-2 text-xs font-medium transition ${
              filter === f.id
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Ticket Grid */}
      {filteredOrders.length === 0 ? (
        <Card className="p-14 text-center">
          <ChefHat className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">Kitchen queue is clear</p>
          <p className="text-xs text-slate-400">
            New QR and waiter orders will appear here automatically in real time.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredOrders.map((ord) => {
            const elapsed = getElapsedMinutes(ord.createdAt);
            const isDelayed = elapsed >= 20 && ord.status !== "Ready";

            return (
              <Card key={ord._id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-bold text-slate-900">
                          Table {ord.tableId?.tableNumber || "—"}
                        </span>
                        <StatusBadge status={ord.status} />
                        {ord.isPaid ? (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                            PAID
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {ord.orderNumber} • {ord.source.toUpperCase()} • Waiter:{" "}
                        {ord.waiterId?.name || "Unassigned"}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {ord.status === "Preparing" ? (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          {getRemainingMinutes(ord, nowMs) > 0
                            ? `~${getRemainingMinutes(ord, nowMs)}m left`
                            : "Due now"}
                        </span>
                      ) : null}
                      <div
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                          isDelayed
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-slate-200 bg-slate-50 text-slate-600"
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {elapsed}m
                      </div>
                    </div>
                  </div>

                  {ord.specialInstructions ? (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <strong>Note:</strong> {ord.specialInstructions}
                    </div>
                  ) : null}

                  <div className="mt-3 space-y-2">
                    {ord.items.map((item) => {
                      const done = item.status === "ready" || item.status === "served";
                      const cancelled = item.status === "cancelled";
                      return (
                        <button
                          key={item._id}
                          type="button"
                          disabled={cancelled}
                          onClick={() => toggleDishReady(ord._id, item)}
                          className={`flex w-full items-start justify-between rounded-xl border p-3 text-left transition ${
                            cancelled
                              ? "border-rose-100 bg-rose-50/40 opacity-60"
                              : done
                              ? "border-emerald-200 bg-emerald-50/70"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                done
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                              {done ? <Check className="h-3.5 w-3.5" /> : null}
                            </div>
                            <div>
                              <div
                                className={`text-sm font-semibold ${
                                  done || cancelled
                                    ? "line-through text-slate-500"
                                    : "text-slate-900"
                                }`}
                              >
                                {item.quantity}× {item.name}
                              </div>
                              {item.selectedAddons?.length ? (
                                <div className="text-xs text-slate-500">
                                  + {item.selectedAddons.map((a) => a.name).join(", ")}
                                </div>
                              ) : null}
                              {item.notes ? (
                                <div className="text-xs italic text-amber-700">“{item.notes}”</div>
                              ) : null}
                            </div>
                          </div>
                          <DietaryDot type={item.dietaryType} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {ord.status !== "Ready" ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                    <span className="text-[11px] font-medium text-slate-500">Cooking ETA</span>
                    <div className="flex flex-wrap gap-1">
                      {[5, 10, 15, 20, 30].map((mins) => {
                        const selectedMins =
                          prepChoices[ord._id] ?? Number(ord.estimatedPrepMins || 15);
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => {
                              setPrepChoices((prev) => ({ ...prev, [ord._id]: mins }));
                              if (ord.status === "Preparing") {
                                updateTicketStatus(ord._id, "Preparing", mins);
                              }
                            }}
                            className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                              selectedMins === mins
                                ? "bg-slate-900 text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {mins}m
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3.5">
                  {ord.status === "Confirmed" || ord.status === "Created" ? (
                    <button
                      onClick={() =>
                        updateTicketStatus(
                          ord._id,
                          "Preparing",
                          prepChoices[ord._id] ?? Number(ord.estimatedPrepMins || 15)
                        )
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Flame className="h-3.5 w-3.5 text-amber-400" />
                      Start ({prepChoices[ord._id] ?? Number(ord.estimatedPrepMins || 15)}m)
                    </button>
                  ) : null}

                  {ord.status !== "Ready" ? (
                    <button
                      onClick={() => updateTicketStatus(ord._id, "Ready")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Mark All Ready
                    </button>
                  ) : (
                    <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-center text-xs font-semibold text-emerald-700">
                      Ready — Waiter &amp; Manager Notified
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Quick 86 Stock Drawer/Modal */}
      <Modal
        open={stockModal}
        onClose={() => setStockModal(false)}
        title="Kitchen Stock Control (86 Items)"
      >
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {menuItems.map((item) => (
            <div
              key={item._id}
              className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
            >
              <span className="text-sm font-medium text-slate-900">{item.name}</span>
              <button
                onClick={() => toggleStock86(item)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  item.isAvailable
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {item.isAvailable ? "Available" : "Sold Out"}
              </button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
