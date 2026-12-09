import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthUserId } from "@/lib/auth-helpers";
import ScanScreen from "./_components/ScanScreen";

export const dynamic = "force-dynamic";

/** Label / barcode scan — camera viewfinder (dark). ?mealId=&role= say which slot the saved food fills; ?parentId= files it under a generic food. */
export default async function ScanPage({ searchParams }: { searchParams: Promise<{ mealId?: string; role?: string; parentId?: string; back?: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) redirect("/signin");
  const { mealId, role, parentId, back } = await searchParams;
  const [meal, parent] = await Promise.all([
    mealId ? prisma.savedMeal.findFirst({ where: { id: mealId, userId }, select: { id: true, name: true } }) : null,
    parentId ? prisma.foodItem.findFirst({ where: { id: parentId, parentId: null, OR: [{ userId }, { userId: null }] }, select: { id: true, name: true } }) : null,
  ]);
  const safeBack = back && back.startsWith("/") && !back.startsWith("//") ? back : meal ? `/nutrition/meals/${meal.id}` : parent ? `/nutrition/foods/${parent.id}` : "/nutrition/foods";
  return <ScanScreen mealId={meal?.id ?? null} mealName={meal?.name ?? null} role={role ?? null} parentId={parent?.id ?? null} parentName={parent?.name ?? null} back={safeBack} />;
}
