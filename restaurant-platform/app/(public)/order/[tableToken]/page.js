"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  ShoppingBag,
  Search,
  BellRing,
  Droplets,
  Receipt,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  Minus,
  Sparkles
} from "lucide-react";
import { apiRequest } from "@/services/api";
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

export default function CustomerQrOrderPage() {
  const params = useParams();
  const tableToken = params?.tableToken;
  const { pushToast } = useToastStore();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sessionData, setSessionData] = useState(null);

  const [search, setSearch] = useState("");
  const [dietFilter, setDietFilter] = useState("ALL");
  const [activeCategory, setActiveCategory] = useState("ALL");

  // Cart items: [{ key, menuItem, quantity, selectedAddonNames, notes }]
  const [cart, setCart] = useState([]);
  const [customizingItem, setCustomizingItem] = useState(null);
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [itemNote, setItemNote] = useState("");

  const [cartOpen, setCartOpen] = useState(false);
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [paymentReceipt, setPaymentReceipt] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const loadTableSession = useCallback(async () => {
    if (!tableToken) return;
    try {
      const data = await apiRequest(`/public/table/${tableToken}`);
      setSessionData(data);
      setError("");
    } catch (err) {
      setError(err.message || "Invalid QR link");
    } finally {
      setLoading(false);
    }
  }, [tableToken]);

  useEffect(() => {
    loadTableSession();
  }, [loadTableSession]);

  const { connected } = useRealtime({
    qrToken: tableToken,
    deps: [tableToken],
    onSync: loadTableSession,
    handlers: {
      "order:created": () => loadTableSession(),
      "order:updated": () => loadTableSession(),
      "order:item-ready": ({ order }) => {
        pushToast({
          title: "Your food is ready!",
          description: `Order ${order.orderNumber} is coming to your table.`,
          tone: "success"
        });
        loadTableSession();
      },
      "order:served": () => {
        pushToast({ title: "Order served — Enjoy your meal!", tone: "success" });
        loadTableSession();
      },
      "table:status-updated": () => loadTableSession(),
      "service:requested": () => loadTableSession(),
      "service:updated": () => loadTableSession(),
      "bill:generated": () => {
        pushToast({ title: "Your table bill has been updated" });
        loadTableSession();
      },
      "payment:completed": ({ bill }) => {
        setPaymentReceipt(bill);
        loadTableSession();
      },
      "menu:availability-updated": () => loadTableSession(),
      "menu:updated": () => loadTableSession()
    }
  });

  const symbol = sessionData?.restaurant?.currencySymbol || "₹";

  const filteredItems = useMemo(() => {
    const list = sessionData?.items || [];
    return list.filter((item) => {
      if (activeCategory !== "ALL" && item.categoryId !== activeCategory) return false;
      if (dietFilter === "VEG" && !["veg", "vegan"].includes(item.dietaryType)) return false;
      if (dietFilter === "NON_VEG" && item.dietaryType !== "non-veg") return false;
      if (
        search.trim() &&
        !`${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [sessionData?.items, activeCategory, dietFilter, search]);

  function addItemToCart(menuItem, addons = [], notes = "") {
    const addonKey = [...addons].sort().join("|");
    const key = `${menuItem._id}::${addonKey}::${notes.trim()}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          menuItem,
          quantity: 1,
          selectedAddonNames: addons,
          notes: notes.trim()
        }
      ];
    });
    setCustomizingItem(null);
    setSelectedAddons([]);
    setItemNote("");
  }

  function updateCartQty(key, delta) {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }

  const cartTotals = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    for (const entry of cart) {
      const addonSum = entry.selectedAddonNames.reduce((acc, name) => {
        const found = entry.menuItem.addons?.find((a) => a.name === name);
        return acc + (found?.price || 0);
      }, 0);
      count += entry.quantity;
      subtotal += (entry.menuItem.price + addonSum) * entry.quantity;
    }
    return { count, subtotal };
  }, [cart]);

  async function placeQrOrder() {
    if (!cart.length) return;
    setSubmitting(true);
    try {
      await apiRequest(`/public/table/${tableToken}/orders`, {
        method: "POST",
        body: {
          customerName: customerName || "Table Guest",
          specialInstructions,
          items: cart.map((c) => ({
            menuItemId: c.menuItem._id,
            quantity: c.quantity,
            selectedAddonNames: c.selectedAddonNames,
            notes: c.notes
          }))
        }
      });
      setCart([]);
      setSpecialInstructions("");
      setCartOpen(false);
      setTrackerOpen(true);
      await loadTableSession();
      pushToast({
        title: "Order sent to Kitchen!",
        description: "Track preparation live below.",
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Could not place order", description: err.message, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function sendQuickRequest(type) {
    try {
      await apiRequest(`/public/table/${tableToken}/service-requests`, {
        method: "POST",
        body: { type }
      });
      await loadTableSession();
      pushToast({
        title:
          type === "water"
            ? "Water requested"
            : type === "call_waiter"
            ? "Waiter notified"
            : "Request sent to your waiter",
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Request failed", description: err.message, tone: "error" });
    }
  }

  async function cancelPendingOrder(orderId) {
    try {
      await apiRequest(`/public/table/${tableToken}/orders/${orderId}/cancel`, {
        method: "POST"
      });
      await loadTableSession();
      pushToast({ title: "Order cancelled", tone: "success" });
    } catch (err) {
      pushToast({ title: "Cannot cancel order", description: err.message, tone: "error" });
    }
  }

  async function openConsolidatedBill() {
    setSubmitting(true);
    try {
      await apiRequest(`/public/table/${tableToken}/bill`, { method: "POST" });
      await loadTableSession();
      setBillModalOpen(true);
    } catch (err) {
      pushToast({ title: "No billable orders yet", description: err.message, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOnlinePay() {
    setSubmitting(true);
    try {
      const intent = await apiRequest(`/public/table/${tableToken}/pay/create-intent`, {
        method: "POST"
      });

      if (intent.mode === "sandbox") {
        const verified = await apiRequest(`/public/table/${tableToken}/pay/verify`, {
          method: "POST",
          body: {
            providerOrderId: intent.providerOrderId,
            signature: intent.sandboxSignatureToken
          }
        });
        setPaymentReceipt(verified.bill);
        setBillModalOpen(false);
        await loadTableSession();
        pushToast({
          title: "Payment successful!",
          description: `Paid ${symbol}${verified.bill.grandTotal}`,
          tone: "success"
        });
        return;
      }

      pushToast({
        title: "Razorpay Order Created",
        description: `Order ID: ${intent.providerOrderId}`
      });
    } catch (err) {
      pushToast({ title: "Payment failed", description: err.message, tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
        Loading digital menu...
      </div>
    );
  }

  if (error || !sessionData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4">
        <Card className="max-w-sm p-6 text-center">
          <h1 className="text-base font-semibold text-slate-900">QR Link Unavailable</h1>
          <p className="mt-1 text-xs text-slate-500">{error}</p>
        </Card>
      </div>
    );
  }

  const { restaurant, branch, table, categories, orders = [], bill } = sessionData;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-28">
      {/* Top Restaurant & Table Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                {restaurant.name}
              </h1>
              <p className="text-xs text-slate-500">
                {branch?.name} • <strong>Table {table.tableNumber}</strong> ({table.zone})
              </p>
            </div>
            <div className="flex items-center gap-2">
              {orders.length > 0 ? (
                <button
                  onClick={() => setTrackerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-900 px-3 py-1 text-xs font-medium text-white"
                >
                  <Clock className="h-3 w-3" />
                  Orders ({orders.length})
                </button>
              ) : null}
              <LiveIndicator connected={connected} />
            </div>
          </div>

          {/* Search & Dietary Filters */}
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
              />
            </div>
            {["ALL", "VEG", "NON_VEG"].map((d) => (
              <button
                key={d}
                onClick={() => setDietFilter(d)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  dietFilter === d
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600"
                }`}
              >
                {d === "ALL" ? "All" : d === "VEG" ? "Veg" : "Non-Veg"}
              </button>
            ))}
          </div>

          {/* Category Scroller */}
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveCategory("ALL")}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                activeCategory === "ALL"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              All Dishes
            </button>
            {categories.map((cat) => (
              <button
                key={cat._id}
                onClick={() => setActiveCategory(cat._id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                  activeCategory === cat._id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        {/* Live Table Status & Cooking Countdown Banner */}
        {orders.filter((o) => o.status !== "Cancelled").length > 0 ? (
          <Card className="border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-semibold text-slate-900">
                  Table {table.tableNumber} • Live Food Status
                </span>
                <StatusBadge status={table.status} />
              </div>
              <button
                onClick={() => setTrackerOpen(true)}
                className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Manage / Details
              </button>
            </div>
            <div className="mt-2.5 space-y-2">
              {orders
                .filter((o) => o.status !== "Cancelled")
                .map((ord) => {
                  const minsLeft = getRemainingMinutes(ord, nowMs);
                  const isCooking = ord.status === "Preparing";
                  return (
                    <div
                      key={ord._id}
                      className={`rounded-xl border px-3 py-2.5 text-xs ${
                        ord.status === "Ready"
                          ? "border-emerald-200 bg-emerald-50/70"
                          : isCooking
                          ? "border-amber-200 bg-amber-50/70"
                          : "border-slate-200 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{ord.orderNumber}</span>
                          <StatusBadge status={ord.status} />
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            ord.status === "Ready"
                              ? "bg-emerald-600 text-white"
                              : isCooking
                              ? "bg-amber-600 text-white"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {isCooking
                            ? minsLeft > 0
                              ? `Cooking • ~${minsLeft} min left`
                              : "Finishing in kitchen"
                            : formatCookingStatusLine(ord, nowMs)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                        {ord.items
                          .filter((it) => it.status !== "cancelled")
                          .map((it) => (
                            <span
                              key={it._id}
                              className="rounded-lg border border-slate-200/80 bg-white px-2 py-0.5"
                            >
                              {it.quantity}× {it.name}
                              {it.status === "ready" ? " ✓" : ""}
                            </span>
                          ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          </Card>
        ) : null}

        {/* Paid Receipt Banner */}
        {paymentReceipt ? (
          <Card className="border-emerald-200 bg-emerald-50/80 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Payment Settled — Thank you for dining with us!
            </div>
            <p className="mt-1 text-xs text-emerald-800">
              Invoice {paymentReceipt.billNumber} • Paid {symbol}
              {paymentReceipt.grandTotal}
            </p>
          </Card>
        ) : null}

        {/* Table Quick Hospitality Actions */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => sendQuickRequest("call_waiter")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <BellRing className="h-3.5 w-3.5 text-slate-600" />
            Call Waiter
          </button>
          <button
            onClick={() => sendQuickRequest("water")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <Droplets className="h-3.5 w-3.5 text-sky-600" />
            Water
          </button>
          <button
            onClick={openConsolidatedBill}
            disabled={!orders.length || submitting}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <Receipt className="h-3.5 w-3.5 text-emerald-600" />
            View &amp; Pay Bill
          </button>
        </div>

        {/* Menu List */}
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <Card key={item._id} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DietaryDot type={item.dietaryType} />
                  {item.isFeatured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      <Sparkles className="h-2.5 w-2.5" />
                      Chef&apos;s Pick
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{item.name}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.description}</p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="text-sm font-semibold text-slate-900">
                    {symbol}
                    {item.price}
                  </span>
                  <span className="text-[11px] text-slate-400">~{item.prepTimeMins} mins</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-2">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
                  />
                ) : null}
                {item.isAvailable ? (
                  <button
                    onClick={() => {
                      if (item.addons?.length) {
                        setCustomizingItem(item);
                        setSelectedAddons([]);
                        setItemNote("");
                      } else {
                        addItemToCart(item);
                        pushToast({ title: `Added ${item.name}` });
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-900 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                ) : (
                  <span className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-400">
                    Sold Out
                  </span>
                )}
                {item.addons?.length && item.isAvailable ? (
                  <span className="text-[10px] text-slate-400">Customizable</span>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      </main>

      {/* Floating Cart Bar */}
      {cartTotals.count > 0 ? (
        <div className="fixed bottom-4 left-0 right-0 z-30 mx-auto max-w-2xl px-4">
          <button
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-slate-900 px-5 py-4 text-white shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="h-4 w-4" />
              <span className="text-sm font-semibold">
                {cartTotals.count} item{cartTotals.count > 1 ? "s" : ""} in cart
              </span>
            </div>
            <span className="text-sm font-semibold">
              Review &amp; Order • {symbol}
              {cartTotals.subtotal}
            </span>
          </button>
        </div>
      ) : null}

      {/* Add-on Customizer Modal */}
      <Modal
        open={Boolean(customizingItem)}
        onClose={() => setCustomizingItem(null)}
        title={customizingItem?.name || "Customize"}
      >
        {customizingItem ? (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Optional Add-ons
              </div>
              <div className="mt-2 space-y-2">
                {customizingItem.addons.map((addon) => {
                  const checked = selectedAddons.includes(addon.name);
                  return (
                    <label
                      key={addon.name}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAddons((prev) =>
                              checked
                                ? prev.filter((a) => a !== addon.name)
                                : [...prev, addon.name]
                            )
                          }
                        />
                        <span className="font-medium text-slate-800">{addon.name}</span>
                      </div>
                      <span className="font-semibold text-slate-900">
                        +{symbol}
                        {addon.price}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Dish Note (optional)
              </label>
              <input
                type="text"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                placeholder="e.g. Less spicy, no onions"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <button
              onClick={() => addItemToCart(customizingItem, selectedAddons, itemNote)}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
            >
              Add to Table Cart
            </button>
          </div>
        ) : null}
      </Modal>

      {/* Cart Checkout Modal */}
      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Your Table Order">
        <div className="space-y-4">
          <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
            {cart.map((entry) => (
              <div
                key={entry.key}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{entry.menuItem.name}</div>
                  {entry.selectedAddonNames.length ? (
                    <div className="text-[11px] text-slate-500">
                      + {entry.selectedAddonNames.join(", ")}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => updateCartQty(entry.key, -1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-4 text-center text-xs font-semibold">{entry.quantity}</span>
                  <button
                    onClick={() => updateCartQty(entry.key, 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Your Name (optional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Kitchen allergy / prep note"
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-sm font-semibold text-slate-900">
            <span>Order Subtotal</span>
            <span>
              {symbol}
              {cartTotals.subtotal}
            </span>
          </div>

          <button
            onClick={placeQrOrder}
            disabled={submitting}
            className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? "Sending to Kitchen..." : `Place Order (${symbol}${cartTotals.subtotal})`}
          </button>
        </div>
      </Modal>

      {/* Live Kitchen Order Tracker Modal */}
      <Modal
        open={trackerOpen}
        onClose={() => setTrackerOpen(false)}
        title={`Table ${table.tableNumber} — Live Order Status`}
      >
        <div className="space-y-3">
          {orders.map((ord) => (
            <div key={ord._id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-900">{ord.orderNumber}</span>
                  <div className="text-[11px] font-medium text-amber-700">
                    {formatCookingStatusLine(ord, nowMs)}
                  </div>
                </div>
                <StatusBadge status={ord.status} />
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {ord.items.map((it) => (
                  <li key={it._id} className="flex items-center justify-between">
                    <span className={it.status === "cancelled" ? "line-through text-slate-400" : ""}>
                      {it.quantity}× {it.name}
                    </span>
                    <StatusBadge status={it.status} />
                  </li>
                ))}
              </ul>
              {["Created", "Confirmed"].includes(ord.status) ? (
                <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                  <span className="text-[11px] text-slate-400">
                    Editable until kitchen starts cooking
                  </span>
                  <button
                    onClick={() => cancelPendingOrder(ord._id)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Cancel Order
                  </button>
                </div>
              ) : null}
            </div>
          ))}
          <button
            onClick={() => {
              setTrackerOpen(false);
              openConsolidatedBill();
            }}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white"
          >
            Request Consolidated Bill &amp; Pay
          </button>
        </div>
      </Modal>

      {/* Consolidated Bill & Online Checkout Modal */}
      <Modal
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        title={`Consolidated Bill — Table ${table.tableNumber}`}
      >
        {bill ? (
          <div className="space-y-4">
            <div className="space-y-1.5 border-b border-slate-100 pb-3 text-xs text-slate-600">
              {bill.lineItems.map((li, i) => (
                <div key={i} className="flex justify-between">
                  <span>
                    {li.quantity}× {li.name}
                  </span>
                  <span className="font-medium text-slate-900">
                    {symbol}
                    {li.lineTotal}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>
                  {symbol}
                  {bill.subtotal}
                </span>
              </div>
              {bill.discountAmount > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>
                    -{symbol}
                    {bill.discountAmount}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span>
                  {bill.taxName} ({bill.taxPercentage}%)
                </span>
                <span>
                  {symbol}
                  {bill.taxAmount}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Service Charge ({bill.serviceChargePercentage}%)</span>
                <span>
                  {symbol}
                  {bill.serviceChargeAmount}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
                <span>Total Payable</span>
                <span>
                  {symbol}
                  {bill.grandTotal}
                </span>
              </div>
            </div>

            {bill.status === "paid" ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-center text-xs font-semibold text-emerald-700">
                Paid in Full
              </div>
            ) : (
              <button
                onClick={handleOnlinePay}
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <CreditCard className="h-4 w-4" />
                {submitting ? "Processing Payment..." : `Pay Instant ${symbol}${bill.grandTotal}`}
              </button>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
