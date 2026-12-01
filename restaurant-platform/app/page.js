import Link from "next/link";
import {
  UtensilsCrossed,
  LayoutGrid,
  ChefHat,
  Smartphone,
  QrCode,
  BarChart3,
  ShieldCheck,
  ArrowRight
} from "lucide-react";

const ROLE_CARDS = [
  {
    title: "Owner & Admin Console",
    role: "Owner / Admin",
    href: "/admin",
    icon: BarChart3,
    desc: "Manage restaurant branding, tax rates, multi-branch locations, staff RBAC access, menu items, and table QR codes."
  },
  {
    title: "Floor & Reception Desk",
    role: "Manager / Reception",
    href: "/manager",
    icon: LayoutGrid,
    desc: "Live interactive floor plan, guest seating, waiter assignment, consolidated session bills, and cash/card settlements."
  },
  {
    title: "Waiter Mobile Station",
    role: "Waiter",
    href: "/waiter",
    icon: Smartphone,
    desc: "Branch- and table-scoped view with instant dish-ready alerts, guest call handling, and table-side order entry."
  },
  {
    title: "Kitchen Display (KDS)",
    role: "Kitchen Staff",
    href: "/kitchen",
    icon: ChefHat,
    desc: "Real-time FIFO preparation queue with elapsed timers, dish-level completion toggles, and 86 stock controls."
  },
  {
    title: "QR Table Ordering",
    role: "Customer Experience",
    href: "/scan",
    icon: QrCode,
    desc: "Scan your table QR code or enter a table token to browse the live menu, order, and pay."
  },
  {
    title: "Sales & Financial Reports",
    role: "Analytics",
    href: "/reports",
    icon: UtensilsCrossed,
    desc: "Track daily settled revenue, payment method splits, average ticket size, and top-performing menu items."
  }
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-slate-900">TableOS</span>
              <span className="ml-2 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                Restaurant SaaS
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/login?mode=register"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Register Restaurant
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Staff Sign In
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Multi-Tenant Architecture • Role-Based Access Control • Real-Time Operations
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            Unified operations for modern restaurants.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Onboard your restaurant, configure branches, assign staff permissions, and connect
            your dining floor, kitchen display, and QR table ordering on one real-time platform.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={card.href}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-slate-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 transition group-hover:bg-slate-900 group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {card.role}
                    </span>
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-slate-900">{card.title}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.desc}</p>
                </div>

                <div className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
                  Open portal
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}
