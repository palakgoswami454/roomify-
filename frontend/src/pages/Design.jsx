import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { Bookmark, LayoutGrid, Palette, Pencil, Plus } from "lucide-react";
import PageTransition from "../components/PageTransition";
import ProductCard from "../components/ProductCard";
import PlanPicker from "../components/PlanPicker";
import MoodBoard from "../components/MoodBoard";
import AIRender from "../components/AIRender";
import BudgetPanel from "../components/BudgetPanel";
import AlternativesModal from "../components/AlternativesModal";
import SaveDesignDialog from "../components/SaveDesignDialog";
import EmptyState from "../components/EmptyState";
import FurnitureGlyph from "../components/FurnitureGlyph";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { summarizeBudget } from "../lib/budget";
import { CATEGORIES, ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";
import { formatINR, formatMeters } from "../lib/format";

export default function Design() {
  const { design, hasPlan, replaceItem, removeItem, addItem, selectPlan, setQuantity, setRender } = useDesign();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [modal, setModal] = useState(null); // { mode: "replace" | "add", item? }
  const [saveOpen, setSaveOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);

  const { setup, items } = design;
  const summary = useMemo(() => summarizeBudget(items, setup.budget), [items, setup.budget]);

  if (!hasPlan) {
    return (
      <EmptyState
        title="No design yet"
        text="Set up your room with its size, budget and style, and roomify will pick the furniture."
        action={{ to: "/setup", label: "Design your space" }}
      />
    );
  }

  const style = STYLE_BY_ID[setup.style];
  const room = ROOM_BY_ID[setup.roomType];
  const palette = design.palette?.length ? design.palette : style.palette;
  const present = new Set(items.map((i) => i.category));
  const addable = room.allowed.filter((c) => !present.has(c));

  const handlePick = (product) => {
    if (modal.mode === "replace") {
      replaceItem(modal.item.id, product);
      notify(`Replaced with ${product.name}.`);
    } else {
      addItem(product);
      notify(`Added ${product.name}.`);
    }
    setModal(null);
  };

  const pieceCount = items.reduce((n, i) => n + (i.quantity ?? 1), 0);
  const currentPlan = design.plans?.find((p) => p.id === design.selectedPlan);
  const customised = Boolean(currentPlan) && (
    currentPlan.items.length !== items.length
    || currentPlan.items.some((p) => !items.find((i) => i.id === p.id && (i.quantity ?? 1) === (p.quantity ?? 1)))
  );

  const handleSelectPlan = (planId) => {
    selectPlan(planId);
    const plan = design.plans.find((p) => p.id === planId);
    notify(`Switched to the ${plan.label} plan: ${formatINR(plan.total_cost)}.`);
  };

  const handleQuantity = (item, quantity) => setQuantity(item.id, quantity);

  const handleRemove = (item) => {
    removeItem(item.id);
    notify(`Removed ${item.name}. ${formatINR(item.price)} back in your budget.`);
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 lg:pt-14">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sage-deep">{design.name || "Unsaved design"}</p>
            <h1 className="mt-1 text-[clamp(2.4rem,5vw,4rem)] text-olive">
              {style.label} {room.label.toLowerCase()}
            </h1>
            <p className="mt-2 text-ink/60 tabular-nums">
              {formatMeters(setup.lengthCm)} by {formatMeters(setup.widthCm)}, {pieceCount}{" "}
              {pieceCount === 1 ? "piece" : "pieces"} to buy
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/setup" className="btn btn-ghost">
              <Pencil className="h-4 w-4" aria-hidden /> Edit brief
            </Link>
            <button type="button" className="btn btn-secondary" onClick={() => setBoardOpen(true)} disabled={!items.length}>
              <Palette className="h-4 w-4" aria-hidden /> Mood board
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate("/planner")} disabled={!items.length}>
              <LayoutGrid className="h-4 w-4" aria-hidden /> Open floor plan
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setSaveOpen(true)}>
              <Bookmark className="h-4 w-4" aria-hidden /> {design.id ? "Save changes" : "Save design"}
            </button>
          </div>
        </div>

        <PlanPicker
          plans={design.plans}
          selectedPlan={design.selectedPlan}
          customised={customised}
          budget={setup.budget}
          onSelect={handleSelectPlan}
        />

        {/* Overview: room photo, aesthetic, budget */}
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <div className="grid gap-6 sm:grid-cols-[1.3fr_1fr] lg:grid-cols-1 xl:grid-cols-[1.3fr_1fr]">
            <figure className="overflow-hidden rounded-[22px] border border-linen bg-paper">
              {setup.photo ? (
                <img src={setup.photo} alt="Your room" className="aspect-[4/3] h-full w-full object-cover" />
              ) : (
                <Link
                  to="/setup"
                  className="flex aspect-[4/3] h-full w-full flex-col items-center justify-center gap-2 bg-linen/70 text-sage-deep hover:bg-linen"
                >
                  <FurnitureGlyph category="room" className="w-24" />
                  <span className="text-sm">Add a photo of your room</span>
                </Link>
              )}
            </figure>

            <section className="panel flex flex-col p-6" aria-labelledby="aesthetic-heading">
              <h2 id="aesthetic-heading" className="text-2xl">{style.label}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink/65">{style.description}</p>
              <div className="mt-auto pt-6">
                <p className="label">Colour palette</p>
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {palette.map((colour) => (
                    <div key={colour}>
                      <span className="block aspect-square rounded-2xl border border-ink/5" style={{ background: colour }} />
                      <span className="mt-1.5 block text-center text-[0.7rem] uppercase text-ink/50 tabular-nums">{colour}</span>
                    </div>
                  ))}
                </div>
                {setup.roomPalette?.length > 0 && (
                  <div className="mt-5">
                    <p className="label">Your room&apos;s colours</p>
                    <div className="mt-2 flex h-6 overflow-hidden rounded-full border border-ink/5">
                      {setup.roomPalette.map((c) => (
                        <span key={c} title={c} className="flex-1" style={{ background: c }} />
                      ))}
                    </div>
                    <p className="mt-1.5 text-[0.75rem] text-ink/50">
                      {setup.matchRoomColours ? "Furniture was matched to these." : "Not used for matching."}
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>

          <BudgetPanel summary={summary} budget={setup.budget} />
        </div>

        <AIRender setup={setup} items={items} render={design.render} onRendered={setRender} />

        {setup.owned?.length > 0 && (
          <p className="mt-6 rounded-2xl bg-sage-soft/60 px-5 py-3 text-sm text-olive">
            Already in the room, not bought:{" "}
            {setup.owned.map((o) => CATEGORIES[o.category]?.label.toLowerCase()).join(", ")}. It&apos;s on the floor plan too.
          </p>
        )}

        {design.warnings?.length > 0 && (
          <div className="mt-6 space-y-2">
            {design.warnings.map((warning) => (
              <p key={warning} className="rounded-2xl bg-linen px-5 py-3 text-sm text-ink/75">{warning}</p>
            ))}
          </div>
        )}

        {/* Furniture */}
        <div className="mt-16 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[clamp(2rem,3.6vw,2.8rem)] text-olive">Recommended pieces</h2>
            <p className="mt-2 max-w-xl text-sm text-ink/60">
              Replace or remove any piece and the budget updates straight away. Real products link to their
              store page; prices can change, so check before buying.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setModal({ mode: "add" })}
            disabled={addable.length === 0}
          >
            <Plus className="h-4 w-4" aria-hidden /> Add an item
          </button>
        </div>

        {items.length === 0 ? (
          <div className="mt-8 rounded-[22px] border border-dashed border-sand px-6 py-14 text-center">
            <p className="text-ink/70">Every piece has been removed.</p>
            <button type="button" className="btn btn-primary mt-5" onClick={() => setModal({ mode: "add" })}>
              Add an item
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {items.map((item) => (
                <ProductCard
                  key={item.id}
                  item={item}
                  onReplace={(it) => setModal({ mode: "replace", item: it })}
                  onRemove={handleRemove}
                  onQuantity={handleQuantity}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <AlternativesModal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        mode={modal?.mode}
        item={modal?.item}
        addableCategories={addable}
        setup={setup}
        items={items}
        onPick={handlePick}
      />
      <SaveDesignDialog open={saveOpen} onClose={() => setSaveOpen(false)} />
      <MoodBoard
        open={boardOpen}
        onClose={() => setBoardOpen(false)}
        title={`${style.label} ${room.label.toLowerCase()}`}
        subtitle={`${formatMeters(setup.lengthCm)} by ${formatMeters(setup.widthCm)}. ${pieceCount} pieces for ${formatINR(summary.total)} of ${formatINR(setup.budget)}.`}
        items={items}
        palette={palette}
      />
    </PageTransition>
  );
}
