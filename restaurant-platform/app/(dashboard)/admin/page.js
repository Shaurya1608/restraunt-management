"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  QrCode,
  Users,
  Utensils,
  Building2,
  TrendingUp,
  ShoppingBag,
  Table2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  KeyRound,
  UserX,
  UserCheck,
  Pencil,
  Trash2,
  Download,
  LogOut,
  Search
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useAuthStore } from "@/features/authentication/authStore";
import { useRealtime } from "@/hooks/useRealtime";
import {
  Card,
  StatCard,
  StatusBadge,
  DietaryDot,
  LiveIndicator,
  Modal,
  useToastStore
} from "@/components/ui/primitives";

export default function AdminDashboardPage() {
  const { user, restaurant, activeBranch, hydrateSession, logoutAll } = useAuthStore();
  const { pushToast } = useToastStore();

  const [activeTab, setActiveTab] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [tables, setTables] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);

  // Filters
  const [staffSearch, setStaffSearch] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState("ALL");

  // Modals
  const [catModal, setCatModal] = useState(false);
  const [itemModal, setItemModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [tableModal, setTableModal] = useState(false);
  const [staffModal, setStaffModal] = useState(false);
  const [resetPwdTarget, setResetPwdTarget] = useState(null);
  const [resetPwdValue, setResetPwdValue] = useState("");
  const [branchModal, setBranchModal] = useState(false);
  const [qrPreview, setQrPreview] = useState(null);

  // Forms
  const [catForm, setCatForm] = useState({ name: "", description: "" });
  const [itemForm, setItemForm] = useState({
    categoryId: "",
    name: "",
    description: "",
    price: "",
    dietaryType: "veg",
    prepTimeMins: 15,
    imageUrl: ""
  });
  const [uploadingImg, setUploadingImg] = useState(false);
  const [tableForm, setTableForm] = useState({
    tableNumber: "",
    zone: "Main Hall",
    capacity: 4,
    assignedWaiterId: ""
  });
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "waiter",
    branchId: ""
  });
  const [branchForm, setBranchForm] = useState({ name: "", code: "", address: "" });
  const [taxForm, setTaxForm] = useState({
    name: "",
    taxName: "GST",
    taxPercentage: 5,
    serviceChargePercentage: 5
  });

  const symbol = restaurant?.currencySymbol || "₹";

  const loadAll = useCallback(async () => {
    try {
      const [ov, menuData, tblData, stfData, restData, sessData] = await Promise.all([
        apiRequest("/analytics/overview"),
        apiRequest("/menu"),
        apiRequest("/tables?scope=branch"),
        apiRequest("/staff?scope=all"),
        apiRequest("/restaurants/current"),
        apiRequest("/auth/sessions").catch(() => [])
      ]);
      setOverview(ov);
      setCategories(menuData.categories || []);
      setMenuItems(menuData.items || []);
      if (menuData.categories?.[0] && !itemForm.categoryId) {
        setItemForm((prev) => ({ ...prev, categoryId: menuData.categories[0]._id }));
      }
      setTables(tblData || []);
      setStaffList(stfData || []);
      setBranches(restData.branches || []);
      setSessions(sessData || []);
      if (restData.restaurant) {
        setTaxForm({
          name: restData.restaurant.name,
          taxName: restData.restaurant.taxConfig?.taxName || "GST",
          taxPercentage: restData.restaurant.taxConfig?.taxPercentage ?? 5,
          serviceChargePercentage: restData.restaurant.taxConfig?.serviceChargePercentage ?? 5
        });
      }
    } catch (err) {
      pushToast({ title: "Failed to load admin data", description: err.message, tone: "error" });
    }
  }, [pushToast, itemForm.categoryId]);

  useEffect(() => {
    loadAll();
  }, [loadAll, activeBranch?.id]);

  const { connected } = useRealtime({
    deps: [activeBranch?.id],
    onSync: loadAll,
    handlers: {
      "order:created": () => loadAll(),
      "order:updated": () => loadAll(),
      "order:served": () => loadAll(),
      "bill:generated": () => loadAll(),
      "payment:completed": () => loadAll(),
      "table:created": () => loadAll(),
      "table:assigned": () => loadAll(),
      "table:status-updated": ({ table }) => {
        setTables((prev) => prev.map((t) => (t._id === table._id ? table : t)));
      },
      "menu:availability-updated": ({ itemId, isAvailable }) => {
        setMenuItems((prev) =>
          prev.map((m) => (m._id === itemId ? { ...m, isAvailable } : m))
        );
      },
      "menu:updated": () => loadAll(),
      "staff:updated": () => loadAll()
    }
  });

  const waiters = staffList.filter((s) => s.role === "waiter" && s.isActive);

  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (staffRoleFilter !== "ALL" && s.role !== staffRoleFilter) return false;
      if (
        staffSearch.trim() &&
        !`${s.name} ${s.email}`.toLowerCase().includes(staffSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [staffList, staffRoleFilter, staffSearch]);

  async function handleCreateCategory(e) {
    e.preventDefault();
    try {
      await apiRequest("/menu/categories", { method: "POST", body: catForm });
      setCatModal(false);
      setCatForm({ name: "", description: "" });
      loadAll();
      pushToast({ title: "Category added", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleImportSampleMenu() {
    try {
      const res = await apiRequest("/menu/seed-sample", { method: "POST" });
      loadAll();
      pushToast({
        title: "Sample food catalog imported",
        description: `${res.createdCount} dishes added with Cloudinary images.`,
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Import failed", description: err.message, tone: "error" });
    }
  }

  function openNewItemModal() {
    setEditingItemId(null);
    setItemForm({
      categoryId: categories[0]?._id || "",
      name: "",
      description: "",
      price: "",
      dietaryType: "veg",
      prepTimeMins: 15,
      imageUrl: ""
    });
    setItemModal(true);
  }

  function openEditItemModal(item) {
    setEditingItemId(item._id);
    setItemForm({
      categoryId: item.categoryId,
      name: item.name,
      description: item.description || "",
      price: String(item.price),
      dietaryType: item.dietaryType,
      prepTimeMins: item.prepTimeMins || 15,
      imageUrl: item.imageUrl || ""
    });
    setItemModal(true);
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const data = await apiRequest("/menu/upload-image", { method: "POST", body: fd });
      setItemForm((prev) => ({ ...prev, imageUrl: data.imageUrl }));
      pushToast({ title: "Image uploaded", tone: "success" });
    } catch (err) {
      pushToast({ title: "Upload failed", description: err.message, tone: "error" });
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleSaveMenuItem(e) {
    e.preventDefault();
    try {
      const payload = {
        ...itemForm,
        price: Number(itemForm.price),
        prepTimeMins: Number(itemForm.prepTimeMins)
      };
      if (editingItemId) {
        await apiRequest(`/menu/items/${editingItemId}`, { method: "PATCH", body: payload });
        pushToast({ title: "Menu item updated", tone: "success" });
      } else {
        await apiRequest("/menu/items", { method: "POST", body: payload });
        pushToast({ title: "Menu item created", tone: "success" });
      }
      setItemModal(false);
      setEditingItemId(null);
      loadAll();
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleDeleteMenuItem(item) {
    try {
      await apiRequest(`/menu/items/${item._id}`, { method: "DELETE" });
      setMenuItems((prev) => prev.filter((m) => m._id !== item._id));
      pushToast({ title: `Removed ${item.name}` });
    } catch (err) {
      pushToast({ title: "Delete failed", description: err.message, tone: "error" });
    }
  }

  async function toggleItemAvailability(item) {
    try {
      const updated = await apiRequest(`/menu/items/${item._id}/availability`, {
        method: "PATCH",
        body: { isAvailable: !item.isAvailable }
      });
      setMenuItems((prev) => prev.map((m) => (m._id === item._id ? updated : m)));
      pushToast({
        title: `${updated.name} marked ${updated.isAvailable ? "In Stock" : "Sold Out"}`
      });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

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
      loadAll();
      pushToast({ title: "Table created with unique QR token", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleAssignTableWaiter(tableId, waiterId) {
    try {
      await apiRequest(`/tables/${tableId}/assign`, {
        method: "PATCH",
        body: { waiterId: waiterId || null }
      });
      loadAll();
      pushToast({ title: "Waiter assignment saved", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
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

  async function rotateTableQr(tableId) {
    try {
      await apiRequest(`/tables/${tableId}/rotate-qr`, { method: "POST" });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const refreshed = await apiRequest(
        `/tables/${tableId}/qr${origin ? `?origin=${encodeURIComponent(origin)}` : ""}`
      );
      setQrPreview(refreshed);
      loadAll();
      pushToast({ title: "QR token rotated securely", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    try {
      await apiRequest("/staff", {
        method: "POST",
        body: {
          ...staffForm,
          branchId: staffForm.branchId || activeBranch?.id
        }
      });
      setStaffModal(false);
      setStaffForm({ name: "", email: "", password: "", role: "waiter", branchId: "" });
      loadAll();
      pushToast({ title: "Staff account created", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleUpdateStaffRole(assignmentId, role) {
    try {
      await apiRequest(`/staff/${assignmentId}`, {
        method: "PATCH",
        body: { role }
      });
      loadAll();
      pushToast({ title: `Role updated to ${role.toUpperCase()}`, tone: "success" });
    } catch (err) {
      pushToast({ title: "Cannot update role", description: err.message, tone: "error" });
    }
  }

  async function handleToggleStaffActive(staff) {
    try {
      await apiRequest(`/staff/${staff.assignmentId}`, {
        method: "PATCH",
        body: { isActive: !staff.isActive }
      });
      loadAll();
      pushToast({
        title: `${staff.name} ${staff.isActive ? "suspended" : "reactivated"}`,
        description: staff.isActive ? "Active sessions revoked immediately." : "",
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Action failed", description: err.message, tone: "error" });
    }
  }

  async function handleResetStaffPassword(e) {
    e.preventDefault();
    if (!resetPwdTarget) return;
    try {
      await apiRequest(`/staff/${resetPwdTarget.assignmentId}/reset-password`, {
        method: "POST",
        body: { newPassword: resetPwdValue }
      });
      setResetPwdTarget(null);
      setResetPwdValue("");
      loadAll();
      pushToast({
        title: "Temporary password set",
        description: "User will be prompted to change it on next sign in.",
        tone: "success"
      });
    } catch (err) {
      pushToast({ title: "Reset failed", description: err.message, tone: "error" });
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    try {
      await apiRequest("/restaurants/current", {
        method: "PATCH",
        body: {
          name: taxForm.name,
          taxConfig: {
            taxName: taxForm.taxName,
            taxPercentage: Number(taxForm.taxPercentage),
            serviceChargePercentage: Number(taxForm.serviceChargePercentage)
          }
        }
      });
      await hydrateSession();
      pushToast({ title: "Business & tax configuration saved", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  async function handleCreateBranch(e) {
    e.preventDefault();
    try {
      await apiRequest("/restaurants/branches", { method: "POST", body: branchForm });
      setBranchModal(false);
      setBranchForm({ name: "", code: "", address: "" });
      await hydrateSession();
      loadAll();
      pushToast({ title: "New branch added", tone: "success" });
    } catch (err) {
      pushToast({ title: "Error", description: err.message, tone: "error" });
    }
  }

  const TABS = [
    { id: "overview", label: "Overview", icon: TrendingUp },
    { id: "staff", label: `Access & Staff (${staffList.length})`, icon: Users },
    { id: "menu", label: `Menu (${menuItems.length})`, icon: Utensils },
    { id: "tables", label: `Tables & QRs (${tables.length})`, icon: QrCode },
    { id: "settings", label: "Business & Security", icon: ShieldCheck }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Admin Control Panel
          </h1>
          <p className="text-sm text-slate-500">
            Role-based access control, menu management, QR tables, and branch operations for{" "}
            <strong className="font-medium text-slate-700">{activeBranch?.name}</strong>.
          </p>
        </div>
        <LiveIndicator connected={connected} />
      </div>

      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition ${
                isActive
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Today's Settled Sales"
              value={`${symbol}${overview?.todayRevenue?.toLocaleString() || 0}`}
              hint={`All-time: ${symbol}${overview?.totalRevenue?.toLocaleString() || 0}`}
              icon={TrendingUp}
            />
            <StatCard
              label="Orders Today"
              value={overview?.ordersTodayCount ?? 0}
              hint={`${overview?.activeOrdersCount ?? 0} active in kitchen`}
              icon={ShoppingBag}
            />
            <StatCard
              label="Floor Occupancy"
              value={`${overview?.tablesSummary?.occupied ?? 0} / ${
                overview?.tablesSummary?.total ?? 0
              }`}
              hint={`${overview?.tablesSummary?.available ?? 0} tables available`}
              icon={Table2}
            />
            <StatCard
              label="Average Bill Value"
              value={`${symbol}${overview?.averageBillValue?.toLocaleString() || 0}`}
              hint="Per closed dining session"
              icon={Utensils}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h2 className="text-sm font-semibold text-slate-900">Top Performing Menu Items</h2>
              <div className="mt-4 divide-y divide-slate-100">
                {(overview?.topItems || []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Orders placed today will rank here automatically.
                  </p>
                ) : (
                  overview.topItems.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-medium text-slate-800">{item.name}</span>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-slate-900">
                          {symbol}
                          {item.revenue.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.quantitySold} sold</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="text-sm font-semibold text-slate-900">Operations Launchpad</h2>
              <p className="mt-1 text-xs text-slate-500">
                Open operational workspaces directly with your administrative privileges.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Link
                  href="/manager"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="text-sm font-semibold text-slate-900">Floor &amp; Reception</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Seat guests, assign waiters &amp; settle bills
                  </div>
                </Link>
                <Link
                  href={activeBranch?.kdsToken ? `/kds/${activeBranch.kdsToken}` : "/kitchen"}
                  target={activeBranch?.kdsToken ? "_blank" : undefined}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="text-sm font-semibold text-slate-900">
                    Standalone Kitchen Screen
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Dedicated chef display without Admin/Sales menus
                  </div>
                </Link>
                <Link
                  href="/waiter"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="text-sm font-semibold text-slate-900">Waiter Station</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Table service &amp; guest call alerts
                  </div>
                </Link>
                <Link
                  href="/reports"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="text-sm font-semibold text-slate-900">Financial Reports</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Payment split &amp; revenue analytics
                  </div>
                </Link>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === "staff" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search staff..."
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-slate-900"
                />
              </div>
              <select
                value={staffRoleFilter}
                onChange={(e) => setStaffRoleFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="ALL">All Roles</option>
                <option value="owner">Owner</option>
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="reception">Reception</option>
                <option value="waiter">Waiter</option>
                <option value="kitchen">Kitchen</option>
              </select>
            </div>

            <button
              onClick={() => setStaffModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Provision Staff Account
            </button>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Staff Member</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Branch</th>
                    <th className="px-5 py-3">Last Login</th>
                    <th className="px-5 py-3">Access</th>
                    <th className="px-5 py-3 text-right">Security Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map((s) => {
                    const isOwner = s.role === "owner";
                    const isSelf = s.userId === user?.id;
                    return (
                      <tr key={s.assignmentId} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900">
                            {s.name}
                            {isSelf ? (
                              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                You
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-slate-500">{s.email}</div>
                        </td>
                        <td className="px-5 py-3.5">
                          {isOwner ? (
                            <span className="rounded-full border border-slate-900 bg-slate-900 px-2.5 py-0.5 text-xs font-semibold uppercase text-white">
                              OWNER
                            </span>
                          ) : (
                            <select
                              value={s.role}
                              onChange={(e) => handleUpdateStaffRole(s.assignmentId, e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold uppercase text-slate-700"
                            >
                              <option value="admin">ADMIN</option>
                              <option value="manager">MANAGER</option>
                              <option value="reception">RECEPTION</option>
                              <option value="waiter">WAITER</option>
                              <option value="kitchen">KITCHEN</option>
                            </select>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {s.branch?.name || "—"}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {s.lastLoginAt
                            ? new Date(s.lastLoginAt).toLocaleString()
                            : "Never signed in"}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={s.isActive ? "Available" : "Cancelled"} />
                            {s.mustChangePassword ? (
                              <span className="text-[10px] font-medium text-amber-700">
                                Password reset pending
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {!isOwner ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setResetPwdTarget(s);
                                  setResetPwdValue("");
                                }}
                                title="Set Temporary Password"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <KeyRound className="h-3 w-3" />
                                Reset Pwd
                              </button>
                              {!isSelf ? (
                                <button
                                  onClick={() => handleToggleStaffActive(s)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                    s.isActive
                                      ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  }`}
                                >
                                  {s.isActive ? (
                                    <>
                                      <UserX className="h-3 w-3" />
                                      Suspend
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck className="h-3 w-3" />
                                      Activate
                                    </>
                                  )}
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Protected</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === "menu" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <span
                  key={c._id}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
                >
                  {c.name}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleImportSampleMenu}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Utensils className="h-3.5 w-3.5" />
                Import Sample Menu
              </button>
              <button
                onClick={() => setCatModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Category
              </button>
              <button
                onClick={openNewItemModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Dish
              </button>
            </div>
          </div>

          <Card className="overflow-hidden">
            {menuItems.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No menu items yet. Create a category and add your first dish.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Item</th>
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3">Price</th>
                      <th className="px-5 py-3">Prep</th>
                      <th className="px-5 py-3">Stock</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {menuItems.map((item) => {
                      const cat = categories.find((c) => c._id === item.categoryId);
                      return (
                        <tr key={item._id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                                />
                              ) : null}
                              <DietaryDot type={item.dietaryType} />
                              <div>
                                <div className="font-medium text-slate-900">{item.name}</div>
                                <div className="line-clamp-1 max-w-md text-xs text-slate-500">
                                  {item.description}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">{cat?.name || "—"}</td>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            {symbol}
                            {item.price}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-500">
                            {item.prepTimeMins} min
                          </td>
                          <td className="px-5 py-3.5">
                            <button
                              onClick={() => toggleItemAvailability(item)}
                              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                item.isAvailable
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              }`}
                            >
                              {item.isAvailable ? "In Stock" : "Sold Out"}
                            </button>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                onClick={() => openEditItemModal(item)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Edit Dish"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteMenuItem(item)}
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                                title="Delete Dish"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {activeTab === "tables" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Create floor tables, assign waiters, and download printable QR ordering cards.
            </p>
            <button
              onClick={() => setTableModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Table
            </button>
          </div>

          {tables.length === 0 ? (
            <Card className="p-10 text-center text-sm text-slate-500">
              No tables configured in this branch yet. Click <strong>Add Table</strong> to generate
              your first QR table.
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tables.map((tbl) => (
                <Card key={tbl._id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-semibold text-slate-900">
                        {tbl.tableNumber}
                      </span>
                      <StatusBadge status={tbl.status} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {tbl.zone} • {tbl.capacity} Seats
                    </div>
                    <div className="mt-3">
                      <label className="block text-[11px] font-medium text-slate-500">
                        Assigned Waiter
                      </label>
                      <select
                        value={tbl.assignedWaiterId?._id || tbl.assignedWaiterId || ""}
                        onChange={(e) => handleAssignTableWaiter(tbl._id, e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                      >
                        <option value="">Unassigned</option>
                        {waiters.map((w) => (
                          <option key={w.userId} value={w.userId}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5">
                    <button
                      onClick={() => openQrModal(tbl._id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      QR Card
                    </button>
                    <Link
                      href={`/order/${tbl.qrToken}`}
                      target="_blank"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Open QR
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === "settings" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <h2 className="text-base font-semibold text-slate-900">Restaurant &amp; Tax Config</h2>
            <form onSubmit={handleSaveSettings} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Restaurant Name</label>
                <input
                  type="text"
                  value={taxForm.name}
                  onChange={(e) => setTaxForm({ ...taxForm, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tax Label</label>
                  <input
                    type="text"
                    value={taxForm.taxName}
                    onChange={(e) => setTaxForm({ ...taxForm, taxName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tax %</label>
                  <input
                    type="number"
                    step="0.5"
                    value={taxForm.taxPercentage}
                    onChange={(e) => setTaxForm({ ...taxForm, taxPercentage: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Service %</label>
                  <input
                    type="number"
                    step="0.5"
                    value={taxForm.serviceChargePercentage}
                    onChange={(e) =>
                      setTaxForm({ ...taxForm, serviceChargePercentage: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Save Configuration
              </button>
            </form>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Branches</h2>
              <button
                onClick={() => setBranchModal(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Branch
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {branches.map((b) => (
                <div
                  key={b._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {b.name}{" "}
                      <span className="text-xs font-normal text-slate-500">({b.code})</span>
                    </div>
                    <div className="text-xs text-slate-500">{b.address || "Active Location"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.kdsToken ? (
                      <Link
                        href={`/kds/${b.kdsToken}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Kitchen Display
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    ) : null}
                    <StatusBadge status="Available" />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Active Login Sessions ({sessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Refresh sessions authorized for your account across browsers and devices.
                </p>
              </div>
              <button
                onClick={async () => {
                  await logoutAll();
                  window.location.href = "/login";
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Revoke All Sessions &amp; Sign Out
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {sessions.map((sess) => (
                <div
                  key={sess._id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="max-w-lg truncate font-medium text-slate-800">
                    {sess.userAgent}
                  </div>
                  <div className="text-slate-500">
                    IP: {sess.ipAddress || "local"} • Signed in{" "}
                    {new Date(sess.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {/* Modals */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title="New Menu Category">
        <form onSubmit={handleCreateCategory} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Category Name</label>
            <input
              type="text"
              required
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              placeholder="e.g. Wood-Fired Pizzas"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Description</label>
            <input
              type="text"
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
          >
            Create Category
          </button>
        </form>
      </Modal>

      <Modal
        open={itemModal}
        onClose={() => setItemModal(false)}
        title={editingItemId ? "Edit Menu Item" : "Add Menu Item"}
      >
        <form onSubmit={handleSaveMenuItem} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Category</label>
            <select
              required
              value={itemForm.categoryId}
              onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Dish Name</label>
            <input
              type="text"
              required
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              value={itemForm.description}
              onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Price ({symbol})</label>
              <input
                type="number"
                required
                min={0}
                value={itemForm.price}
                onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Dietary</label>
              <select
                value={itemForm.dietaryType}
                onChange={(e) => setItemForm({ ...itemForm, dietaryType: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="veg">Veg</option>
                <option value="vegan">Vegan</option>
                <option value="egg">Egg</option>
                <option value="non-veg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Prep (mins)</label>
              <input
                type="number"
                min={1}
                value={itemForm.prepTimeMins}
                onChange={(e) => setItemForm({ ...itemForm, prepTimeMins: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Dish Photo (optional)</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="mt-1 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700"
            />
            {uploadingImg ? (
              <p className="mt-1 text-xs text-slate-400">Uploading image...</p>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={uploadingImg}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
          >
            {editingItemId ? "Save Changes" : "Create Menu Item"}
          </button>
        </form>
      </Modal>

      <Modal open={tableModal} onClose={() => setTableModal(false)} title="Create Floor Table">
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
            <label className="block text-xs font-medium text-slate-700">Floor Zone</label>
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
        open={staffModal}
        onClose={() => setStaffModal(false)}
        title="Provision Staff Account"
      >
        <form onSubmit={handleCreateStaff} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Full Name</label>
            <input
              type="text"
              required
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Work Email</label>
            <input
              type="email"
              required
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Role</label>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="waiter">Waiter</option>
                <option value="kitchen">Kitchen</option>
                <option value="reception">Reception</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Branch</label>
              <select
                value={staffForm.branchId || activeBranch?.id || ""}
                onChange={(e) => setStaffForm({ ...staffForm, branchId: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Temporary Password (8+ chars, upper, lower, number)
            </label>
            <input
              type="text"
              required
              minLength={8}
              placeholder="e.g. StaffPass1"
              value={staffForm.password}
              onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
          >
            Create Staff Account
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetPwdTarget)}
        onClose={() => setResetPwdTarget(null)}
        title={resetPwdTarget ? `Reset Password — ${resetPwdTarget.name}` : "Reset Password"}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleResetStaffPassword} className="space-y-3.5">
          <p className="text-xs text-slate-500">
            Setting a temporary password immediately revokes active sessions and requires the staff
            member to update their password on next login.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              New Temporary Password
            </label>
            <input
              type="text"
              required
              minLength={8}
              placeholder="8+ chars, upper, lower, number"
              value={resetPwdValue}
              onChange={(e) => setResetPwdValue(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white"
          >
            Set Temporary Password &amp; Revoke Sessions
          </button>
        </form>
      </Modal>

      <Modal open={branchModal} onClose={() => setBranchModal(false)} title="Add Restaurant Branch">
        <form onSubmit={handleCreateBranch} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Branch Name</label>
            <input
              type="text"
              required
              placeholder="Airport Lounge Outlet"
              value={branchForm.name}
              onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Branch Code</label>
            <input
              type="text"
              required
              placeholder="AP-03"
              value={branchForm.code}
              onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Address</label>
            <input
              type="text"
              value={branchForm.address}
              onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white"
          >
            Create Branch
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title={qrPreview ? `Table ${qrPreview.tableNumber} — Printable QR` : "QR"}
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
            <div className="mt-4 grid w-full grid-cols-3 gap-2">
              <a
                href={qrPreview.qrDataUrl}
                download={`table-${qrPreview.tableNumber}-qr.png`}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </a>
              <button
                onClick={() => rotateTableQr(qrPreview.tableId)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate
              </button>
              <Link
                href={`/order/${qrPreview.qrToken}`}
                target="_blank"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-2.5 py-2 text-xs font-medium text-white"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
