"use client";

/**
 * Food library — generic foods (Almonds, Granola) with their specific items
 * (brands, varieties) nested under them. Search covers the library and adds
 * USDA / Open Food Facts hits. A row opens the food's page.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Btn, CameraIcon, Card, MacroTriple, ScreenHeader, SearchIcon, Stamp } from "@/components/kit";
import { scanHref } from "../_components/scan-store";
import { useToast } from "@/components/ui/Toast";
import { fmtKcal, fmtQty } from "@/lib/nutrition-math";
import { plural } from "@/lib/training";
import NewFoodSheet, { type Food } from "../_components/NewFoodSheet";

export default function FoodsPage() {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState<Food[]>([]);
  const [loading, setLoading] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [library, setLibrary] = useState<Food[] | null>(null);
  const [libraryTick, setLibraryTick] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/nutrition/foods?mine=1", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { foods: [] }))
      .then((d) => setLibrary(d.foods ?? []))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [libraryTick]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setFoods([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/nutrition/foods?search=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { foods: [] }))
        .then((d) => setFoods(d.foods ?? []))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const searching = query.trim().length >= 2;
  const shown = searching ? foods : library ?? [];

  /** Library rows open their page; external hits are saved first so they have one. */
  const openFood = async (f: Food) => {
    if (saving) return;
    if (f.id) return router.push(`/nutrition/foods/${f.parentId ?? f.id}`);
    setSaving(true);
    try {
      const res = await fetch("/api/nutrition/foods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      if (!res.ok) throw new Error("Couldn't save the food.");
      const saved: Food = await res.json();
      router.push(`/nutrition/foods/${saved.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the food.");
      setSaving(false);
    }
  };

  return (
    <div className="pb-8">
      <ScreenHeader
        title="Foods"
        back={{ href: "/nutrition", label: "Nutrition" }}
        right={
          <div className="flex gap-1.5">
            <Btn kind="ghost" small href={scanHref({ back: "/nutrition/foods" })}>
              <CameraIcon size={14} />
              Scan
            </Btn>
            <Btn small onClick={() => setNewOpen(true)}>
              + New food
            </Btn>
          </div>
        }
      />
      <div className="px-5">
        <label className="flex items-center gap-2 rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2.5">
          <SearchIcon size={16} className="text-ft-dim" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search foods" className="w-full bg-transparent font-body text-[14px] text-ft-white outline-none placeholder:text-ft-muted" />
        </label>
        <div className="t-eyebrow mb-1.5 mt-4">{searching ? (loading ? "Searching" : `${foods.length} results`) : library === null ? "Loading library" : `Library · ${library.length}`}</div>
        <div className="flex flex-col gap-2">
          {shown.length === 0 && library !== null && !loading && <div className="py-4 font-body text-[13px] text-ft-dim">{searching ? "Nothing matched." : "No foods in your library yet."}</div>}
          {shown.map((f, i) => {
            const items = f.variants?.length ?? 0;
            return (
              <button key={f.id ?? `${f.name}-${i}`} type="button" onClick={() => void openFood(f)} disabled={saving} className="text-left disabled:opacity-60">
                <Card band={false} className="px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-data text-[13.5px] font-semibold text-ft-white">{f.name}</div>
                      <div className="truncate font-body text-[11.5px] text-ft-dim">
                        {f.parent ? `↳ ${f.parent.name} · ` : ""}
                        {fmtQty(f.servingSize)} {f.servingUnit}
                        {f.brand ? ` · ${f.brand}` : ""}
                      </div>
                    </div>
                    <div className="font-data text-[13px] font-bold text-ft-coral">{fmtKcal(f.calories)} cal</div>
                    {items > 0 ? <Stamp>{plural(items, "item")}</Stamp> : f.source !== "custom" && f.source !== "guide" && f.source !== "label-scan" ? <Stamp tone="muted">{f.source}</Stamp> : null}
                    <span className="font-data text-[15px] text-ft-accent">›</span>
                  </div>
                  <MacroTriple f={Number(f.fat)} c={Number(f.carbs)} p={Number(f.protein)} size={10.5} gap={10} className="mt-1" />
                </Card>
              </button>
            );
          })}
        </div>
      </div>
      <NewFoodSheet
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onSaved={(f) => {
          setNewOpen(false);
          toast.success(`${f.name} added`);
          setQuery("");
          setLibraryTick((t) => t + 1);
        }}
      />
    </div>
  );
}
