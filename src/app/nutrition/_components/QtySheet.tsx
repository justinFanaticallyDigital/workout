"use client";

import { useEffect, useState } from "react";
import { Btn, Sheet } from "@/components/kit";
import { useToast } from "@/components/ui/Toast";
import { amountInUnit, fmtAmount, fmtKcal, fmtQty, foodMacros, num, portionLabel, quantityFromAmount } from "@/lib/nutrition-math";
import { toFoodView, type FoodView } from "@/lib/nutrition-view";
import { portionUnits, unitFamily, unitKey, unitLabel } from "@/lib/units";

interface QtySheetProps {
  open: boolean;
  onClose: () => void;
  food: FoodView | null;
  quantity: number;
  /** Display unit the item was last set in; null = the food's serving unit. */
  unit: string | null;
  /** `food` is the row to reference afterwards: the same one, or one whose serving weight was just saved (a shared row comes back as an owned copy). */
  onSave: (quantity: number, unit: string | null, food: FoodView) => void | Promise<void>;
}

const QUICK = [0.5, 1, 1.5, 2, 3];
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Portion for one ingredient. Servings on top; the amount can be typed in the
 * food's own unit, any unit of its family, or by weight (g · oz · lb · kg).
 * A count or volume food asks once what one serving weighs and keeps it on
 * the food. The chosen unit is kept on the item so its portion reads back the
 * same way.
 */
export default function QtySheet({ open, onClose, food, quantity, unit, onSave }: QtySheetProps) {
  const toast = useToast();
  const [qty, setQty] = useState(quantity);
  const [dispUnit, setDispUnit] = useState("");
  const [amount, setAmount] = useState("");
  const [grams, setGrams] = useState("");
  const [busy, setBusy] = useState(false);
  const foodId = food?.id ?? null;
  const servingUnit = food?.servingUnit ?? "";
  useEffect(() => {
    if (open) {
      setQty(quantity);
      setDispUnit(unit && unitKey(unit) && unitKey(unit) !== unitKey(servingUnit) ? (unitKey(unit) as string) : servingUnit);
      setAmount("");
      setGrams("");
    }
    // Reset when the sheet opens for an item, not on every re-render of the meal row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, foodId]);
  if (!food) return null;

  const size = num(food.servingSize);
  const units = portionUnits(food.servingUnit);
  const own = units[0];
  const isOwn = (u: string) => u === own || (unitKey(u) !== null && unitKey(u) === unitKey(own));
  const typedGrams = Number(grams) || null;
  const effFood: FoodView = { ...food, servingGrams: food.servingGrams ?? typedGrams };
  const current = amountInUnit(effFood, qty, dispUnit);
  /** A weight unit on a count / volume food with no serving weight yet. */
  const needsGrams = current === null && unitFamily(dispUnit) === "weight";
  const macros = foodMacros(food, qty);

  const setByAmount = (s: string) => {
    setAmount(s);
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n <= 0) return;
    const q = quantityFromAmount(effFood, n, dispUnit);
    if (q !== null && q > 0) setQty(round(q));
  };
  const pickUnit = (u: string) => {
    setDispUnit(u);
    setAmount("");
  };
  const save = async () => {
    if (busy || qty <= 0 || needsGrams) return;
    setBusy(true);
    try {
      let row = food;
      if (typedGrams && typedGrams !== food.servingGrams) {
        const res = await fetch(`/api/nutrition/foods/${food.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ servingGrams: typedGrams }) });
        if (!res.ok) throw new Error("Couldn't save the serving weight.");
        row = toFoodView(await res.json());
      }
      await onSave(qty, isOwn(dispUnit) ? null : unitKey(dispUnit), row);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't set the portion.");
    } finally {
      setBusy(false);
    }
  };
  const stepBtn = "flex h-11 w-12 items-center justify-center rounded-ft-md border border-ft-border bg-ft-surface-raised font-data text-[18px] font-bold text-ft-accent";
  const chip = (on: boolean) => ["rounded-ft-md border px-3 py-[7px] font-data text-[11.5px] font-bold uppercase tracking-[0.08em]", on ? "border-ft-accent bg-ft-accent/[.12] text-ft-accent" : "border-ft-border bg-ft-surface text-ft-light"].join(" ");

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={food.name}
      footer={
        <Btn fullWidth onClick={save} disabled={qty <= 0 || busy || needsGrams}>
          Set {portionLabel(effFood, qty, isOwn(dispUnit) ? null : dispUnit)}
        </Btn>
      }
    >
      <div className="t-eyebrow">
        Serving · {fmtQty(size)} {food.servingUnit}
        {effFood.servingGrams ? ` (${fmtAmount(effFood.servingGrams, "g")} g)` : ""} · {fmtKcal(food.calories)} cal
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" className={stepBtn} onClick={() => { setQty((v) => Math.max(0.25, round(v - 0.25))); setAmount(""); }} aria-label="Less">
          −
        </button>
        <div className="flex-1 text-center">
          <div className="font-data text-[32px] font-bold leading-none text-ft-white">{fmtQty(qty)}</div>
          <div className="t-eyebrow mt-1 !text-[9px]">{qty === 1 ? "serving" : "servings"}</div>
        </div>
        <button type="button" className={stepBtn} onClick={() => { setQty((v) => round(v + 0.25)); setAmount(""); }} aria-label="More">
          +
        </button>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-1.5">
        {QUICK.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              setQty(v);
              setAmount("");
            }}
            className={["rounded-ft-md border py-2 font-data text-[12.5px] font-semibold", qty === v ? "border-ft-accent bg-ft-accent/[.12] text-ft-accent" : "border-ft-border bg-ft-surface text-ft-light"].join(" ")}
          >
            {fmtQty(v)}×
          </button>
        ))}
      </div>

      <div className="t-eyebrow mt-4 !text-[9px]">Amount</div>
      <label className="mt-1 flex items-center gap-2 rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2">
        <input inputMode="decimal" value={amount} placeholder={current === null ? "—" : fmtAmount(current, dispUnit)} onChange={(e) => setByAmount(e.target.value.replace(/[^\d.]/g, ""))} disabled={needsGrams} className="w-full bg-transparent font-data text-[22px] font-bold text-ft-white outline-none placeholder:text-ft-dim disabled:opacity-50" aria-label="Amount" />
        <span className="font-data text-[12px] font-semibold text-ft-light">{isOwn(dispUnit) ? own : unitLabel(dispUnit)}</span>
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {units.map((u) => (
          <button key={u} type="button" onClick={() => pickUnit(u)} className={chip(u === dispUnit || (isOwn(u) && isOwn(dispUnit)))}>
            {u === own ? own : unitLabel(u)}
          </button>
        ))}
      </div>
      {needsGrams && (
        <label className="mt-3 flex items-center gap-2 rounded-ft-md border border-dashed border-ft-gold-border bg-ft-gold-bg px-3 py-2">
          <span className="flex-1 font-data text-[12px] font-semibold text-ft-gold-fg">
            1 {own} =
          </span>
          <input autoFocus inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" className="w-20 bg-transparent text-right font-data text-[18px] font-bold text-ft-white outline-none placeholder:text-ft-dim" aria-label="Grams in one serving" />
          <span className="font-data text-[11px] text-ft-gold-fg">g</span>
        </label>
      )}
      <div className="mt-3 font-data text-[12px] text-ft-light">
        {fmtKcal(macros.calories)} cal · {Math.round(macros.fat)}F · {Math.round(macros.carbs)}C · {Math.round(macros.protein)}P
      </div>
    </Sheet>
  );
}
