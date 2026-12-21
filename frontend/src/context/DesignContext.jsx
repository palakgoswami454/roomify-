import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { STYLE_BY_ID } from "../lib/constants";
import { loadDraft, saveDesign, saveDraft } from "../lib/storage";
import { completeLayout } from "../lib/layout";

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
  palette: [],
  warnings: [],
  layout: {},
  generatedAt: null,
};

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

  const updateSetup = useCallback((changes) => {
    setDesign((d) => ({ ...d, setup: { ...d.setup, ...changes } }));
  }, []);

  /** Store a fresh plan from the recommender (keeps the saved-design id so Save updates it). */
  const applyPlan = useCallback((setup, plan) => {
    setDesign((d) => {
      const roomSize = { lengthCm: setup.lengthCm, widthCm: setup.widthCm };
      return {
        ...d,
        setup,
        items: plan.items,
        palette: plan.palette?.length ? plan.palette : STYLE_BY_ID[setup.style]?.palette ?? [],
        warnings: plan.warnings ?? [],
        layout: completeLayout(plan.items, {}, roomSize),
        generatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const replaceItem = useCallback((oldId, product) => {
    setDesign((d) => {
      const items = d.items.map((item) => (item.id === oldId ? product : item));
      const layout = { ...d.layout };
      // The new piece takes the old one's spot and rotation.
      if (layout[oldId]) layout[product.id] = layout[oldId];
      delete layout[oldId];
      return { ...d, items, layout: completeLayout(items, layout, room) };
    });
  }, [room]);

  const removeItem = useCallback((id) => {
    setDesign((d) => {
      const layout = { ...d.layout };
      delete layout[id];
      return { ...d, items: d.items.filter((item) => item.id !== id), layout };
    });
  }, []);

  const addItem = useCallback((product) => {
    setDesign((d) => {
      const items = [...d.items, product];
      const categories = d.setup.categories.includes(product.category)
        ? d.setup.categories
        : [...d.setup.categories, product.category];
      return { ...d, items, setup: { ...d.setup, categories }, layout: completeLayout(items, d.layout, room) };
    });
  }, [room]);

  const setLayout = useCallback((layout) => {
    setDesign((d) => ({ ...d, layout: typeof layout === "function" ? layout(d.layout) : layout }));
  }, []);

  const resetLayout = useCallback(() => {
    setDesign((d) => ({ ...d, layout: completeLayout(d.items, {}, room) }));
  }, [room]);

  /** Save to localStorage; returns the stored design. Throws a readable error if storage is full. */
  const save = useCallback((name) => {
    const stored = saveDesign({ ...design, name: name?.trim() || design.name || "Untitled room" });
    setDesign((d) => ({ ...d, id: stored.id, name: stored.name }));
    return stored;
  }, [design]);

  const openDesign = useCallback((saved) => {
    const setup = { ...EMPTY_SETUP, ...saved.setup };
    setDesign({
      ...EMPTY_DESIGN,
      ...saved,
      setup,
      layout: completeLayout(saved.items ?? [], saved.layout ?? {}, setup),
    });
  }, []);

  const startOver = useCallback(() => setDesign(EMPTY_DESIGN), []);

  const value = useMemo(
    () => ({
      design,
      room,
      hasPlan: design.items.length > 0 || Boolean(design.generatedAt),
      updateSetup,
      applyPlan,
      replaceItem,
      removeItem,
      addItem,
      setLayout,
      resetLayout,
      save,
      openDesign,
      startOver,
    }),
    [design, room, updateSetup, applyPlan, replaceItem, removeItem, addItem, setLayout, resetLayout, save, openDesign, startOver],
  );

  return <DesignContext.Provider value={value}>{children}</DesignContext.Provider>;
}

export function useDesign() {
  const context = useContext(DesignContext);
  if (!context) throw new Error("useDesign must be used inside <DesignProvider>");
  return context;
}
