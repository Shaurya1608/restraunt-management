"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Receipt,
  Sparkles,
  BellRing,
  Check,
  Plus,
  ExternalLink,
  CreditCard,
  Banknote,
  Smartphone,
  TrendingUp,
  ShoppingBag,
  Utensils,
  RefreshCw,
  QrCode,
  Download,
  Clock,
  History
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useAuthStore } from "@/features/authentication/authStore";
import { useRealtime } from "@/hooks/useRealtime";
import { formatCookingStatusLine, getRemainingMinutes } from "@/lib/eta";
import {
  Card,
  StatCard,
  StatusBadge,
  DietaryDot,
  LiveIndicator,
  Modal,
  useToastStore
} from "@/components/ui/primitives";

export default function ManagerFloorPage() {
  const { restaurant, activeBranch } = useAuthStore();
  const { pushToast } = useToastStore();

  const [tables, setTables] = useState([]);
  const [waiters, setWaiters] = useState([]);
  const [orders, setOrders] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [dailyDesk, setDailyDesk] = useState(null);
  const [zoneFilter, setZoneFilter] = useState("ALL");
  const [deskTab, setDeskTab] = useState("floor");

  const [selectedTable, setSelectedTable] = useState(null);
  const [inspectorTab, setInspectorTab] = useState("live");
  const [tableHistory, setTableHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [activeBill, setActiveBill] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [discountInput, setDiscountInput] = useState(0);
  const [guestCountInput, setGuestCountInput] = useState(2);
  const [guestNameInput, setGuestNameInput] = useState("");

  // Assisted POS Order Modal
  const [posModal, setPosModal] = useState(false);
  const [posCart, setPosCart] = useState({});

  // Quick Add Table Modal (for Reception/Manager when setting up floor)
  const [tableModal, setTableModal] = useState(false);
  const [qrPreview, setQrPreview] = useState(null);
  const [tableForm, setTableForm] = useState({
    tableNumber: "",
    zone: "Main Hall",
    capacity: 4,
    assignedWaiterId: ""
  });

  const symbol = restaurant?.currencySymbol || "₹";

  const loadFloorData = useCallback(async () => {
    try {
      const [tbls, wtrs, ords, srs, menuData, deskData] = await Promise.all([
        apiRequest("/tables?scope=branch"),
        apiRequest("/staff/waiters"),
        apiRequest("/orders?activeOnly=true"),
        apiRequest("/service-requests"),
        apiRequest("/menu"),
        apiRequest("/analytics/daily-desk")
      ]);
      setTables(tbls || []);
      setWaiters(wtrs || []);
      setOrders(ords || []);
      setServiceRequests(srs || []);
      setMenuItems((menuData.items || []).filter((i) => i.isAvailable));
      setDailyDesk(deskData || null);
    } catch (err) {
      pushToast({ title: "Failed to load floor desk", description: err.message, tone: "error" });
    }
  }, [pushToast]);

  useEffect(() => {
    loadFloorData();
  }, [loadFloorData, activeBranch?.id]);

  const loadTableBill = useCallback(async (tableId) => {
    try {
      const bill = await apiRequest(`/bills/table/${tableId}/active`);
      setActiveBill(bill);
    } catch {
      setActiveBill(null);
    }
  }, []);

  const loadTableHistory = useCallback(async (tableId) => {
    if (!tableId) return;
    setHistoryLoading(true);
    try {
      const data = await apiRequest(`/tables/${tableId}/history`);
      setTableHistory(data);
    } catch (err) {
      pushToast({ title: "Could not load table history", description: err.message, tone: "error" });
    } finally {
      setHistoryLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (selectedTable?._id) {
      loadTableBill(selectedTable._id);
      if (inspectorTab === "history") {
        loadTableHistory(selectedTable._id);
      }
    } else {
      setActiveBill(null);
      setTableHistory(null);
    }
  }, [selectedTable?._id, inspectorTab, loadTableBill, loadTableHistory]);

  const { connected } = useRealtime({
    deps: [activeBranch?.id],
    onSync: loadFloorData,
    handlers: {
      "order:created": ({ order, table }) => {
        pushToast({
          title: `New Order ${order.orderNumber}`,
          description: `Table ${order.tableId?.tableNumber || ""}`
        });
        loadFloorData();
        if (selectedTable && table && table._id === selectedTable._id) {
          setSelectedTable(table);
        }
      },
      "order:updated": () => loadFloorData(),
      "order:item-ready": () => loadFloorData(),
      "order:served": () => loadFloorData(),
      "table:created": () => loadFloorData(),
      "table:status-updated": ({ table }) => {
        setTables((prev) => prev.map((t) => (t._id === table._id ? table : t)));
        setSelectedTable((curr) => (curr && curr._id === table._id ? table : curr));
        loadFloorData();
      },
      "table:assigned": ({ table }) => {
        setTables((prev) => prev.map((t) => (t._id === table._id ? table : t)));
        setSelectedTable((curr) => (curr && curr._id === table._id ? table : curr));
        loadFloorData();
      },
      "service:requested": ({ serviceRequest }) => {
        pushToast({
          title: `Guest Request • Table ${serviceRequest.tableId?.tableNumber || ""}`,
          description: serviceRequest.type.replace("_", " ").toUpperCase()
        });
        loadFloorData();
      },
      "service:updated": () => loadFloorData(),
      "bill:generated": ({ bill, table }) => {
        pushToast({
          title: `Bill ${bill.billNumber} Auto-Synced`,
          description: `Table ${table?.tableNumber || ""} • ${symbol}${bill.grandTotal}`
        });
        loadFloorData();
        if (selectedTable && table?._id === selectedTable._id) {
          setActiveBill(bill);
          setSelectedTable(table);
        }
      },
      "payment:completed": ({ table, payment }) => {
        pushToast({
          title: `Payment Synced (${payment?.method?.toUpperCase() || "PAID"})`,
          description: `${symbol}${payment?.amount || ""}`,
          tone: "success"
        });
        loadFloorData();
        if (selectedTable && table?._id === selectedTable._id) {
          setActiveBill(null);
          setSelectedTable(table);
        }
      },
      "menu:availability-updated": () => loadFloorData(),
      "menu:updated": () => loadFloorData()
    }
  });

  const zones = ["ALL", ...new Set(tables.map((t) => t.zone))];
  const visibleTables =
    zoneFilter === "ALL" ? tables : tables.filter((t) => t.zone === zoneFilter);

  const selectedTableOrders = selectedTable
    ? orders.filter((o) => (o.tableId?._id || o.tableId) === selectedTable._id)
    : [];

  const tableMetrics = dailyDesk?.tableMetrics || {};
  const todaysBills = dailyDesk?.todaysBills || [];
  const todaysPayments = dailyDesk?.todaysPayments || [];
  const topItemsToday = dailyDesk?.topItemsToday || [];

  async function handleCreateTable(e) {
    e.preventDefault();
    try {
      await apiRequest("/tables", {
        method: "POST",
        body: {
          tableNumber: tableForm.tableNumber,
          zone: tableForm.zone,
          capacity: Number(tableForm.capacity),
          assignedWaiterId: tableForm.assignedWaiterId || null
        }
      });
      setTableModal(false);
      setTableForm({ tableNumber: "", zone: "Main Hall", capacity: 4, assignedWaiterId: "" });
      loadFloorData();
      pushToast({ title: "Table created with QR link", tone: "success" });
    } catch (err) {
      pushToast({ title: "Could not create table", description: err.message, tone: "error" });
    }
  }

  async function openQrModal(tableId) {
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const data = await apiRequest(
        `/tables/${tableId}/qr${origin ? `?origin=${encodeURIComponent(origin)}` : ""}`
      );
      setQrPreview(data);
    } catch (err) {
      pushToast({ title: "Could not load QR", description: err.message, tone: "error" });
    }
  }

  async function handleAssignWaiter(tableId, waiterId) {
    try {
      const updated = await apiRequest(`/tables/${tableId}/assign`, {
        method: "PATCH",
        body: { waiterId: waiterId || null }
      });
      setSelectedTable(updated);
      loadFloorData();
      pushToast({ title: "Waiter assignment updated", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleTableStatus(tableId, status, extra = {}) {
    try {
      const updated = await apiRequest(`/tables/${tableId}/status`, {
        method: "PATCH",
        body: { status, ...extra }
      });
      setSelectedTable(updated);
      loadFloorData();
      pushToast({ title: `Table ${updated.tableNumber} → ${status}`, tone: "success" });
    } catch (err) {
      pushToast({ title: "Status transition blocked", description: err.message, tone: "error" });
    }
  }

  async function handleGenerateBill(tableIdOverride = null) {
    const targetId = tableIdOverride || selectedTable?._id;
    if (!targetId) return;
    try {
      const bill = await apiRequest("/bills/generate", {
        method: "POST",
        body: {
          tableId: targetId,
          discountAmount: tableIdOverride ? 0 : Number(discountInput) || 0
        }
      });
      if (!tableIdOverride || selectedTable?._id === targetId) {
        setActiveBill(bill);
      }
      loadFloorData();
      pushToast({ title: `Bill ${bill.billNumber} generated`, tone: "success" });
    } catch (err) {
      pushToast({ title: "Cannot generate bill", description: err.message, tone: "error" });
    }
  }

  async function handleManualSettle(method, billOverride = null) {
    const targetBill = billOverride || activeBill;
    if (!targetBill) return;
    try {
      await apiRequest("/payments/manual", {
        method: "POST",
        body: { billId: targetBill._id, method }
      });
      if (!billOverride || activeBill?._id === targetBill._id) {
        setActiveBill(null);
      }
      loadFloorData();
      pushToast({
        title: `Bill ${targetBill.billNumber} settled (${method.toUpperCase()})`,
        description: "Table moved to Cleaning",
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Payment error", description: err.message, tone: "error" });
    }
  }

  async function handleCancelOrder(orderId) {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: { status: "Cancelled" }
      });
      loadFloorData();
      if (selectedTable?._id) loadTableBill(selectedTable._id);
      pushToast({ title: "Order cancelled & kitchen/bill synced" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleCancelOrderItem(orderId, itemId) {
    try {
      await apiRequest(`/orders/${orderId}/items/${itemId}`, {
        method: "PATCH",
        body: { status: "cancelled" }
      });
      loadFloorData();
      if (selectedTable?._id) loadTableBill(selectedTable._id);
      pushToast({ title: "Item removed & bill updated" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleResolveRequest(requestId, status = "resolved") {
    try {
      await apiRequest(`/service-requests/${requestId}`, {
        method: "PATCH",
        body: { status }
      });
      loadFloorData();
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function submitPosOrder() {
    if (!selectedTable) return;
    const items = Object.entries(posCart)
      .filter(([, qty]) => qty > 0)
      .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
    if (!items.length) return;

    try {
      await apiRequest("/orders", {
        method: "POST",
        body: {
          tableId: selectedTable._id,
          customerName: selectedTable.activeSessionId?.guestName || "Walk-in Guest",
          items
        }
      });
      setPosCart({});
      setPosModal(false);
      loadFloorData();
      pushToast({ title: "Order sent to Kitchen", tone: "success" });
    } catch (err) {
      pushToast({ title: "Order error", description: err.message, tone: "error" });
    }
  }

  const topDish = topItemsToday[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Reception &amp; Live Service Desk
          </h1>
          <p className="text-sm text-slate-500">
            Real-time daily income, guests, table orders &amp; costs, waiter assignments, and
            synced bills/payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeBranch?.kdsToken ? (
            <Link
              href={`/kds/${activeBranch.kdsToken}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Kitchen Screen
            </Link>
          ) : null}
          <button
            onClick={() => setTableModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Table
          </button>
          <button
            onClick={loadFloorData}
            title="Refresh Desk"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </button>
          <LiveIndicator connected={connected} />
        </div>
      </div>

      {/* Daily Reception KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Daily Income (Settled)"
          value={`${symbol}${(dailyDesk?.dailyIncome || 0).toLocaleString()}`}
          hint={`Active unpaid tables: ${symbol}${(dailyDesk?.activeUnpaidTotal || 0).toLocaleString()}`}
          icon={TrendingUp}
        />
        <StatCard
          label="Customers Today"
          value={dailyDesk?.customersToday ?? 0}
          hint={`${dailyDesk?.sessionsTodayCount ?? 0} parties • ${dailyDesk?.activeGuestsNow ?? 0} dining now`}
          icon={Users}
        />
        <StatCard
          label="Orders Today"
          value={dailyDesk?.ordersTodayCount ?? 0}
          hint={`${orders.length} active orders on floor`}
          icon={ShoppingBag}
        />
        <StatCard
          label="Most Ordered Today"
          value={topDish ? topDish.name : "No orders yet"}
          hint={
            topDish
              ? `${topDish.quantitySold} ordered • ${symbol}${topDish.revenue.toLocaleString()}`
              : "Updates live as orders arrive"
          }
          icon={Utensils}
        />
      </div>

      {/* Desk Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {[
            { id: "floor", label: `Floor Plan (${tables.length})` },
            { id: "ledger", label: "Table Orders & Waiters" },
            { id: "payments", label: `Bills & Payment Sync (${todaysBills.length})` },
            { id: "foods", label: `Most Ordered Food (${topItemsToday.length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setDeskTab(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                deskTab === tab.id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          <span>
            Available:{" "}
            <strong className="text-emerald-700">
              {tables.filter((t) => t.status === "Available").length}
            </strong>
          </span>
          <span>•</span>
          <span>
            Active Service:{" "}
            <strong className="text-sky-700">
              {
                tables.filter((t) =>
                  ["Occupied", "Ordering", "Serving", "BillRequested", "PaymentPending"].includes(
                    t.status
                  )
                ).length
              }
            </strong>
          </span>
          <span>•</span>
          <span>
            Cleaning:{" "}
            <strong className="text-orange-700">
              {tables.filter((t) => t.status === "Cleaning").length}
            </strong>
          </span>
        </div>
      </div>

      {deskTab === "floor" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left 2 Cols: Zone Filter + Floor Plan Grid */}
          <div className="space-y-4 lg:col-span-2">
            {tables.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {zones.map((z) => (
                  <button
                    key={z}
                    onClick={() => setZoneFilter(z)}
                    className={`rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
                      zoneFilter === z
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {z === "ALL" ? "All Zones" : z}
                  </button>
                ))}
              </div>
            ) : null}

            {tables.length === 0 ? (
              <Card className="p-10 text-center">
                <h2 className="text-base font-semibold text-slate-900">No Tables Created Yet</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Add your dining tables here (or in Admin → Tables &amp; QRs) to start seating
                  guests, assigning waiters, and generating QR codes.
                </p>
                <button
                  onClick={() => setTableModal(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create First Table
                </button>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                {visibleTables.map((tbl) => {
                  const stats = tableMetrics[tbl._id] || {
                    activeOrdersCount: 0,
                    activeSubtotal: 0,
                    todayOrdersCount: 0,
                    todaySpent: 0
                  };
                  const tblBill = todaysBills.find(
                    (b) =>
                      (b.tableId?._id || b.tableId) === tbl._id &&
                      ["unpaid", "partial"].includes(b.status)
                  );
                  const preparingOrder = orders.find(
                    (o) =>
                      (o.tableId?._id || o.tableId) === tbl._id && o.status === "Preparing"
                  );
                  const isSelected = selectedTable?._id === tbl._id;
                  return (
                    <button
                      key={tbl._id}
                      onClick={() => setSelectedTable(tbl)}
                      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:shadow-md ${
                        isSelected
                          ? "border-slate-900 ring-2 ring-slate-900/10"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-semibold text-slate-900">
                            {tbl.tableNumber}
                          </span>
                          <StatusBadge status={tbl.status} />
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {tbl.zone} • {tbl.capacity} seats
                        </div>
                        {preparingOrder ? (
                          <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            <Clock className="h-3 w-3" />
                            Cooking • ~{getRemainingMinutes(preparingOrder, nowMs)}m left
                          </div>
                        ) : null}
                      </div>

                      <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Waiter</span>
                          <span className="font-medium text-slate-900">
                            {tbl.assignedWaiterId?.name || "Unassigned"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Active / Today Orders</span>
                          <span className="font-semibold text-slate-900">
                            {stats.activeOrdersCount} / {stats.todayOrdersCount}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>{tblBill ? "Billed Total" : "Running Cost"}</span>
                          <span className="font-semibold text-slate-900">
                            {symbol}
                            {(tblBill ? tblBill.grandTotal : stats.activeSubtotal).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Selected Table Inspector + Live Guest Calls */}
          <div className="space-y-5">
            {selectedTable ? (
              <Card className="p-5">
                <div className="flex items-start justify-between border-b border-slate-100 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">
                        Table {selectedTable.tableNumber}
                      </h2>
                      <StatusBadge status={selectedTable.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {selectedTable.zone} • Capacity {selectedTable.capacity}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openQrModal(selectedTable._id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <QrCode className="h-3 w-3" />
                      QR Code
                    </button>
                    <Link
                      href={`/order/${selectedTable.qrToken}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Menu
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                {/* Inspector Mode Switch: Live Session vs Persistent Table DB History */}
                <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-medium">
                  <button
                    onClick={() => setInspectorTab("live")}
                    className={`rounded-lg py-1.5 transition ${
                      inspectorTab === "live"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Live Session
                  </button>
                  <button
                    onClick={() => {
                      setInspectorTab("history");
                      loadTableHistory(selectedTable._id);
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
                      inspectorTab === "history"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <History className="h-3 w-3" />
                    Table DB History
                  </button>
                </div>

                {inspectorTab === "history" ? (
                  <div className="mt-4 space-y-3">
                    {historyLoading ? (
                      <p className="py-6 text-center text-xs text-slate-400">
                        Loading table database record...
                      </p>
                    ) : tableHistory ? (
                      <>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                            <div className="text-[10px] text-slate-500">Visits</div>
                            <div className="text-sm font-semibold text-slate-900">
                              {tableHistory.sessions?.length || 0}
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                            <div className="text-[10px] text-slate-500">Orders</div>
                            <div className="text-sm font-semibold text-slate-900">
                              {tableHistory.orders?.length || 0}
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                            <div className="text-[10px] text-slate-500">Settled</div>
                            <div className="text-sm font-semibold text-emerald-700">
                              {symbol}
                              {(tableHistory.payments || [])
                                .filter((p) => p.status === "completed")
                                .reduce((acc, p) => acc + (p.amount || 0), 0)
                                .toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            Stored Orders ({tableHistory.orders?.length || 0})
                          </div>
                          {tableHistory.orders?.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
                              No orders stored for {selectedTable.tableNumber} yet.
                            </p>
                          ) : (
                            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                              {tableHistory.orders.map((ord) => (
                                <div
                                  key={ord._id}
                                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-slate-900">
                                      {ord.orderNumber}
                                    </span>
                                    <StatusBadge status={ord.status} />
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-500">
                                    {ord.customerName} •{" "}
                                    {new Date(ord.createdAt).toLocaleString()}
                                  </div>
                                  <div className="mt-1 flex items-center justify-between text-[11px]">
                                    <span className="text-slate-600">
                                      {ord.items
                                        ?.map((it) => `${it.quantity}× ${it.name}`)
                                        .join(", ")}
                                    </span>
                                    <span className="font-semibold text-slate-900">
                                      {symbol}
                                      {ord.subtotal}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : (
                  <>
                {/* Waiter Assignment */}
                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-600">
                    Assigned Waiter
                  </label>
                  <select
                    value={
                      selectedTable.assignedWaiterId?._id || selectedTable.assignedWaiterId || ""
                    }
                    onChange={(e) => handleAssignWaiter(selectedTable._id, e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    <option value="">Unassigned</option>
                    {waiters.map((w) => (
                      <option key={w.userId} value={w.userId}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTable.status === "Available" ? (
                  <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-semibold text-slate-800">Seat Walk-In Guests</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Guest name"
                        value={guestNameInput}
                        onChange={(e) => setGuestNameInput(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={1}
                        max={selectedTable.capacity + 4}
                        value={guestCountInput}
                        onChange={(e) => setGuestCountInput(Number(e.target.value))}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      onClick={() =>
                        handleTableStatus(selectedTable._id, "Occupied", {
                          guestName: guestNameInput || "Walk-in Guest",
                          guestCount: guestCountInput
                        })
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Seat Guests Now
                    </button>
                  </div>
                ) : null}

                {selectedTable.status === "Cleaning" ? (
                  <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-3.5">
                    <p className="text-xs text-orange-800">
                      Payment is complete and session is closed. Confirm once table is sanitized.
                    </p>
                    <button
                      onClick={() => handleTableStatus(selectedTable._id, "Available")}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Mark Table Clean &amp; Available
                    </button>
                  </div>
                ) : null}

                {selectedTable.status !== "Available" && selectedTable.status !== "Cleaning" ? (
                  <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Session Orders ({selectedTableOrders.length})
                      </span>
                      <button
                        onClick={() => setPosModal(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                      >
                        <Plus className="h-3 w-3" />
                        Add Order
                      </button>
                    </div>

                    {selectedTableOrders.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
                        No orders placed yet in this session.
                      </p>
                    ) : (
                      <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                        {selectedTableOrders.map((ord) => (
                          <div
                            key={ord._id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {ord.orderNumber}
                                </span>
                                <div className="text-[11px] font-medium text-amber-700">
                                  {formatCookingStatusLine(ord, nowMs)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <StatusBadge status={ord.status} />
                                {["Created", "Confirmed", "Preparing", "Ready"].includes(ord.status) ? (
                                  <button
                                    onClick={() => handleCancelOrder(ord._id)}
                                    className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                                  >
                                    Cancel
                                  </button>
                                ) : null}
                              </div>
                            </div>
                            <ul className="mt-1.5 space-y-1 text-slate-600">
                              {ord.items.map((it) => (
                                <li key={it._id} className="flex items-center justify-between gap-2">
                                  <span
                                    className={
                                      it.status === "cancelled" ? "line-through text-slate-400" : ""
                                    }
                                  >
                                    {it.quantity}× {it.name}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span>
                                      {symbol}
                                      {it.status === "cancelled" ? 0 : it.lineTotal}
                                    </span>
                                    {it.status !== "cancelled" &&
                                    !["Paid", "Completed", "Cancelled"].includes(ord.status) ? (
                                      <button
                                        onClick={() => handleCancelOrderItem(ord._id, it._id)}
                                        title="Cancel this dish"
                                        className="rounded px-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                                      >
                                        ×
                                      </button>
                                    ) : null}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedTableOrders.length > 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900">
                            Consolidated Session Bill
                          </span>
                          {activeBill ? <StatusBadge status={activeBill.status} /> : null}
                        </div>

                        {activeBill ? (
                          <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                            <div className="flex justify-between">
                              <span>Subtotal</span>
                              <span>
                                {symbol}
                                {activeBill.subtotal}
                              </span>
                            </div>
                            {activeBill.discountAmount > 0 ? (
                              <div className="flex justify-between text-emerald-700">
                                <span>Discount</span>
                                <span>
                                  -{symbol}
                                  {activeBill.discountAmount}
                                </span>
                              </div>
                            ) : null}
                            <div className="flex justify-between">
                              <span>
                                {activeBill.taxName} ({activeBill.taxPercentage}%)
                              </span>
                              <span>
                                {symbol}
                                {activeBill.taxAmount}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>Service ({activeBill.serviceChargePercentage}%)</span>
                              <span>
                                {symbol}
                                {activeBill.serviceChargeAmount}
                              </span>
                            </div>
                            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-semibold text-slate-900">
                              <span>Grand Total</span>
                              <span>
                                {symbol}
                                {activeBill.grandTotal}
                              </span>
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-1.5 pt-1">
                              <button
                                onClick={() => handleManualSettle("cash")}
                                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Banknote className="h-3.5 w-3.5" />
                                Cash
                              </button>
                              <button
                                onClick={() => handleManualSettle("card")}
                                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Card
                              </button>
                              <button
                                onClick={() => handleManualSettle("upi")}
                                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                              >
                                <Smartphone className="h-3.5 w-3.5" />
                                UPI
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2.5 space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                placeholder="Discount ₹"
                                value={discountInput || ""}
                                onChange={(e) => setDiscountInput(e.target.value)}
                                className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                              <button
                                onClick={() => handleGenerateBill()}
                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-medium text-white hover:bg-slate-800"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                Generate Bill
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                  </>
                )}
              </Card>
            ) : null}

            {/* Live Guest Calls */}
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-rose-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Guest Calls ({serviceRequests.length})
                </h2>
              </div>

              <div className="mt-3 space-y-2.5">
                {serviceRequests.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    All guest table calls are resolved.
                  </p>
                ) : (
                  serviceRequests.map((sr) => (
                    <div
                      key={sr._id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            Table {sr.tableId?.tableNumber || "—"}
                          </span>
                          <StatusBadge status={sr.type} />
                        </div>
                        {sr.note ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">{sr.note}</p>
                        ) : null}
                      </div>
                      <button
                        onClick={() => handleResolveRequest(sr._id, "resolved")}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        <Check className="h-3 w-3" />
                        Done
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {deskTab === "ledger" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Daily Table Orders, Running Costs &amp; Assigned Waiters
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Table</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Assigned Waiter</th>
                  <th className="px-5 py-3">Active Orders</th>
                  <th className="px-5 py-3">Today Orders</th>
                  <th className="px-5 py-3">Active Subtotal</th>
                  <th className="px-5 py-3">Today Total</th>
                  <th className="px-5 py-3 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tables.map((tbl) => {
                  const st = tableMetrics[tbl._id] || {
                    activeOrdersCount: 0,
                    activeSubtotal: 0,
                    todayOrdersCount: 0,
                    todaySpent: 0
                  };
                  return (
                    <tr key={tbl._id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {tbl.tableNumber}{" "}
                        <span className="text-xs font-normal text-slate-500">({tbl.zone})</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={tbl.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-slate-700">
                        {tbl.assignedWaiterId?.name || "Unassigned"}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">
                        {st.activeOrdersCount}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{st.todayOrdersCount}</td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {symbol}
                        {st.activeSubtotal.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {symbol}
                        {st.todaySpent.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {st.activeOrdersCount > 0 && tbl.status !== "PaymentPending" ? (
                          <button
                            onClick={() => handleGenerateBill(tbl._id)}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Generate Bill
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedTable(tbl);
                              setDeskTab("floor");
                            }}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Inspect
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {deskTab === "payments" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <h2 className="text-sm font-semibold text-slate-900">
              Today&apos;s Generated &amp; Auto-Synced Bills ({todaysBills.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Bills auto-generate when guests request checkout or when Reception triggers billing.
            </p>
            <div className="mt-4 space-y-3">
              {todaysBills.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No bills generated today yet.
                </p>
              ) : (
                todaysBills.map((b) => (
                  <div
                    key={b._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {b.billNumber} • Table {b.tableId?.tableNumber || "—"}
                        </span>
                        <StatusBadge status={b.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {b.lineItems?.length || 0} item(s) •{" "}
                        {new Date(b.createdAt).toLocaleTimeString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {symbol}
                        {b.grandTotal}
                      </span>
                      {b.status !== "paid" ? (
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleManualSettle("cash", b)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          >
                            Cash
                          </button>
                          <button
                            onClick={() => handleManualSettle("upi", b)}
                            className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          >
                            UPI
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-semibold text-slate-900">
              Live Payment Sync Feed ({todaysPayments.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Synced automatically from QR Razorpay/Sandbox checkouts and Reception POS settlements.
            </p>
            <div className="mt-4 divide-y divide-slate-100">
              {todaysPayments.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No payments synced today yet.
                </p>
              ) : (
                todaysPayments.map((p) => (
                  <div key={p._id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <div className="font-medium text-slate-900">
                        {p.billId?.billNumber || "Bill"} • Table {p.tableId?.tableNumber || "—"}
                      </div>
                      <div className="text-xs text-slate-500 uppercase">
                        {p.method} ({p.provider}) • {new Date(p.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-slate-900">
                        {symbol}
                        {p.amount}
                      </span>
                      <StatusBadge status={p.status === "completed" ? "paid" : p.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {deskTab === "foods" ? (
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Most Ordered Foods Today ({topItemsToday.length})
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {topItemsToday.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Dishes ordered today will rank here in real time.
              </p>
            ) : (
              topItemsToday.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-medium text-slate-900">{item.name}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-slate-900">
                      {item.quantitySold} ordered
                    </div>
                    <div className="text-xs text-slate-500">
                      {symbol}
                      {item.revenue.toLocaleString()} revenue
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      ) : null}

      {/* Assisted Staff POS Order Modal */}
      <Modal
        open={posModal}
        onClose={() => setPosModal(false)}
        title={`Assisted Order — Table ${selectedTable?.tableNumber || ""}`}
        maxWidth="max-w-xl"
      >
        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {menuItems.map((item) => {
            const qty = posCart[item._id] || 0;
            return (
              <div
                key={item._id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
              >
                <div className="flex items-center gap-2.5">
                  <DietaryDot type={item.dietaryType} />
                  <div>
                    <div className="text-sm font-medium text-slate-900">{item.name}</div>
                    <div className="text-xs text-slate-500">
                      {symbol}
                      {item.price}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPosCart((c) => ({ ...c, [item._id]: Math.max(0, (c[item._id] || 0) - 1) }))
                    }
                    className="h-7 w-7 rounded-lg border border-slate-200 text-sm font-medium"
                  >
                    -
                  </button>
                  <span className="w-5 text-center text-xs font-semibold">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setPosCart((c) => ({ ...c, [item._id]: (c[item._id] || 0) + 1 }))}
                    className="h-7 w-7 rounded-lg bg-slate-900 text-sm font-medium text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <button
          onClick={submitPosOrder}
          className="mt-4 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Send Order to Kitchen
        </button>
      </Modal>

      {/* Quick Create Table Modal */}
      <Modal open={tableModal} onClose={() => setTableModal(false)} title="Create Dining Table">
        <form onSubmit={handleCreateTable} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Table Number</label>
              <input
                type="text"
                required
                placeholder="T01"
                value={tableForm.tableNumber}
                onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Capacity</label>
              <input
                type="number"
                min={1}
                max={30}
                value={tableForm.capacity}
                onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Zone</label>
            <input
              type="text"
              value={tableForm.zone}
              onChange={(e) => setTableForm({ ...tableForm, zone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Assigned Waiter</label>
            <select
              value={tableForm.assignedWaiterId}
              onChange={(e) => setTableForm({ ...tableForm, assignedWaiterId: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Unassigned</option>
              {waiters.map((w) => (
                <option key={w.userId} value={w.userId}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
          >
            Create Table &amp; Generate QR
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title={qrPreview ? `Table ${qrPreview.tableNumber} — Printable QR` : "QR Code"}
        maxWidth="max-w-sm"
      >
        {qrPreview ? (
          <div className="flex flex-col items-center text-center">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <img
                src={qrPreview.qrDataUrl}
                alt={`QR for ${qrPreview.tableNumber}`}
                className="h-56 w-56"
              />
            </div>
            <p className="mt-3 break-all text-xs font-mono text-slate-500">{qrPreview.orderUrl}</p>
            <div className="mt-4 flex w-full gap-2">
              <a
                href={qrPreview.qrDataUrl}
                download={`table-${qrPreview.tableNumber}-qr.png`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </a>
              <Link
                href={`/order/${qrPreview.qrToken}`}
                target="_blank"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white"
              >
                Open Menu
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
