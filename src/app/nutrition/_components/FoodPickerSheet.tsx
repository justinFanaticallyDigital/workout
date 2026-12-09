"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Btn, MacroTriple, SearchIcon, Sheet, Stamp } from "@/components/kit";
import { fmtKcal, fmtQty } from "@/lib/nutrition-math";
import { toFoodView, type FoodView } from "@/lib/nutrition-view";
import { plural } from "@/lib/training";
import NewFoodSheet, { type Food } from "./NewFoodSheet";

interface FoodPickerSheetProps {
  open: boolean;
  onClose: () => void;
  onPick: (food: FoodView) => void;
  title?: string;
  /** Only generic / standalone foods are listed (no specific items, no nesting). */
  genericOnly?: boolean;
  /** Hide this row (the generic food a picker is adding items to). */
  excludeId?: string | null;
}

/** A row in the list: a library food, one of its specific items, or an external hit. */
interface Row {
  food: Food;
  /** Shown under the name: "↳ Almonds" for a specific item. */
  context: string | null;
  /** Rendered indented, under its expanded generic. */
  nested: boolean;
}

/**
 * Search the food library. The user's library shows before a query: generic
 * foods, each expanding to its specific items (brands, varieties). Typing
 * filters it instantly and adds USDA / Open Food Facts hits after a short
 * debounce. External hits are saved to the library on pick so they get an id.
 */
export default function FoodPickerSheet({ open, onClose, onPick, title = "Add ingredient", genericOnly = false, excludeId = null }: FoodPickerSheetProps) {
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState<Food[] | null>(null);
  const [results, setResults] = useState<Food[]>([]);
  const [loading, setLoading] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults([]);
    setExpanded(new Set());
    const ctrl = new AbortController();
    fetch("/api/nutrition/foods?mine=1", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { foods: [] }))
      .then((d) => setLibrary(d.foods ?? []))
      .catch(() => setLibrary([]));
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [open]);

  const q = query.trim();
  useEffect(() => {
    if (!open || q.length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/nutrition/foods?search=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { foods: [] }))
        .then((d) => setResults(d.foods ?? []))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [open, q]);

  const rows = useMemo<Row[]>(() => {
    const lib = (library ?? []).filter((f) => f.id !== excludeId);
    if (q.length < 2) {
      const out: Row[] = [];
      for (const f of lib) {
        out.push({ food: f, context: null, nested: false });
        if (!genericOnly && f.id && expanded.has(f.id)) {
          for (const v of f.variants ?? []) out.push({ food: v, context: null, nested: true });
        }
      }
      return out;
    }
    const needle = q.toLowerCase();
    const hit = (f: Food) => f.name.toLowerCase().includes(needle) || (f.brand ?? "").toLowerCase().includes(needle);
    const out: Row[] = [];
    const seen = new Set<string>();
    for (const f of lib) {
      if (hit(f)) {
        out.push({ food: f, context: null, nested: false });
        if (f.id) seen.add(f.id);
      }
      if (genericOnly) continue;
      for (const v of f.variants ?? []) {
        if (hit(v)) {
          out.push({ food: v, context: `↳ ${f.name}`, nested: false });
          if (v.id) seen.add(v.id);
        }
      }
    }
    for (const f of results) {
      if (f.id && (seen.has(f.id) || f.id === excludeId)) continue;
      if (genericOnly && f.parentId) continue;
      out.push({ food: f, context: f.parent ? `↳ ${f.parent.name}` : null, nested: false });
    }
    return out;
  }, [q, library, results, expanded, genericOnly, excludeId]);

  const pick = async (f: Food) => {
    if (saving) return;
    if (f.id) return onPick(toFoodView({ ...f, id: f.id }));
    setSaving(true);
    try {
      const res = await fetch("/api/nutrition/foods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      if (!res.ok) throw new Error("save failed");
      onPick(toFoodView(await res.json()));
    } catch {
      /* keep the sheet open so the user can try another food */
    } finally {
      setSaving(false);
    }
  };

  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onRow = (row: Row) => {
    const n = row.food.variants?.length ?? 0;
    if (!genericOnly && q.length < 2 && n > 0 && row.food.id && !row.nested) return toggle(row.food.id);
    void pick(row.food);
  };

  return (
    <>
      <Sheet
        open={open && !newOpen}
        onClose={onClose}
        title={title}
        footer={
          <Btn kind="quiet" fullWidth onClick={() => setNewOpen(true)}>
            + New food by hand
          </Btn>
        }
      >
        <label className="flex items-center gap-2 rounded-ft-md border border-ft-border bg-ft-surface-raised px-3 py-2.5">
          <SearchIcon size={16} className="text-ft-dim" />
          <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search foods" className="w-full bg-transparent font-body text-[14px] text-ft-white outline-none placeholder:text-ft-muted" />
        </label>
        <div className="t-eyebrow mb-1 mt-3">{q.length < 2 ? (library === null ? "Loading library" : `Library · ${library.length}`) : loading ? "Searching" : `${rows.length} results`}</div>
        <ul className="divide-y divide-ft-border-faint">
          {rows.length === 0 && library !== null && !loading && <li className="py-4 font-body text-[13px] text-ft-dim">{q.length < 2 ? "No foods in your library yet." : "Nothing matched."}</li>}
          {rows.map((row, i) => {
            const f = row.food;
            const n = genericOnly ? 0 : f.variants?.length ?? 0;
            const isGroup = q.length < 2 && n > 0 && !row.nested;
            const open = !!f.id && expanded.has(f.id);
            return (
              <li key={`${f.id ?? f.source}-${i}`} className={row.nested ? "bg-ft-surface-alt/60" : ""}>
                <button type="button" onClick={() => onRow(row)} disabled={saving} className={["flex w-full items-center gap-3 py-2.5 text-left disabled:opacity-60", row.nested ? "pl-5" : ""].join(" ")}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-data text-[13.5px] font-semibold text-ft-white">
                      {row.nested && <span className="mr-1.5 text-ft-dim">↳</span>}
                      {f.name}
                    </div>
                    <div className="truncate font-body text-[11.5px] text-ft-dim">
                      {row.context ? `${row.context} · ` : ""}
                      {fmtQty(f.servingSize)} {f.servingUnit}
                      {f.brand ? ` · ${f.brand}` : ""}
                    </div>
                    <MacroTriple f={Number(f.fat)} c={Number(f.carbs)} p={Number(f.protein)} size={10} gap={8} className="mt-0.5" />
                  </div>
                  <div className="text-right">
                    <div className="font-data text-[13px] font-bold text-ft-coral">{fmtKcal(f.calories)} cal</div>
                    {isGroup ? (
                      <Stamp className="mt-1">
                        {plural(n, "item")} {open ? "▴" : "▾"}
                      </Stamp>
                    ) : (
                      f.source !== "custom" && f.source !== "guide" && f.source !== "label-scan" && (
                        <Stamp tone="muted" className="mt-1">
                          {f.source}
                        </Stamp>
                      )
                    )}
                  </div>
                </button>
                {isGroup && open && (
                  <button type="button" onClick={() => void pick(f)} disabled={saving} className="flex w-full items-center gap-2 bg-ft-surface-alt/60 py-2 pl-5 text-left font-data text-[12px] font-semibold text-ft-accent disabled:opacity-60">
                    <span className="text-ft-dim">↳</span> Use generic {f.name}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Sheet>
      <NewFoodSheet
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onSaved={(food) => {
          setNewOpen(false);
          if (food.id) onPick(toFoodView({ ...food, id: food.id }));
        }}
      />
    </>
  );
}
