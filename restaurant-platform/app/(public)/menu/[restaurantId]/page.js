"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest } from "@/services/api";
import { Card, DietaryDot } from "@/components/ui/primitives";

export default function PublicRestaurantMenuPage() {
  const params = useParams();
  const restaurantId = params?.restaurantId;
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!restaurantId) return;
    apiRequest(`/public/menu/${restaurantId}`).then(setData).catch(() => {});
  }, [restaurantId]);

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
        Loading menu...
      </div>
    );
  }

  const { restaurant, branch, categories, items } = data;
  const symbol = restaurant.currencySymbol || "₹";

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <Card className="p-6">
          <h1 className="text-2xl font-semibold text-slate-900">{restaurant.name}</h1>
          <p className="text-xs text-slate-500">
            {branch.name} • Scan the QR code on your table to place live orders.
          </p>
        </Card>

        {categories.map((cat) => {
          const catItems = items.filter((i) => i.categoryId === cat._id);
          if (!catItems.length) return null;
          return (
            <div key={cat._id} className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                {cat.name}
              </h2>
              {catItems.map((item) => (
                <Card key={item._id} className="flex items-center justify-between gap-4 p-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <DietaryDot type={item.dietaryType} />
                        <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{item.description}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-semibold text-slate-900">
                    {symbol}
                    {item.price}
                  </div>
                </Card>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
