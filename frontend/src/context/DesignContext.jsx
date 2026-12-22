import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { STYLE_BY_ID } from "../lib/constants";
import { loadDraft, saveDesign, saveDraft } from "../lib/storage";
import { completeLayout, expandPieces, pruneLayout, renameLayout } from "../lib/layout";
import { autoArrange } from "../lib/arrange";
import { clampOpening, newOpening } from "../lib/openings";

// The design currently being worked on: room setup, chosen furniture and floor plan.
const DesignContext = createContext(null);

export const EMPTY_SETUP = {
  roomType: "living_room",
  lengthCm: 450,
  widthCm: 380,
  unit: "m",
  budget: 150000,
  style: "japandi",
  categories: ["sofa", "coffee_table", "tv_unit", "rug", "floor_lamp"],
  quantities: {}, // { nightstand: 2 }
  owned: [], // [{ category, width_cm, depth_cm }] furniture already in the room
  catalog: "real",
  photo: null,
  analysis: null, // result of /api/analyze-photo for the current photo
  roomPalette: [], // hex colours from the photo
  matchRoomColours: true,
};

const EMPTY_DESIGN = {
  id: null,
  name: "",
  setup: EMPTY_SETUP,
  items: [],
  plans: [], // Save / Balanced / Splurge from the recommender
  selectedPlan: null, // id of the plan the items came from
  palette: [],
  warnings: [],
  layout: {},
  openings: [], // doors and windows on the walls
  render: null, // last AI render { image, prompt, seed, cleared, createdAt }
  generatedAt: null,
};

/** Fill in placements for every piece (products × quantity + owned furniture). */
function layoutFor(items, setup, layout) {
  const pieces = expandPieces(items, setup.owned);
  const room = { lengthCm: setup.lengthCm, widthCm: setup.widthCm };
  return completeLayout(pieces, pruneLayout(layout, pieces), room);
}

/** A designer-style starting layout for every piece. */
function arrangedLayout(items, setup, openings = []) {
  const room = { lengthCm: setup.lengthCm, widthCm: setup.widthCm };
  return autoArrange(expandPieces(items, setup.owned), room, openings);
}

/** Reuse placements by category when switching plans, so the room doesn't reshuffle. */
function carryPlacements(oldItems, newItems, layout) {
  const next = { ...layout };
  for (const item of newItems) {
    const before = oldItems.find((o) => o.category === item.category);
    if (before && before.id !== item.id) Object.assign(next, renameLayout(
      Object.fromEntries(Object.entries(layout).filter(([k]) => k === before.id || k.startsWith(`${before.id}#`))),
      before.id, item.id,
    ));
  }
  return next;
}

export function DesignProvider({ children }) {
  const [design, setDesign] = useState(() => {
    const draft = loadDraft();
    return draft ? { ...EMPTY_DESIGN, ...draft, setup: { ...EMPTY_SETUP, ...draft.setup } } : EMPTY_DESIGN;
  });

  // Keep the work in progress across refreshes (debounced so dragging stays smooth).
  const timer = useRef();
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveDraft(design), 400);
    return () => clearTimeout(timer.current);
  }, [design]);

  const room = useMemo(
    () => ({ lengthCm: design.setup.lengthCm, widthCm: design.setup.widthCm }),
    [design.setup.lengthCm, design.setup.widthCm],
  );
  const pieces = useMemo(() => expandPieces(design.items, design.setup.owned), [design.items, design.setup.owned]);

  const updateSetup = useCallback((changes) => {
    setDesign((d) => ({ ...d, setup: { ...d.setup, ...changes } }));
  }, []);

  /** Store a fresh recommendation (keeps the saved-design id so Save updates it). */
  const applyPlan = useCallback((setup, response) => {
    setDesign((d) => ({
      ...d,
      setup,
      items: response.items,
      plans: response.plans ?? [],
      selectedPlan: response.selected_plan ?? null,
      palette: response.palette?.length ? response.palette : STYLE_BY_ID[setup.style]?.palette ?? [],
      warnings: response.warnings ?? [],
      // Doors and windows stay if the room size didn't change.
      openings: d.setup.lengthCm === setup.lengthCm && d.setup.widthCm === setup.widthCm ? d.openings ?? [] : [],
      layout: arrangedLayout(
        response.items, setup,
        d.setup.lengthCm === setup.lengthCm && d.setup.widthCm === setup.widthCm ? d.openings ?? [] : [],
      ),
      generatedAt: new Date().toISOString(),
    }));
  }, []);

  /** Switch to another of the recommender's plans. */
  const selectPlan = useCallback((planId) => {
    setDesign((d) => {
      const plan = d.plans.find((p) => p.id === planId);
      if (!plan) return d;
      const layout = carryPlacements(d.items, plan.items, d.layout);
      return { ...d, items: plan.items, selectedPlan: plan.id, layout: layoutFor(plan.items, d.setup, layout) };
    });
  }, []);

  const replaceItem = useCallback((oldId, product) => {
    setDesign((d) => {
      const old = d.items.find((i) => i.id === oldId);
      const replacement = { ...product, quantity: old?.quantity ?? 1 };
      const items = d.items.map((item) => (item.id === oldId ? replacement : item));
      // The new piece takes the old one's spot and rotation.
      const layout = renameLayout(d.layout, oldId, product.id);
      return { ...d, items, layout: layoutFor(items, d.setup, layout) };
    });
  }, []);

  const setQuantity = useCallback((id, quantity) => {
    setDesign((d) => {
      const items = d.items.map((item) => (item.id === id ? { ...item, quantity } : item));
      const target = items.find((i) => i.id === id);
      const quantities = { ...d.setup.quantities, [target.category]: quantity };
      const setup = { ...d.setup, quantities };
      return { ...d, items, setup, layout: layoutFor(items, setup, d.layout) };
    });
  }, []);

  const removeItem = useCallback((id) => {
    setDesign((d) => {
      const items = d.items.filter((item) => item.id !== id);
      return { ...d, items, layout: layoutFor(items, d.setup, d.layout) };
    });
  }, []);

  const addItem = useCallback((product) => {
    setDesign((d) => {
      const items = [...d.items, { ...product, quantity: product.quantity ?? 1 }];
      const categories = d.setup.categories.includes(product.category)
        ? d.setup.categories
        : [...d.setup.categories, product.category];
      const setup = { ...d.setup, categories };
      return { ...d, items, setup, layout: layoutFor(items, setup, d.layout) };
    });
  }, []);

  const setRender = useCallback(
    (render) => setDesign((d) => ({ ...d, render: typeof render === "function" ? render(d.render) : render })),
    [],
  );

  const setLayout = useCallback((layout) => {
    setDesign((d) => ({ ...d, layout: typeof layout === "function" ? layout(d.layout) : layout }));
  }, []);

  const resetLayout = useCallback(() => {
    setDesign((d) => ({ ...d, layout: arrangedLayout(d.items, d.setup, d.openings ?? []) }));
  }, []);

  const addOpening = useCallback((type, wall) => {
    setDesign((d) => ({ ...d, openings: [...(d.openings ?? []), newOpening(type, wall, d.setup.lengthCm ? { lengthCm: d.setup.lengthCm, widthCm: d.setup.widthCm } : room, d.openings ?? [])] }));
  }, [room]);

  const updateOpening = useCallback((id, changes) => {
    setDesign((d) => {
      const roomSize = { lengthCm: d.setup.lengthCm, widthCm: d.setup.widthCm };
      return { ...d, openings: (d.openings ?? []).map((o) => (o.id === id ? clampOpening({ ...o, ...changes }, roomSize) : o)) };
    });
  }, []);

  const removeOpening = useCallback((id) => {
    setDesign((d) => ({ ...d, openings: (d.openings ?? []).filter((o) => o.id !== id) }));
  }, []);

  /** Save to localStorage; returns the stored design. Throws a readable error if storage is full. */
  const save = useCallback((name) => {
    const stored = saveDesign({ ...design, name: name?.trim() || design.name || "Untitled room" });
    setDesign((d) => ({ ...d, id: stored.id, name: stored.name }));
    return stored;
  }, [design]);

  const openDesign = useCallback((saved) => {
    const setup = { ...EMPTY_SETUP, ...saved.setup };
    const items = saved.items ?? [];
    setDesign({ ...EMPTY_DESIGN, ...saved, setup, layout: layoutFor(items, setup, saved.layout ?? {}) });
  }, []);

  const startOver = useCallback(() => setDesign(EMPTY_DESIGN), []);

  const value = useMemo(
    () => ({
      design,
      room,
      pieces,
      hasPlan: design.items.length > 0 || Boolean(design.generatedAt),
      updateSetup,
      applyPlan,
      selectPlan,
      replaceItem,
      setQuantity,
      removeItem,
      addItem,
      setLayout,
      resetLayout,
      addOpening,
      updateOpening,
      removeOpening,
      setRender,
      save,
      openDesign,
      startOver,
    }),
    [design, room, pieces, updateSetup, applyPlan, selectPlan, replaceItem, setQuantity, removeItem, addItem,
      setLayout, resetLayout, addOpening, updateOpening, removeOpening, setRender, save, openDesign, startOver],
  );

  return <DesignContext.Provider value={value}>{children}</DesignContext.Provider>;
}

export function useDesign() {
  const context = useContext(DesignContext);
  if (!context) throw new Error("useDesign must be used inside <DesignProvider>");
  return context;
}
