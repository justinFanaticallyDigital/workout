import type { MealSlotRole, MealType } from "@/generated/prisma/enums";
import { unitKey } from "@/lib/units";

/** Shared by the /api/nutrition/saved-meals routes (route files may only export handlers). */
export const SAVED_MEAL_INCLUDE = {
  items: { orderBy: { sortOrder: "asc" as const }, include: { foodItem: true } },
  template: { include: { slots: { orderBy: { sortOrder: "asc" as const } } } },
  _count: { select: { daySlots: true } },
};

const ROLES = new Set<string>(["protein", "carb", "fat", "filling", "flavor"]);

const MEAL_TYPES = new Set<string>(["breakfast", "lunch", "dinner", "snack"]);

export interface SavedMealItemInput {
  foodItemId: string;
  quantity: number;
  /** Display unit (g / oz / cup …); null = the food's own unit. */
  unit: string | null;
  role: MealSlotRole | null;
}

export function normalizeItems(raw: unknown): SavedMealItemInput[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SavedMealItemInput[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") return null;
    const { foodItemId, quantity, unit, role } = r as { foodItemId?: unknown; quantity?: unknown; unit?: unknown; role?: unknown };
    if (typeof foodItemId !== "string") return null;
    const q = Number(quantity ?? 1);
    if (!Number.isFinite(q) || q <= 0) return null;
    if (role != null && !ROLES.has(String(role))) return null;
    const u = unit == null || unit === "" ? null : unitKey(String(unit));
    out.push({ foodItemId, quantity: q, unit: u, role: (role as MealSlotRole | null | undefined) ?? null });
  }
  return out;
}

export function normalizeMealType(raw: unknown): MealType | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  return MEAL_TYPES.has(String(raw)) ? (String(raw) as MealType) : undefined;
}
