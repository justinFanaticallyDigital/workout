"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Btn, CameraIcon, Card, ConfirmSheet, MacroTriple, ScreenHeader, SectionHeader, Sheet, Stamp } from "@/components/kit";
import { useToast } from "@/components/ui/Toast";
import { fmtKcal, fmtQty } from "@/lib/nutrition-math";
import type { FoodView } from "@/lib/nutrition-view";
import { plural } from "@/lib/training";
import FoodPickerSheet from "../../../_components/FoodPickerSheet";
import NewFoodSheet, { type Food } from "../../../_components/NewFoodSheet";
import { scanHref } from "../../../_components/scan-store";

interface FoodDetailProps {
  food: Food;
  /** The generic row belongs to the user (shared USDA / Open Food Facts rows are adopted on first edit). */
  owned: boolean;
}

const SOURCE_STAMP = (source: string) => (source === "custom" || source === "guide" ? null : source === "label-scan" ? "label" : source);

/**
 * One generic food (Almonds, Granola) with commonly accepted facts, and the
 * specific items under it — added by hand, by barcode / label scan, or moved
 * in from the library. Every change goes through /api/nutrition/foods/[id].
 */
export default function FoodDetail({ food: initial, owned: initialOwned }: FoodDetailProps) {
  const router = useRouter();
  const toast = useToast();
  const [food, setFood] = useState(initial);
  const [owned, setOwned] = useState(initialOwned);
  const [editOpen, setEditOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editItem, setEditItem] = useState<Food | null>(null);
  const [deleteItem, setDeleteItem] = useState<Food | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
  const selfHref = `/nutrition/foods/${food.id}`;
  const variants = food.variants ?? [];
  const menuItem = variants.find((v) => v.id === menuId) ?? null;

  const reload = useCallback(
    async (id: string = food.id as string) => {
      const res = await fetch(`/api/nutrition/foods/${id}`);
      if (!res.ok) throw new Error("Couldn't reload the food.");
      const f: Food = await res.json();
      setFood({ ...f, variants: f.variants ?? [] });
    },
    [food.id],
  );

  /** PATCH a row; a shared row comes back as an owned copy (201) and the page moves to it. */
  const patch = async (id: string, body: Record<string, unknown>) => {
    const res = await fetch(`/api/nutrition/foods/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    return (await res.json()) as Food;
  };

  const onGenericSaved = (saved: Food) => {
    setEditOpen(false);
    if (saved.id && saved.id !== food.id) {
      // A shared row was adopted: continue on the user's own copy.
      setOwned(true);
      router.replace(`/nutrition/foods/${saved.id}`);
      setFood({ ...saved, variants: saved.variants ?? variants });
      return;
    }
    setFood((f) => ({ ...f, ...saved, variants: f.variants }));
  };

  const addFromLibrary = async (picked: FoodView) => {
    setPickOpen(false);
    if (picked.id === food.id) return;
    try {
      await patch(picked.id, { parentId: food.id });
      await reload();
      toast.success(`${picked.name} filed under ${food.name}`);
    } catch (e) {
      fail(e);
    }
  };

  const detach = async (item: Food) => {
    setMenuId(null);
    try {
      await patch(item.id as string, { parentId: null });
      await reload();
      toast.success(`${item.name} is a standalone food`);
    } catch (e) {
      fail(e);
    }
  };

  const removeItem = async () => {
    const item = deleteItem;
    if (!item?.id) return;
    const res = await fetch(`/api/nutrition/foods/${item.id}`, { method: "DELETE" });
    setDeleteItem(null);
    if (!res.ok) return fail(new Error("Couldn't delete the item."));
    setFood((f) => ({ ...f, variants: (f.variants ?? []).filter((v) => v.id !== item.id) }));
    toast.success(`${item.name} deleted`);
  };

  const removeGeneric = async () => {
    const res = await fetch(`/api/nutrition/foods/${food.id}`, { method: "DELETE" });
    if (!res.ok) {
      setDeleteOpen(false);
      return fail(new Error("Couldn't delete the food."));
    }
    toast.success(`${food.name} deleted`);
    router.push("/nutrition/foods");
    router.refresh();
  };

  const sourceStamp = SOURCE_STAMP(food.source);

  return (
    <div className="pb-10">
      <ScreenHeader
        title={food.name}
        back={{ href: "/nutrition/foods", label: "Foods" }}
        right={
          <Btn kind="ghost" small onClick={() => setEditOpen(true)}>
            Edit
          </Btn>
        }
      />

      <div className="px-5">
        <Card className="px-4 py-3.5">
          <div className="flex items-center gap-2">
            <span className="t-eyebrow flex-1">Generic</span>
            {!owned && <Stamp tone="muted">Shared</Stamp>}
            {sourceStamp && <Stamp tone="muted">{sourceStamp}</Stamp>}
          </div>
          <div className="mt-1.5 flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-data text-[30px] font-bold leading-none text-ft-coral">
                {fmtKcal(food.calories)} <span className="text-[11px] font-medium text-ft-dim">CAL</span>
              </div>
              <div className="mt-1.5 font-body text-[12.5px] text-ft-light">
                per {fmtQty(food.servingSize)} {food.servingUnit}
                {food.brand ? ` · ${food.brand}` : ""}
              </div>
            </div>
          </div>
          <MacroTriple f={food.fat} c={food.carbs} p={food.protein} size={11} gap={12} className="mt-2.5" />
        </Card>
      </div>

      <SectionHeader title="Specific items" stamp={variants.length ? plural(variants.length, "item") : undefined} className="mt-6" />
      <div className="flex flex-col gap-2 px-5">
        {variants.length === 0 && (
          <Card band={false} className="px-4 py-4">
            <div className="font-body text-[13px] text-ft-dim">No specific items yet.</div>
          </Card>
        )}
        {variants.map((v) => {
          const stamp = SOURCE_STAMP(v.source);
          return (
            <button key={v.id} type="button" onClick={() => setMenuId(v.id)} className="text-left">
              <Card band={false} className="px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-data text-[13.5px] font-semibold text-ft-white">{v.name}</div>
                    <div className="truncate font-body text-[11.5px] text-ft-dim">
                      {fmtQty(v.servingSize)} {v.servingUnit}
                      {v.brand ? ` · ${v.brand}` : ""}
                      {v.barcode ? ` · ${v.barcode}` : ""}
                    </div>
                  </div>
                  <div className="font-data text-[13px] font-bold text-ft-coral">{fmtKcal(v.calories)} cal</div>
                  {stamp && <Stamp tone="muted">{stamp}</Stamp>}
                  <span className="font-data text-[11px] text-ft-dim">▾</span>
                </div>
                <MacroTriple f={v.fat} c={v.carbs} p={v.protein} size={10.5} gap={10} className="mt-1" />
              </Card>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex gap-2 px-5">
        <Btn small className="flex-1" onClick={() => setNewOpen(true)}>
          + New item
        </Btn>
        <Btn kind="ghost" small className="flex-1" href={scanHref({ parentId: food.id, back: selfHref })}>
          <CameraIcon size={14} />
          Scan
        </Btn>
        <Btn kind="quiet" small className="flex-1" onClick={() => setPickOpen(true)}>
          From library
        </Btn>
      </div>

      {owned && (
        <div className="mt-8 px-5">
          <Btn kind="ghost" small fullWidth className="!border-ft-coral/50 !text-ft-coral" onClick={() => setDeleteOpen(true)}>
            Delete food
          </Btn>
        </div>
      )}

      <NewFoodSheet open={editOpen} onClose={() => setEditOpen(false)} food={food} onSaved={onGenericSaved} />
      <NewFoodSheet
        open={newOpen}
        onClose={() => setNewOpen(false)}
        parentId={food.id}
        parentName={food.name}
        onSaved={(saved) => {
          setNewOpen(false);
          setFood((f) => ({ ...f, variants: [...(f.variants ?? []), saved] }));
          toast.success(`${saved.name} added`);
        }}
      />
      <NewFoodSheet
        open={editItem !== null}
        onClose={() => setEditItem(null)}
        food={editItem}
        onSaved={(saved) => {
          setEditItem(null);
          setFood((f) => ({ ...f, variants: (f.variants ?? []).map((v) => (v.id === editItem?.id || v.id === saved.id ? { ...v, ...saved } : v)) }));
        }}
      />
      <FoodPickerSheet open={pickOpen} onClose={() => setPickOpen(false)} onPick={addFromLibrary} title={`Add to ${food.name}`} genericOnly excludeId={food.id} />

      <Sheet open={menuItem !== null} onClose={() => setMenuId(null)} title={menuItem?.name ?? ""}>
        {menuItem && (
          <div className="flex flex-col gap-2">
            <div className="font-body text-[12.5px] text-ft-light">
              {fmtQty(menuItem.servingSize)} {menuItem.servingUnit} · {fmtKcal(menuItem.calories)} cal{menuItem.brand ? ` · ${menuItem.brand}` : ""}
            </div>
            <Btn kind="quiet" fullWidth onClick={() => { setMenuId(null); setEditItem(menuItem); }}>
              Edit item
            </Btn>
            <Btn kind="quiet" fullWidth onClick={() => void detach(menuItem)}>
              Make standalone
            </Btn>
            <Btn kind="ghost" fullWidth className="!border-ft-coral/50 !text-ft-coral" onClick={() => { setMenuId(null); setDeleteItem(menuItem); }}>
              Delete item
            </Btn>
          </div>
        )}
      </Sheet>
      <ConfirmSheet open={deleteItem !== null} onClose={() => setDeleteItem(null)} title={`Delete ${deleteItem?.name ?? "item"}?`} body="Meals that use it lose the ingredient." confirmLabel="Delete" danger onConfirm={removeItem} />
      <ConfirmSheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${food.name}?`}
        body={variants.length ? `Its ${plural(variants.length, "specific item")} stay in the library as standalone foods. Meals that use the generic lose the ingredient.` : "Meals that use it lose the ingredient."}
        confirmLabel="Delete"
        danger
        onConfirm={removeGeneric}
      />
    </div>
  );
}
