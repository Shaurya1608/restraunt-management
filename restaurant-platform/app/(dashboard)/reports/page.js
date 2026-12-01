"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingUp, CreditCard, ShoppingBag, Award } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useAuthStore } from "@/features/authentication/authStore";
import { useRealtime } from "@/hooks/useRealtime";
import { Card, StatCard, StatusBadge, LiveIndicator } from "@/components/ui/primitives";

export default function ReportsPage() {
  const { restaurant, activeBranch } = useAuthStore();
  const [overview, setOverview] = useState(null);
  const [payments, setPayments] = useState([]);

  const symbol = restaurant?.currencySymbol || "₹";

  const loadReports = useCallback(async () => {
    try {
      const [ov, payList] = await Promise.all([
        apiRequest("/analytics/overview"),
        apiRequest("/payments")
      ]);
      setOverview(ov);
      setPayments(payList || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports, activeBranch?.id]);

  const { connected } = useRealtime({
    deps: [activeBranch?.id],
    onSync: loadReports,
    handlers: {
      "order:created": () => loadReports(),
      "order:updated": () => loadReports(),
      "bill:generated": () => loadReports(),
      "payment:completed": () => loadReports()
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Sales, Payments &amp; Performance
          </h1>
          <p className="text-sm text-slate-500">
            Real-time financial telemetry for {activeBranch?.name}.
          </p>
        </div>
        <LiveIndicator connected={connected} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today's Revenue"
          value={`${symbol}${overview?.todayRevenue?.toLocaleString() || 0}`}
          icon={TrendingUp}
        />
        <StatCard
          label="Cumulative Branch Revenue"
          value={`${symbol}${overview?.totalRevenue?.toLocaleString() || 0}`}
          icon={Award}
        />
        <StatCard
          label="Orders Today"
          value={overview?.ordersTodayCount ?? 0}
          icon={ShoppingBag}
        />
        <StatCard
          label="Average Ticket"
          value={`${symbol}${overview?.averageBillValue?.toLocaleString() || 0}`}
          icon={CreditCard}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">Payment Method Breakdown</h2>
          <div className="mt-4 space-y-3">
            {(overview?.paymentBreakdown || []).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Completed settlements will appear here.
              </p>
            ) : (
              overview.paymentBreakdown.map((pm) => (
                <div
                  key={pm.method}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div>
                    <div className="text-xs font-semibold uppercase text-slate-800">
                      {pm.method}
                    </div>
                    <div className="text-[11px] text-slate-500">{pm.count} transactions</div>
                  </div>
                  <div className="text-base font-semibold text-slate-900">
                    {symbol}
                    {pm.total.toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">Recent Payment Ledger</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {payments.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No payments recorded yet.</p>
            ) : (
              payments.slice(0, 8).map((p) => (
                <div key={p._id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-slate-900">
                      {p.billId?.billNumber || "Invoice"} • Table {p.tableId?.tableNumber || "—"}
                    </div>
                    <div className="text-xs uppercase text-slate-500">
                      {p.method} ({p.provider})
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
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
    </div>
  );
}
