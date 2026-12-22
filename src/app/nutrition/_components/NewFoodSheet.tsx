"use client";

import { useEffect, useState } from "react";
import { Btn, Sheet } from "@/components/kit";
import { useToast } from "@/components/ui/Toast";
import { unitFamily } from "@/lib/units";

/** A food row as returned by /api/nutrition/foods — id is null for USDA / Open Food Facts hits that haven't been saved locally yet. */
export interface Food {
  id: string | null;
  name: string;
  brand: string | null;
  barcode?: string | null;
  servingSize: number;
  servingUnit: string;
  /** Grams in one serving (count / volume foods); null = unknown. */
  servingGrams?: number | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  source: string;
  /** Generic food this is a specific item of; null / undefined = generic or standalone. */
  parentId?: string | null;
  parent?: { id: string; name: string } | null;
  /** Specific items (brands, varieties) filed under this generic food. Only on library listings. */
  variants?: Food[];
}

const FIELDS: { key: FieldKey; label: string; unit: string }[] = [
  { key: "servingSize", label: "Serving", unit: "" },
  { key: "calories", label: "Calories", unit: "cal" },
  { key: "fat", label: "Fat", unit: "g" },
  { key: "carbs", label: "Carb", unit: "g" },
  { key: "protein", label: "Protein", unit: "g" },
];
type FieldKey = "servingSize" | "calories" | "fat" | "carbs" | "protein";
type Values = Record<FieldKey, string>;

const EMPTY: Values = { servingSize: "100", calories: "", fat: "", carbs: "", protein: "" };
const fromFood = (f: Food): Values => ({ servingSize: String(f.servingSize), calories: String(f.calories), fat: String(f.fat), carbs: String(f.carbs), protein: String(f.protein) });

interface NewFoodSheetProps {
  open: boolean;
  onClose: () => void;
  onSaved: (food: Food) => void;
  /** File the new food as a specific item under this generic food. */
  parentId?: string | null;
  parentName?: string | null;
  /** Edit this row instead of creating one. */
  food?: Food | null;
}

/**
 * Food form: name, brand, serving, calories and macros. Creates a food
 * (optionally under a generic one) or, with `food`, edits it in place through
 * PATCH /api/nutrition/foods/[id]. Label scanning fills the same fields.
 */
export default function NewFoodSheet({ open, onClose, onSaved, parentId = null, parentName = null, food = null }: NewFoodSheetProps) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [unit, setUnit] = useState("g");
  const [v, setV] = useState<Values>(EMPTY);
  const [grams, setGrams] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = !!food?.id;
  const byWeight = unitFamily(unit) === "weight";

  useEffect(() => {
    if (!open) return;
    setName(food?.name ?? "");
    setBrand(food?.brand ?? "");
    setUnit(food?.servingUnit ?? "g");
    setGrams(food?.servingGrams ? String(food.servingGrams) : "");
    setV(food ? fromFood(food) : EMPTY);
  }, [open, food]);

  const save = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    const payload = {
      name: name.trim(),
      brand: brand.trim() || null,
      servingSize: Number(v.servingSize) || 1,
      servingUnit: unit.trim() || "g",
      servingGrams: byWeight ? null : Number(grams) || null,
      calories: Number(v.calories) || 0,
      fat: Number(v.fat) || 0,
      carbs: Number(v.carbs) || 0,
      protein: Number(v.protein) || 0,
    };
    try {
      const res = editing
        ? await fetch(`/api/nutrition/foods/${food!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await fetch("/api/nutrition/foods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, source: "custom", parentId }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't save the food.");
      onSaved(await res.json());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the food.");
    } finally {
      setSaving(false);
    }
  };

  const title = editing ? (food?.parentId ? "Edit item" : "Edit food") : parentId ? "New item" : "New food";
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Btn fullWidth onClick={save} disabled={!name.trim() || saving}>
          {saving ? "Saving…" : editing ? "Save changes" : parentId ? "Save item" : "Save food"}
        </Btn>
      }
    >
      {parentName && !editing && <div className="t-eyebrow mb-2">Under · {parentName}</div>}
      <div className="t-eyebrow mb-1">Name</div>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={parentId ? "Oats 'n Honey" : "Granola"} className="w-full rounded-ft-sm border border-ft-border bg-ft-surface-raised px-3 py-2.5 font-body text-[14px] text-ft-white outline-none placeholder:text-ft-muted focus:border-ft-accent" />
      <div className="t-eyebrow mb-1 mt-3">Brand</div>
      <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="—" className="w-full rounded-ft-sm border border-ft-border bg-ft-surface-raised px-3 py-2.5 font-body text-[14px] text-ft-white outline-none placeholder:text-ft-muted focus:border-ft-accent" />
      <div className="mt-3 grid grid-cols-2 gap-2">
        {FIELDS.map((f) => (
          <label key={f.key} className="rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2">
            <span className="t-eyebrow !text-[8.5px]">{f.label}</span>
            <span className="mt-0.5 flex items-baseline gap-1">
              <input inputMode="decimal" value={v[f.key]} onChange={(e) => setV((x) => ({ ...x, [f.key]: e.target.value.replace(/[^\d.]/g, "") }))} className="w-full bg-transparent font-data text-[18px] font-bold text-ft-white outline-none" placeholder="0" />
              {f.key === "servingSize" ? (
                <input aria-label="Serving unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="w-12 bg-transparent text-right font-data text-[11px] text-ft-dim outline-none" />
              ) : (
                <span className="font-data text-[10px] text-ft-dim">{f.unit}</span>
              )}
            </span>
          </label>
        ))}
        {!byWeight && (
          <label className="rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2">
            <span className="t-eyebrow !text-[8.5px]">Serving weight</span>
            <span className="mt-0.5 flex items-baseline gap-1">
              <input inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^\d.]/g, ""))} className="w-full bg-transparent font-data text-[18px] font-bold text-ft-white outline-none placeholder:text-ft-dim" placeholder="—" aria-label="Grams in one serving" />
              <span className="font-data text-[10px] text-ft-dim">g</span>
            </span>
          </label>
        )}
      </div>
    </Sheet>
  );
}
