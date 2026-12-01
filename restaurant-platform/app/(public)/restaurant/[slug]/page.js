"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { MapPin, UtensilsCrossed } from "lucide-react";
import { apiRequest } from "@/services/api";
import { Card, DietaryDot } from "@/components/ui/primitives";

export default function PublicRestaurantSlugPage() {
  const params = useParams();
  const slug = params?.slug;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    apiRequest(`/public/restaurant/${slug}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [slug]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <Card className="max-w-md p-6 text-center text-sm text-slate-600">{error}</Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
        Loading restaurant...
      </div>
    );
  }

  const { restaurant, branches, categories, items } = data;
  const symbol = restaurant.currencySymbol || "₹";

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{restaurant.name}</h1>
              <p className="text-xs text-slate-500">{restaurant.tagline}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Link
              href={`/menu/${restaurant._id}`}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              View Digital Menu
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2">
          {branches.map((b) => (
            <Card key={b._id} className="p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <MapPin className="h-4 w-4 text-slate-500" />
                {b.name}
              </div>
              <p className="mt-1 text-xs text-slate-500">{b.address || b.code}</p>
            </Card>
          ))}
        </div>

        {categories.map((cat) => {
          const catItems = items.filter((i) => i.categoryId === cat._id);
          if (!catItems.length) return null;
          return (
            <section key={cat._id} className="space-y-3">
              <h2 className="text-base font-semibold text-slate-900">{cat.name}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {catItems.map((item) => (
                  <Card key={item._id} className="flex items-start gap-3.5 p-4">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-100 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <DietaryDot type={item.dietaryType} />
                          <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                        </div>
                        <span className="text-sm font-semibold text-slate-900">
                          {symbol}
                          {item.price}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{item.description}</p>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
