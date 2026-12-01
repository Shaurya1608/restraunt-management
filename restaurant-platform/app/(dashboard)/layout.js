"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  UtensilsCrossed,
  Settings2,
  LayoutGrid,
  Smartphone,
  ChefHat,
  BarChart3,
  LogOut,
  Building2,
  ShieldAlert,
  KeyRound
} from "lucide-react";
import { useAuthStore, ROLE_HOME_ROUTE } from "@/features/authentication/authStore";
import { Modal, useToastStore } from "@/components/ui/primitives";

const NAV_ITEMS = [
  {
    label: "Admin Console",
    href: "/admin",
    icon: Settings2,
    roles: ["owner", "admin"]
  },
  {
    label: "Floor & Reception",
    href: "/manager",
    icon: LayoutGrid,
    roles: ["owner", "admin", "manager", "reception"]
  },
  {
    label: "Waiter View",
    href: "/waiter",
    icon: Smartphone,
    roles: ["waiter", "manager", "owner"]
  },
  {
    label: "Kitchen Display",
    href: "/kitchen",
    icon: ChefHat,
    roles: ["kitchen", "manager", "owner"]
  },
  {
    label: "Sales & Reports",
    href: "/reports",
    icon: BarChart3,
    roles: ["owner", "admin", "manager"]
  }
];

const EXTRA_ROUTE_ROLES = {
  "/reception": ["owner", "admin", "manager", "reception"]
};

function isRoleAllowedOnPath(role, pathname) {
  const matchedNav = NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  if (matchedNav) return matchedNav.roles.includes(role);

  for (const [prefix, roles] of Object.entries(EXTRA_ROUTE_ROLES)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return roles.includes(role);
    }
  }
  return true;
}

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { pushToast } = useToastStore();

  const {
    user,
    restaurant,
    branches,
    activeBranch,
    role,
    loading,
    initialized,
    hydrateSession,
    switchBranch,
    changePassword,
    logout
  } = useAuthStore();

  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: "", newPassword: "" });
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (!initialized) {
      hydrateSession();
    }
  }, [initialized, hydrateSession]);

  useEffect(() => {
    if (initialized && !loading && !user) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [initialized, loading, user, router, pathname]);

  if (!initialized || loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="text-sm font-medium text-slate-500">Verifying session...</div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));
  const hasRouteAccess = isRoleAllowedOnPath(role, pathname);
  const homeRoute = ROLE_HOME_ROUTE[role] || "/";

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setPwdSaving(true);
    try {
      await changePassword(pwdForm.currentPassword, pwdForm.newPassword);
      setPwdForm({ currentPassword: "", newPassword: "" });
      setPwdModalOpen(false);
      pushToast({ title: "Password updated securely", tone: "success" });
    } catch (err) {
      pushToast({ title: "Password update failed", description: err.message, tone: "error" });
    } finally {
      setPwdSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold leading-tight text-slate-900">
                  {restaurant?.name || "TableOS"}
                </div>
                <div className="text-[11px] text-slate-500">
                  {user.name} • <span className="font-medium uppercase">{role}</span>
                </div>
              </div>
            </Link>

            {branches.length > 1 ? (
              <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 sm:flex">
                <Building2 className="h-3.5 w-3.5 text-slate-500" />
                <select
                  value={activeBranch?.id || ""}
                  onChange={(e) => switchBranch(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 outline-none"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            ) : activeBranch ? (
              <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 sm:inline-block">
                {activeBranch.name}
              </span>
            ) : null}
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPwdModalOpen(true)}
              title="Change Password"
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 md:inline-flex"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Security
            </button>
            <button
              onClick={async () => {
                await logout();
                window.location.assign("/login");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {user.mustChangePassword ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <span>
              Your account is using a temporary password assigned by an administrator. Please update
              your password.
            </span>
            <button
              onClick={() => setPwdModalOpen(true)}
              className="shrink-0 rounded-lg bg-amber-900 px-3 py-1 text-xs font-semibold text-white"
            >
              Change Password Now
            </button>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {hasRouteAccess ? (
          children
        ) : (
          <div className="mx-auto mt-12 max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Role Access Required</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              You are signed in as{" "}
              <strong className="font-medium text-slate-800">
                {user.name} ({role.toUpperCase()})
              </strong>
              , which does not have permission to access <code className="text-xs">{pathname}</code>.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Link
                href={homeRoute}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Go to My Dashboard
              </Link>
              <button
                onClick={async () => {
                  await logout();
                  window.location.assign(`/login?redirect=${encodeURIComponent(pathname)}`);
                }}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Switch Account
              </button>
            </div>
          </div>
        )}
      </main>

      <Modal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        title="Change Account Password"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Current Password</label>
            <input
              type="password"
              required
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              New Password (8+ chars, upper, lower, number)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={pwdSaving}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {pwdSaving ? "Updating..." : "Update Password"}
          </button>
        </form>
      </Modal>
    </div>
  );
}
