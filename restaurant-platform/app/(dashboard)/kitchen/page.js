"use client";

import { useAuthStore } from "@/features/authentication/authStore";
import { KitchenBoard } from "@/components/kitchen/KitchenBoard";

export default function KitchenDisplayPage() {
  const { activeBranch } = useAuthStore();
  return <KitchenBoard mode="staff" branchId={activeBranch?.id} />;
}
