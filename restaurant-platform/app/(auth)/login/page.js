"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { UtensilsCrossed, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useAuthStore, ROLE_HOME_ROUTE } from "@/features/authentication/authStore";
import { Card, useToastStore } from "@/components/ui/primitives";

const ROUTE_ALLOWED_ROLES = {
  "/admin": ["owner", "admin"],
  "/manager": ["owner", "admin", "manager", "reception"],
  "/reception": ["owner", "admin", "manager", "reception"],
  "/waiter": ["waiter", "manager", "owner"],
  "/kitchen": ["kitchen", "manager", "owner"],
  "/reports": ["owner", "admin", "manager"]
};

function resolvePostLoginDestination(role, redirectParam) {
  if (redirectParam) {
    const matched = Object.entries(ROUTE_ALLOWED_ROLES).find(
      ([prefix]) => redirectParam === prefix || redirectParam.startsWith(`${prefix}/`)
    );
    if (!matched || matched[1].includes(role)) {
      return redirectParam;
    }
  }
  return ROLE_HOME_ROUTE[role] || "/admin";
}

function PasswordStrengthHints({ password }) {
  const checks = [
    { label: "8+ characters", ok: password.length >= 8 },
    { label: "Uppercase letter", ok: /[A-Z]/.test(password) },
    { label: "Lowercase letter", ok: /[a-z]/.test(password) },
    { label: "Number", ok: /[0-9]/.test(password) }
  ];
  return (
    <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
      {checks.map((c) => (
        <span
          key={c.label}
          className={`flex items-center gap-1 ${c.ok ? "text-emerald-700" : "text-slate-400"}`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${c.ok ? "bg-emerald-600" : "bg-slate-300"}`}
          />
          {c.label}
        </span>
      ))}
    </div>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const { user, role, initialized, hydrateSession, login, registerOwner } = useAuthStore();
  const { pushToast } = useToastStore();

  const initialMode = searchParams.get("mode") === "register" ? "register" : "login";
  const [mode, setMode] = useState(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [regForm, setRegForm] = useState({
    ownerName: "",
    email: "",
    password: "",
    restaurantName: "",
    branchName: "Main Branch"
  });

  useEffect(() => {
    if (!initialized) {
      hydrateSession();
    }
  }, [initialized, hydrateSession]);

  useEffect(() => {
    if (initialized && user && role && !submitting) {
      const dest = resolvePostLoginDestination(role, searchParams.get("redirect"));
      window.location.replace(dest);
    }
  }, [initialized, user, role, submitting, searchParams]);

  useEffect(() => {
    setFormError("");
  }, [mode]);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      const session = await login(email, password);
      pushToast({
        title: `Welcome, ${session.user.name}`,
        description: `Signed in as ${session.role.toUpperCase()} • ${session.activeBranch?.name || ""}`,
        tone: "success"
      });
      const destination = resolvePostLoginDestination(
        session.role,
        searchParams.get("redirect")
      );
      window.location.assign(destination);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      const session = await registerOwner(regForm);
      pushToast({
        title: "Restaurant workspace created",
        description: `${session.restaurant?.name} is ready.`,
        tone: "success"
      });
      window.location.assign("/admin");
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-900">TableOS</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Encrypted Session
          </span>
        </div>

        <Card className="p-6 sm:p-7">
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 rounded-lg py-2 transition ${
                mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              Staff Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex-1 rounded-lg py-2 transition ${
                mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              Register Restaurant
            </button>
          </div>

          {formError ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {formError}
            </div>
          ) : null}

          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Work Email</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">Password</label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? "Verifying credentials..." : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700">Owner Full Name</label>
                <input
                  type="text"
                  required
                  value={regForm.ownerName}
                  onChange={(e) => setRegForm({ ...regForm, ownerName: e.target.value })}
                  placeholder="Full name"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Restaurant Name</label>
                <input
                  type="text"
                  required
                  value={regForm.restaurantName}
                  onChange={(e) => setRegForm({ ...regForm, restaurantName: e.target.value })}
                  placeholder="Your restaurant name"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Primary Branch</label>
                <input
                  type="text"
                  required
                  value={regForm.branchName}
                  onChange={(e) => setRegForm({ ...regForm, branchName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Work Email</label>
                <input
                  type="email"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="owner@yourrestaurant.com"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Password</label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    placeholder="Create a strong password"
                    className="w-full rounded-xl border border-slate-200 py-2 pl-3.5 pr-10 text-sm outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordStrengthHints password={regForm.password} />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? "Creating workspace..." : "Create Restaurant Account"}
              </button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm text-slate-500">Loading...</div>}>
      <LoginContent />
    </Suspense>
  );
}
