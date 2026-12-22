import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

const NUMERIC = ["servingSize", "servingGrams", "calories", "protein", "carbs", "fat", "saturatedFat", "fiber", "sugar", "sodium"] as const;
const OPTIONAL_NUMERIC = new Set<string>(["servingGrams", "saturatedFat", "fiber", "sugar", "sodium"]);

const INCLUDE = {
  parent: { select: { id: true, name: true } },
  variants: { orderBy: [{ brand: "asc" as const }, { name: "asc" as const }] },
};

function visible(userId: string) {
  return { OR: [{ userId }, { userId: null }] };
}

/** GET — one food with its generic (`parent`) and its specific items (`variants`). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const { id } = await params;
  const food = await prisma.foodItem.findFirst({ where: { id, ...visible(userId) }, include: INCLUDE });
  if (!food) return NextResponse.json({ error: "Food not found" }, { status: 404 });
  return NextResponse.json(food);
}

/**
 * PATCH — name / brand / barcode / serving / macros / parentId (null detaches a
 * specific item). A shared row (USDA, Open Food Facts cache) is never edited in
 * place: the changes are applied to a copy owned by the user, returned with 201.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const { id } = await params;
  const food = await prisma.foodItem.findFirst({ where: { id, ...visible(userId) } });
  if (!food) return NextResponse.json({ error: "Food not found" }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
    data.name = name;
  }
  if (body.brand !== undefined) data.brand = body.brand ? String(body.brand).trim() || null : null;
  if (body.barcode !== undefined) data.barcode = body.barcode ? String(body.barcode).trim() || null : null;
  if (body.servingUnit !== undefined) data.servingUnit = String(body.servingUnit).trim() || "g";
  for (const key of NUMERIC) {
    if (body[key] === undefined) continue;
    if (body[key] === null || body[key] === "") {
      if (OPTIONAL_NUMERIC.has(key)) data[key] = null;
      continue;
    }
    const n = Number(body[key]);
    if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: `${key} must be a number` }, { status: 400 });
    data[key] = key === "servingSize" && n === 0 ? 1 : n;
  }
  if (body.parentId !== undefined) {
    if (body.parentId === null || body.parentId === "") {
      data.parentId = null;
    } else {
      const parentId = String(body.parentId);
      if (parentId === id) return NextResponse.json({ error: "A food cannot be its own generic" }, { status: 400 });
      const parent = await prisma.foodItem.findFirst({ where: { id: parentId, ...visible(userId) }, select: { id: true, parentId: true } });
      if (!parent) return NextResponse.json({ error: "Generic food not found" }, { status: 404 });
      if (parent.parentId) return NextResponse.json({ error: "A specific item cannot hold items of its own" }, { status: 400 });
      const ownVariants = await prisma.foodItem.count({ where: { parentId: id } });
      if (ownVariants > 0) return NextResponse.json({ error: "This food has specific items of its own; move those first" }, { status: 400 });
      data.parentId = parent.id;
    }
  }

  if (food.userId !== userId) {
    // Shared row: adopt a copy rather than rewriting what other rows reference.
    const copy = await prisma.foodItem.create({
      data: {
        userId,
        name: food.name,
        brand: food.brand,
        barcode: food.barcode,
        servingSize: food.servingSize,
        servingUnit: food.servingUnit,
        servingGrams: food.servingGrams,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        saturatedFat: food.saturatedFat,
        fiber: food.fiber,
        sugar: food.sugar,
        sodium: food.sodium,
        source: food.source,
        externalId: food.externalId,
        isCustom: true,
        parentId: food.parentId,
        ...data,
      },
      include: INCLUDE,
    });
    return NextResponse.json(copy, { status: 201 });
  }

  const updated = await prisma.foodItem.update({ where: { id }, data, include: INCLUDE });
  return NextResponse.json(updated);
}

/** DELETE — the user's own row. Specific items of a deleted generic become standalone foods (parentId → null). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const { id } = await params;
  const food = await prisma.foodItem.findFirst({ where: { id, userId }, select: { id: true } });
  if (!food) return NextResponse.json({ error: "Food not found or not owned by user" }, { status: 404 });
  await prisma.foodItem.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
