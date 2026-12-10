"use client";

import { useEffect, useState } from "react";
import { Btn, Seg, Sheet } from "@/components/kit";
import { fmtAmount, fmtKcal, fmtQty, foodMacros, num, portionLabel } from "@/lib/nutrition-math";
import type { FoodView } from "@/lib/nutrition-view";
import { convertAmount, familyUnits, unitKey, unitLabel } from "@/lib/units";

interface QtySheetProps {
  open: boolean;
  onClose: () => void;
  food: FoodView | null;
  quantity: number;
  /** Display unit the item was last set in; null = the food's serving unit. */
  unit: string | null;
  onSave: (quantity: number, unit: string | null) => void | Promise<void>;
}

const QUICK = [0.5, 1, 1.5, 2, 3];
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Portion for one ingredient. Servings on top; weight and volume foods also take
 * an amount in any unit of the food's family (g · oz · lb, cup · tbsp · ml …).
 * The chosen unit is kept on the item so its portion reads back the same way.
 */
export default function QtySheet({ open, onClose, food, quantity, unit, onSave }: QtySheetProps) {
  const [qty, setQty] = useState(quantity);
  const [dispUnit, setDispUnit] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const foodId = food?.id ?? null;
  const servingUnit = food?.servingUnit ?? null;
  useEffect(() => {
    if (open) {
      setQty(quantity);
      setDispUnit(unitKey(unit) ?? unitKey(servingUnit) ?? null);
      setAmount("");
    }
    // Reset when the sheet opens for an item, not on every re-render of the meal row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, foodId]);
  if (!food) return null;

  const size = num(food.servingSize);
  const foodUnit = unitKey(food.servingUnit);
  const units = familyUnits(food.servingUnit);
  const byAmount = units.length > 0 && foodUnit !== null;
  const shownUnit = dispUnit ?? foodUnit;
  const macros = foodMacros(food, qty);
  /** Current amount in the display unit. */
  const amountIn = (u: string | null) => (u && foodUnit ? convertAmount(size * qty, foodUnit, u) ?? size * qty : size * qty);

  const setByAmount = (s: string) => {
    setAmount(s);
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n <= 0 || size <= 0) return;
    const inFood = shownUnit && foodUnit ? convertAmount(n, shownUnit, foodUnit) ?? n : n;
    setQty(round(inFood / size));
  };
  const setUnit = (u: string) => {
    setDispUnit(u);
    setAmount("");
  };
  const save = async () => {
    if (busy || qty <= 0) return;
    setBusy(true);
    try {
      await onSave(qty, shownUnit && shownUnit !== foodUnit ? shownUnit : null);
    } finally {
      setBusy(false);
    }
  };
  const stepBtn = "flex h-11 w-12 items-center justify-center rounded-ft-md border border-ft-border bg-ft-surface-raised font-data text-[18px] font-bold text-ft-accent";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={food.name}
      footer={
        <Btn fullWidth onClick={save} disabled={qty <= 0 || busy}>
          Set {portionLabel(food, qty, shownUnit)}
        </Btn>
      }
    >
      <div className="t-eyebrow">
        Serving · {fmtQty(size)} {food.servingUnit} · {fmtKcal(food.calories)} cal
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
      {byAmount && (
        <>
          <div className="t-eyebrow mt-4 !text-[9px]">Amount</div>
          <label className="mt-1 flex items-center gap-2 rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2">
            <input inputMode="decimal" value={amount} placeholder={fmtAmount(amountIn(shownUnit), shownUnit)} onChange={(e) => setByAmount(e.target.value.replace(/[^\d.]/g, ""))} className="w-full bg-transparent font-data text-[22px] font-bold text-ft-white outline-none placeholder:text-ft-dim" aria-label="Amount" />
            <span className="font-data text-[12px] font-semibold text-ft-light">{unitLabel(shownUnit)}</span>
          </label>
          <Seg options={units.map((u) => ({ value: u, label: unitLabel(u) }))} value={shownUnit ?? units[0]} onChange={setUnit} className="mt-2" />
        </>
      )}
      <div className="mt-3 font-data text-[12px] text-ft-light">
        {fmtKcal(macros.calories)} cal · {Math.round(macros.fat)}F · {Math.round(macros.carbs)}C · {Math.round(macros.protein)}P
      </div>
    </Sheet>
  );
}
