"use client";

import { create } from "zustand";
import { X, CheckCircle2, AlertCircle, Bell } from "lucide-react";

export const useToastStore = create((set) => ({
  toasts: [],
  pushToast: ({ title, description = "", tone = "default" }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts, { id, title, description, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}));

export function ToastViewport() {
  const { toasts, dismissToast } = useToastStore();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg"
        >
          {t.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : t.tone === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          ) : (
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">{t.title}</p>
            {t.description ? (
              <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>
            ) : null}
          </div>
          <button
            onClick={() => dismissToast(t.id)}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

const STATUS_STYLES = {
  // Table statuses
  Available: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Occupied: "bg-blue-50 text-blue-700 border-blue-200",
  Ordering: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Serving: "bg-sky-50 text-sky-700 border-sky-200",
  BillRequested: "bg-rose-50 text-rose-700 border-rose-200",
  PaymentPending: "bg-amber-50 text-amber-800 border-amber-200",
  Cleaning: "bg-orange-50 text-orange-700 border-orange-200",
  // Order statuses
  Created: "bg-slate-100 text-slate-700 border-slate-200",
  Confirmed: "bg-blue-50 text-blue-700 border-blue-200",
  Preparing: "bg-amber-50 text-amber-800 border-amber-200",
  Ready: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Served: "bg-slate-100 text-slate-700 border-slate-200",
  Billed: "bg-purple-50 text-purple-700 border-purple-200",
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Completed: "bg-slate-100 text-slate-600 border-slate-200",
  Cancelled: "bg-rose-50 text-rose-700 border-rose-200",
  // Generic
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  preparing: "bg-amber-50 text-amber-800 border-amber-200",
  ready: "bg-emerald-50 text-emerald-700 border-emerald-200",
  served: "bg-slate-100 text-slate-600 border-slate-200",
  acknowledged: "bg-blue-50 text-blue-700 border-blue-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  unpaid: "bg-amber-50 text-amber-800 border-amber-200"
};

const HUMAN_LABELS = {
  BillRequested: "Bill Requested",
  PaymentPending: "Payment Pending",
  call_waiter: "Call Waiter",
  request_bill: "Request Bill",
  water: "Water",
  napkins: "Napkins",
  cutlery: "Cutlery"
};

export function StatusBadge({ status, className = "" }) {
  const style = STATUS_STYLES[status] || "bg-slate-100 text-slate-700 border-slate-200";
  const label = HUMAN_LABELS[status] || status;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${style} ${className}`}
    >
      {label}
    </span>
  );
}

export function DietaryDot({ type = "veg" }) {
  const isNonVeg = type === "non-veg";
  const isEgg = type === "egg";
  const borderColor = isNonVeg
    ? "border-rose-600"
    : isEgg
    ? "border-amber-600"
    : "border-emerald-600";
  const dotColor = isNonVeg ? "bg-rose-600" : isEgg ? "bg-amber-600" : "bg-emerald-600";

  return (
    <span
      title={type.toUpperCase()}
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border ${borderColor}`}
    >
      <span className={`h-2 w-2 rounded-full ${dotColor}`} />
    </span>
  );
}

export function Card({ children, className = "" }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</span>
        {Icon ? (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </Card>
  );
}

export function LiveIndicator({ connected }) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
      <span
        className={`h-2 w-2 rounded-full ${
          connected ? "bg-emerald-500 animate-pulse" : "bg-slate-300"
        }`}
      />
      {connected ? "Live" : "Syncing"}
    </div>
  );
}

export function Modal({ open, onClose, title, children, maxWidth = "max-w-lg" }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px]">
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
