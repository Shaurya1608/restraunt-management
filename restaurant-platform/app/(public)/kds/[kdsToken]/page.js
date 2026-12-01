"use client";

import { useParams } from "next/navigation";
import { KitchenBoard } from "@/components/kitchen/KitchenBoard";

export default function StandaloneKdsPage() {
  const params = useParams();
  const kdsToken = params?.kdsToken;

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <KitchenBoard mode="kds" kdsToken={kdsToken} />
      </div>
    </div>
  );
}
