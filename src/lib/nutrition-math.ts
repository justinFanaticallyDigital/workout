/**
 * Nutrition math — pure, browser-safe. One place for kcal/macro arithmetic so
 * cards, builders and APIs agree.
 *
 *   item  = food per-serving values × quantity (quantity is in servings)
 *   meal  = Σ items
 *   day   = Σ slot meals
 *   targets for a day = the day's override ?? the default NutritionTarget
 */

import { convertAmount, roundAmount, unitFamily, unitKey, unitLabel } from "./units";

export interface Macros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export const ZERO_MACROS: Macros = { calories: 0, protein: 0, carbs: 0, fat: 0 };

/** Prisma Decimal | number | string | null → number. */
export function num(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "object" && v !== null && "toNumber" in v && typeof (v as { toNumber: unknown }).toNumber === "function") {
    return (v as { toNumber: () => number }).toNumber();
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export interface FoodLike {
  calories: unknown;
  protein: unknown;
  carbs: unknown;
  fat: unknown;
}

export function foodMacros(food: FoodLike, quantity: unknown = 1): Macros {
  const q = num(quantity);
  return {
    calories: num(food.calories) * q,
    protein: num(food.protein) * q,
    carbs: num(food.carbs) * q,
    fat: num(food.fat) * q,
  };
}

export function addMacros(a: Macros, b: Macros): Macros {
  return { calories: a.calories + b.calories, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

export function sumMacros(list: Macros[]): Macros {
  return list.reduce(addMacros, ZERO_MACROS);
}

export interface ItemLike {
  quantity: unknown;
  foodItem: FoodLike;
}

export function mealMacros(items: ItemLike[]): Macros {
  return sumMacros(items.map((it) => foodMacros(it.foodItem, it.quantity)));
}

export interface SlotLike {
  meal?: { items: ItemLike[] } | null;
}

export function dayMacros(slots: SlotLike[]): Macros {
  return sumMacros(slots.map((s) => (s.meal ? mealMacros(s.meal.items) : ZERO_MACROS)));
}

export function roundMacros(m: Macros): Macros {
  return { calories: Math.round(m.calories), protein: Math.round(m.protein), carbs: Math.round(m.carbs), fat: Math.round(m.fat) };
}

/** "2,400" */
export function fmtKcal(n: unknown): string {
  return Math.round(num(n)).toLocaleString("en-US");
}

const FRACTIONS: [number, string][] = [
  [0.25, "¼"],
  [0.333, "⅓"],
  [0.5, "½"],
  [0.667, "⅔"],
  [0.75, "¾"],
];

/** Pretty quantity: 0.5 → "½", 1.5 → "1½", 2 → "2". */
export function fmtQty(q: unknown): string {
  const n = num(q);
  const whole = Math.floor(n);
  const frac = n - whole;
  if (frac < 0.05) return String(whole);
  for (const [f, glyph] of FRACTIONS) {
    if (Math.abs(frac - f) < 0.06) return whole ? `${whole}${glyph}` : glyph;
  }
  return n.toFixed(1).replace(/\.0$/, "");
}

export interface ServingLike {
  servingSize: unknown;
  servingUnit: string;
  /** Grams in one serving, for count / volume foods. */
  servingGrams?: unknown;
}

const COUNT_UNITS = ["whole", "each", "piece", "pieces", "slice", "slices", "large", "medium", "small", "serving", "servings", "egg", "eggs", "link", "links", "can", "scoop"];

/**
 * How much of a food `quantity` servings is, in `unit`: the food's own unit,
 * any unit of its family, or a weight unit through the food's serving weight.
 * null when the unit cannot be reached (a volume unit for a weight food, or a
 * weight unit for a count / volume food with no serving weight).
 */
export function amountInUnit(food: ServingLike, quantity: unknown, unit: string | null | undefined): number | null {
  const size = num(food.servingSize);
  const q = num(quantity);
  const fk = unitKey(food.servingUnit);
  const k = unitKey(unit);
  if (!unit || !k || k === fk) return size * q;
  if (fk && unitFamily(k) === unitFamily(fk)) return convertAmount(size * q, fk, k);
  const grams = num(food.servingGrams);
  if (unitFamily(k) === "weight" && grams > 0) return convertAmount(q * grams, "g", k);
  return null;
}

/** Servings that make `amount` of a food in `unit`; the inverse of amountInUnit. */
export function quantityFromAmount(food: ServingLike, amount: number, unit: string | null | undefined): number | null {
  const size = num(food.servingSize);
  if (size <= 0) return null;
  const fk = unitKey(food.servingUnit);
  const k = unitKey(unit);
  if (!unit || !k || k === fk) return amount / size;
  if (fk && unitFamily(k) === unitFamily(fk)) {
    const inFood = convertAmount(amount, k, fk);
    return inFood === null ? null : inFood / size;
  }
  const grams = num(food.servingGrams);
  if (unitFamily(k) === "weight" && grams > 0) {
    const g = convertAmount(amount, k, "g");
    return g === null ? null : g / grams;
  }
  return null;
}

/**
 * Portion for an item: "3 whole", "80 g", "6 oz", "½ cup dry". `unit` is the
 * display unit an item was set in; when it is null or cannot be reached, the
 * food's own unit is used.
 */
export function portionLabel(food: ServingLike, quantity: unknown, unit: string | null = null): string {
  const foodUnit = food.servingUnit || "";
  if (unit && unitKey(unit) && unitKey(unit) !== unitKey(foodUnit)) {
    const converted = amountInUnit(food, quantity, unit);
    if (converted !== null) return `${fmtAmount(converted, unit)} ${unitLabel(unit)}`.trim();
  }
  const amount = num(food.servingSize) * num(quantity);
  if (COUNT_UNITS.includes(foodUnit.toLowerCase())) return `${fmtQty(amount)} ${foodUnit}`.trim();
  return `${fmtAmount(amount, foodUnit)} ${foodUnit}`.trim();
}

/** Amount in a unit: whole g / ml, "½" style for cups and spoons, otherwise up to 2 decimals. */
export function fmtAmount(amount: number, unit: string | null | undefined): string {
  const k = unitKey(unit);
  if (k === "g" || k === "ml") return String(Math.round(amount));
  if (k === "cup" || k === "tbsp" || k === "tsp") return fmtQty(amount);
  if (k === null) return fmtQty(amount);
  const r = roundAmount(amount, unit);
  return String(r).replace(/\.0+$/, "");
}
