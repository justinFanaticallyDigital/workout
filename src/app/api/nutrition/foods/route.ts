import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";

/**
 * GET /api/nutrition/foods?search=chicken | ?barcode=123 | ?mine=1
 * Search local food database + optionally USDA FoodData Central.
 * `mine=1` lists the library: generic / standalone foods (parentId null) with their specific items in `variants`.
 * Search and barcode hits may be specific items; they carry `parent: { id, name }`.
 */
const PARENT_SELECT = { parent: { select: { id: true, name: true } } };

export async function GET(request: NextRequest) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? "";
  const barcode = searchParams.get("barcode") ?? "";

  // Search by barcode first
  if (barcode) {
    const food = await prisma.foodItem.findFirst({
      where: { barcode, OR: [{ userId }, { userId: null }] },
      include: PARENT_SELECT,
      orderBy: { createdAt: "desc" },
    });
    if (food) {
      return NextResponse.json({ foods: [food], source: "local" });
    }
    // Try USDA/Open Food Facts lookup
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`
      );
      if (offRes.ok) {
        const offData = await offRes.json();
        if (offData.status === 1 && offData.product) {
          const p = offData.product;
          const n = p.nutriments ?? {};
          const food = {
            id: null,
            name: p.product_name ?? "Unknown",
            brand: p.brands ?? null,
            barcode,
            servingSize: p.serving_quantity ?? 100,
            servingUnit: "g",
            calories: n["energy-kcal_100g"] ?? 0,
            protein: n.proteins_100g ?? 0,
            carbs: n.carbohydrates_100g ?? 0,
            fat: n.fat_100g ?? 0,
            fiber: n.fiber_100g ?? null,
            sugar: n.sugars_100g ?? null,
            sodium: n.sodium_100g ? n.sodium_100g * 1000 : null, // convert to mg
            source: "openfoodfacts",
            externalId: barcode,
            parent: null,
          };
          return NextResponse.json({ foods: [food], source: "openfoodfacts" });
        }
      }
    } catch {
      // External lookup failed, continue
    }
    return NextResponse.json({ foods: [], source: "none" });
  }

  // Library listing (no query): the user's own foods plus shared cached ones, same set the Nutrition tile counts.
  if (searchParams.get("mine") === "1" && search.length < 2) {
    const foods = await prisma.foodItem.findMany({
      where: { OR: [{ userId }, { userId: null }], parentId: null },
      include: { variants: { where: { OR: [{ userId }, { userId: null }] }, orderBy: [{ brand: "asc" }, { name: "asc" }] } },
      orderBy: { name: "asc" },
      take: 300,
    });
    return NextResponse.json({ foods, source: "local" });
  }

  // Search by name
  if (search.length < 2) {
    return NextResponse.json({ foods: [] });
  }

  // Search local database (user's custom foods + global cached foods)
  const localFoods = await prisma.foodItem.findMany({
    where: {
      OR: [{ name: { contains: search, mode: "insensitive" } }, { brand: { contains: search, mode: "insensitive" } }],
      AND: [{ OR: [{ userId }, { userId: null }, { isCustom: false }] }],
    },
    include: PARENT_SELECT,
    take: 20,
    orderBy: { name: "asc" },
  });

  // If we have enough local results, return them
  if (localFoods.length >= 10) {
    return NextResponse.json({ foods: localFoods, source: "local" });
  }

  // Supplement with USDA FoodData Central (free API, no key needed for basic search)
  let usdaFoods: Record<string, unknown>[] = [];
  try {
    const usdaRes = await fetch(
      `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(search)}&pageSize=10&dataType=Foundation,SR%20Legacy&api_key=DEMO_KEY`
    );
    if (usdaRes.ok) {
      const usdaData = await usdaRes.json();
      usdaFoods = (usdaData.foods ?? []).map((f: Record<string, unknown>) => {
        const nutrients = (f.foodNutrients ?? []) as { nutrientName: string; value: number }[];
        const getNutrient = (name: string) =>
          nutrients.find((n) => n.nutrientName === name)?.value ?? 0;
        return {
          id: null,
          name: f.description as string,
          brand: f.brandName ?? null,
          barcode: null,
          servingSize: 100,
          servingUnit: "g",
          calories: getNutrient("Energy"),
          protein: getNutrient("Protein"),
          carbs: getNutrient("Carbohydrate, by difference"),
          fat: getNutrient("Total lipid (fat)"),
          fiber: getNutrient("Fiber, total dietary") || null,
          sugar: getNutrient("Sugars, total including NLEA") || null,
          sodium: getNutrient("Sodium, Na") || null,
          source: "usda",
          externalId: String(f.fdcId),
          parent: null,
        };
      });
    }
  } catch {
    // USDA lookup failed, use local only
  }

  // Merge: local first, then USDA (deduplicated by name)
  const localNames = new Set(localFoods.map((f) => f.name.toLowerCase()));
  const merged = [
    ...localFoods,
    ...usdaFoods.filter((f) => !localNames.has((f.name as string).toLowerCase())),
  ];

  return NextResponse.json({ foods: merged.slice(0, 20), source: "mixed" });
}

/**
 * POST /api/nutrition/foods
 * Create a custom food item (or cache a USDA/OFF food). `parentId` files it as a
 * specific item under a generic food; such rows are always the user's own.
 */
const EXTERNAL_SOURCES = new Set(["usda", "openfoodfacts"]);

export async function POST(request: NextRequest) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const body = await request.json();

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  let parentId: string | null = null;
  if (body.parentId) {
    const parent = await prisma.foodItem.findFirst({ where: { id: String(body.parentId), OR: [{ userId }, { userId: null }] }, select: { id: true, parentId: true } });
    if (!parent) return NextResponse.json({ error: "Generic food not found" }, { status: 404 });
    if (parent.parentId) return NextResponse.json({ error: "A specific item cannot hold items of its own" }, { status: 400 });
    parentId = parent.id;
  }

  const food = await prisma.foodItem.create({
    data: {
      userId: EXTERNAL_SOURCES.has(body.source) && !parentId ? null : userId,
      parentId,
      name: body.name.trim(),
      brand: body.brand ? String(body.brand).trim() || null : null,
      barcode: body.barcode ? String(body.barcode).trim() || null : null,
      servingSize: body.servingSize ?? 100,
      servingUnit: body.servingUnit ?? "g",
      servingGrams: Number(body.servingGrams) > 0 ? Number(body.servingGrams) : null,
      calories: body.calories ?? 0,
      protein: body.protein ?? 0,
      carbs: body.carbs ?? 0,
      fat: body.fat ?? 0,
      saturatedFat: body.saturatedFat ?? null,
      fiber: body.fiber ?? null,
      sugar: body.sugar ?? null,
      sodium: body.sodium ?? null,
      source: body.source ?? "custom",
      externalId: body.externalId ?? null,
      isCustom: !EXTERNAL_SOURCES.has(body.source),
    },
    include: PARENT_SELECT,
  });

  return NextResponse.json(food, { status: 201 });
}

/**
 * DELETE /api/nutrition/foods?id=...
 * Delete a custom food item owned by the user.
 */
export async function DELETE(request: NextRequest) {
  const [userId, authError] = await requireAuth();
  if (authError) return authError;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const food = await prisma.foodItem.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!food) {
    return NextResponse.json({ error: "Food not found or not owned by user" }, { status: 404 });
  }

  await prisma.foodItem.delete({ where: { id } });

  return NextResponse.json({ deleted: true });
}
