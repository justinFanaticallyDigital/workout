import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthUserId } from "@/lib/auth-helpers";
import { num } from "@/lib/nutrition-math";
import type { Food } from "../../_components/NewFoodSheet";
import FoodDetail from "./_components/FoodDetail";

export const dynamic = "force-dynamic";

type Row = { id: string; name: string; brand: string | null; barcode: string | null; servingSize: unknown; servingUnit: string; calories: unknown; protein: unknown; carbs: unknown; fat: unknown; source: string; parentId: string | null; userId: string | null };

function toFood(r: Row): Food {
  return { id: r.id, name: r.name, brand: r.brand, barcode: r.barcode, servingSize: num(r.servingSize), servingUnit: r.servingUnit, calories: num(r.calories), protein: num(r.protein), carbs: num(r.carbs), fat: num(r.fat), source: r.source, parentId: r.parentId };
}

/** Food page — the generic food's facts and the specific items (brands, varieties) filed under it. A specific item's URL opens its generic. */
export default async function FoodPage({ params }: { params: Promise<{ foodId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) redirect("/signin");
  const { foodId } = await params;
  const visible = { OR: [{ userId }, { userId: null }] };
  const food = await prisma.foodItem.findFirst({
    where: { id: foodId, ...visible },
    include: { variants: { where: visible, orderBy: [{ brand: "asc" }, { name: "asc" }] } },
  });
  if (!food) notFound();
  if (food.parentId) redirect(`/nutrition/foods/${food.parentId}`);

  return <FoodDetail food={{ ...toFood(food), variants: food.variants.map(toFood) }} owned={food.userId === userId} />;
}
