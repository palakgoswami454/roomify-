import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ImagePlus, Loader2, Minus, Plus, X } from "lucide-react";
import PageTransition from "../components/PageTransition";
import SmartImage from "../components/SmartImage";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { analyzePhoto, getRecommendations } from "../lib/api";
import PhotoInsights, { DetectionOverlay } from "../components/PhotoInsights";
import { prepareRoomPhoto } from "../lib/image";
import { BUDGET_PRESETS, CATALOG_OPTIONS, CATEGORIES, LIMITS, MAX_QUANTITY, OWNED_SIZES, ROOM_BY_ID, ROOM_TYPES, STYLE_BY_ID, STYLES } from "../lib/constants";
import { CM_PER_FOOT, formatINR } from "../lib/format";

const toUnit = (cm, unit) => {
  const value = unit === "ft" ? cm / CM_PER_FOOT : cm / 100;
  return String(Math.round(value * 100) / 100);
};
const toCm = (value, unit) => Number(value) * (unit === "ft" ? CM_PER_FOOT : 100);

function validate(form) {
  const errors = {};
  const sideLimits = form.unit === "ft"
    ? `${(LIMITS.minSideCm / CM_PER_FOOT).toFixed(1)} and ${Math.round(LIMITS.maxSideCm / CM_PER_FOOT)} ft`
    : `${LIMITS.minSideCm / 100} and ${LIMITS.maxSideCm / 100} m`;

  for (const key of ["length", "width"]) {
    const raw = form[key];
    const cm = toCm(raw, form.unit);
    if (raw === "" || Number.isNaN(Number(raw))) errors[key] = `Enter the room ${key}.`;
    else if (cm < LIMITS.minSideCm || cm > LIMITS.maxSideCm) errors[key] = `Use a ${key} between ${sideLimits}.`;
  }

  const budget = Number(form.budget);
  if (form.budget === "" || Number.isNaN(budget)) errors.budget = "Enter your total budget in rupees.";
  else if (budget < LIMITS.minBudget) errors.budget = `The budget needs to be at least ${formatINR(LIMITS.minBudget)}.`;
  else if (budget > LIMITS.maxBudget) errors.budget = `Keep the budget under ${formatINR(LIMITS.maxBudget)}.`;

  if (form.categories.length === 0) errors.categories = "Choose at least one item to furnish.";
  if (!form.style) errors.style = "Choose a style.";
  return errors;
}

function Section({ number, title, hint, error, children }) {
  return (
    <section className="border-t border-linen py-9 first:border-t-0 first:pt-0">
      <div className="mb-5 flex items-baseline gap-4">
        <span className="font-display text-2xl text-brass" aria-hidden>{number}</span>
        <div>
          <h2 className="text-[1.9rem]">{title}</h2>
          {hint && <p className="mt-1 text-sm text-ink/60">{hint}</p>}
        </div>
      </div>
      {children}
      {error && <p className="mt-3 text-sm text-alert" role="alert">{error}</p>}
    </section>
  );
}

export default function Setup() {
  const { design, applyPlan, updateSetup } = useDesign();
  const { notify } = useToast();
  const navigate = useNavigate();
  const fileInput = useRef(null);

  const initial = design.setup;
  const [form, setForm] = useState({
    photo: initial.photo,
    roomType: initial.roomType,
    unit: initial.unit,
    length: toUnit(initial.lengthCm, initial.unit),
    width: toUnit(initial.widthCm, initial.unit),
    budget: String(initial.budget),
    categories: initial.categories,
    style: initial.style,
    catalog: initial.catalog ?? "real",
    quantities: initial.quantities ?? {},
    owned: initial.owned ?? [],
    roomPalette: initial.roomPalette ?? [],
    matchRoomColours: initial.matchRoomColours ?? true,
  });
  // { status: "loading" | "ready" | "error", data?, error? } for the current photo
  const [analysis, setAnalysis] = useState(initial.analysis ? { status: "ready", data: initial.analysis } : null);
  const photoRun = useRef(0);
  const [submitted, setSubmitted] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState("idle");
  const [infeasible, setInfeasible] = useState(null);

  const errors = validate(form);
  const shownErrors = submitted ? errors : {};
  const room = ROOM_BY_ID[form.roomType];
  const set = (changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setInfeasible(null);
  };

  const handleFile = async (file) => {
    setPhotoError("");
    setLoadingPhoto(true);
    let photo;
    try {
      photo = await prepareRoomPhoto(file);
      set({ photo, roomPalette: [] });
    } catch (error) {
      setPhotoError(error.message);
      return;
    } finally {
      setLoadingPhoto(false);
    }
    readPhoto(photo);
  };

  // Ask the backend what it can tell from the photo. Ignores results for a photo that was since replaced.
  const readPhoto = async (photo) => {
    const run = ++photoRun.current;
    setAnalysis({ status: "loading" });
    try {
      const data = await analyzePhoto(photo);
      if (run !== photoRun.current) return;
      setAnalysis({ status: "ready", data });
      set({ roomPalette: data.palette.slice(0, 5).map((c) => c.hex) });
    } catch (error) {
      if (run !== photoRun.current) return;
      setAnalysis({ status: "error", error: error.message });
    }
  };

  const removePhoto = () => {
    photoRun.current += 1;
    setAnalysis(null);
    set({ photo: null, roomPalette: [] });
  };

  const changeRoomType = (roomType) =>
    set({
      roomType,
      categories: ROOM_BY_ID[roomType].defaults,
      quantities: ROOM_BY_ID[roomType].defaultQuantities ?? {},
      owned: form.owned.filter((o) => ROOM_BY_ID[roomType].allowed.includes(o.category)),
    });

  const changeUnit = (unit) => {
    if (unit === form.unit) return;
    const convert = (v) => (v === "" || Number.isNaN(Number(v)) ? v : toUnit(toCm(v, form.unit), unit));
    set({ unit, length: convert(form.length), width: convert(form.width) });
  };

  const isOwned = (id) => form.owned.some((o) => o.category === id);

  // A piece is either needed or already owned, never both.
  const toggleCategory = (id) =>
    set({
      categories: form.categories.includes(id)
        ? form.categories.filter((c) => c !== id)
        : [...form.categories, id],
      owned: form.owned.filter((o) => o.category !== id),
    });

  const setQuantity = (id, quantity) => set({ quantities: { ...form.quantities, [id]: quantity } });

  const ownedEntry = (id) => {
    const [width, depth] = OWNED_SIZES[id] ?? [60, 60];
    return { category: id, width_cm: width, depth_cm: depth };
  };

  const toggleOwned = (id) =>
    set({
      owned: isOwned(id) ? form.owned.filter((o) => o.category !== id) : [...form.owned, ownedEntry(id)],
      categories: form.categories.filter((c) => c !== id),
    });

  // Furniture the photo detector found, limited to what this room type offers.
  const detectedCategories = (analysis?.status === "ready" && analysis.data.detected ? analysis.data.detected : [])
    .map((d) => d.category)
    .filter((c) => ROOM_BY_ID[form.roomType].allowed.includes(c));
  const detectedNotOwned = detectedCategories.filter((c) => !isOwned(c));

  const markDetectedAsOwned = () =>
    set({
      owned: [...form.owned, ...detectedNotOwned.map(ownedEntry)],
      categories: form.categories.filter((c) => !detectedNotOwned.includes(c)),
    });

  const generate = async (overrides = {}) => {
    const current = { ...form, ...overrides };
    setSubmitted(true);
    const currentErrors = validate(current);
    if (Object.keys(currentErrors).length) {
      notify("Some details need attention before roomify can plan the room.", "error");
      return;
    }
    const setup = {
      roomType: current.roomType,
      lengthCm: Math.round(toCm(current.length, current.unit)),
      widthCm: Math.round(toCm(current.width, current.unit)),
      unit: current.unit,
      budget: Math.round(Number(current.budget)),
      style: current.style,
      categories: current.categories,
      quantities: Object.fromEntries(
        Object.entries(current.quantities).filter(([c, q]) => current.categories.includes(c) && q > 1),
      ),
      owned: current.owned,
      catalog: current.catalog,
      photo: current.photo,
      analysis: analysis?.status === "ready" ? analysis.data : null,
      roomPalette: current.roomPalette,
      matchRoomColours: current.matchRoomColours,
    };

    setStatus("loading");
    setInfeasible(null);
    try {
      const plan = await getRecommendations(setup);
      if (plan.feasible) {
        applyPlan(setup, plan);
        navigate("/design");
      } else {
        updateSetup(setup);
        setInfeasible(plan);
      }
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setStatus("idle");
    }
  };

  const applySuggestion = (suggestion) => {
    const overrides = {};
    if (suggestion.kind === "increase_budget") overrides.budget = String(suggestion.budget);
    if (suggestion.kind === "remove_categories") {
      overrides.categories = form.categories.filter((c) => !suggestion.categories.includes(c));
    }
    if (suggestion.kind === "change_style") overrides.style = suggestion.style;
    setForm((f) => ({ ...f, ...overrides }));
    generate(overrides);
  };

  const lengthCm = toCm(form.length, form.unit);
  const widthCm = toCm(form.width, form.unit);
  const areaValid = !errors.length && !errors.width;

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-5 pb-10 pt-10 sm:px-8 lg:pt-14">
        <h1 className="text-[clamp(2.6rem,5vw,4.2rem)] text-olive">Set up your room</h1>
        <p className="mt-3 max-w-xl text-ink/65">
          A few details about the space and what you want in it. Everything stays in your browser.
        </p>

        <form
          className="mt-12 grid gap-12 lg:grid-cols-[1fr_340px]"
          onSubmit={(event) => {
            event.preventDefault();
            generate();
          }}
          noValidate
        >
          <div>
            <Section number="1" title="Room photo" hint="Optional, but it keeps your design grounded in the real space." error={photoError}>
              {form.photo ? (
                <div className="relative max-w-xl overflow-hidden rounded-[22px]">
                  <img src={form.photo} alt="Your room" className="aspect-[4/3] w-full object-cover" />
                  {analysis?.status === "ready" && <DetectionOverlay detected={analysis.data.detected} />}
                  <div className="absolute right-3 top-3 flex gap-2">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileInput.current?.click()}>
                      Change photo
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-paper p-2 text-ink hover:bg-linen"
                      onClick={removePhoto}
                      aria-label="Remove photo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    handleFile(event.dataTransfer.files?.[0]);
                  }}
                  className={`flex w-full max-w-xl flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed px-6 py-14 text-center transition-colors ${
                    dragging ? "border-olive bg-sage-soft" : "border-sand bg-paper hover:border-olive"
                  }`}
                >
                  {loadingPhoto ? (
                    <Loader2 className="h-7 w-7 animate-spin text-sage-deep" aria-hidden />
                  ) : (
                    <ImagePlus className="h-7 w-7 text-sage-deep" aria-hidden />
                  )}
                  <span className="font-medium">Upload a photo of the room</span>
                  <span className="text-sm text-ink/55">Drag it here or browse. JPG, PNG or WebP, up to {LIMITS.maxPhotoMb} MB.</span>
                </button>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  handleFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {form.photo && (
                <PhotoInsights
                  analysis={analysis}
                  roomType={form.roomType}
                  style={form.style}
                  matchColours={form.matchRoomColours}
                  onUseRoomType={changeRoomType}
                  onUseStyle={(style) => set({ style })}
                  onToggleColours={(matchRoomColours) => set({ matchRoomColours })}
                >
                  {detectedCategories.length > 0 && (
                    <div className="mt-4 border-t border-linen pt-4 text-sm">
                      <p>
                        Spotted in the photo:{" "}
                        {detectedCategories.map((c) => CATEGORIES[c].label.toLowerCase()).join(", ")}.
                      </p>
                      {detectedNotOwned.length > 0 ? (
                        <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={markDetectedAsOwned}>
                          Keep these and don&apos;t buy them
                        </button>
                      ) : (
                        <p className="mt-1 text-sage-deep">Marked as already in the room.</p>
                      )}
                    </div>
                  )}
                </PhotoInsights>
              )}
            </Section>

            <Section number="2" title="Room type">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" role="radiogroup" aria-label="Room type">
                {ROOM_TYPES.map((type) => {
                  const selected = form.roomType === type.id;
                  return (
                    <button
                      key={type.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => changeRoomType(type.id)}
                      className={`group overflow-hidden rounded-[20px] border bg-paper text-left transition-colors ${
                        selected ? "border-olive ring-1 ring-olive" : "border-linen hover:border-sand"
                      }`}
                    >
                      <SmartImage src={type.image} alt="" className="aspect-[16/10]" />
                      <span className="flex items-center justify-between px-4 py-3">
                        <span className="font-medium">{type.label}</span>
                        {selected && <Check className="h-4 w-4 text-olive" aria-hidden />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Section>

            <Section number="3" title="Room size" hint="Measure wall to wall at floor level.">
              <div className="mb-4 inline-flex rounded-full border border-sand bg-paper p-1" role="radiogroup" aria-label="Units">
                {[
                  ["m", "Metres"],
                  ["ft", "Feet"],
                ].map(([unit, label]) => (
                  <button
                    key={unit}
                    type="button"
                    role="radio"
                    aria-checked={form.unit === unit}
                    onClick={() => changeUnit(unit)}
                    className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                      form.unit === unit ? "bg-olive text-ivory" : "text-ink/70"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid max-w-xl grid-cols-2 gap-4">
                {["length", "width"].map((key) => (
                  <label key={key} className="block">
                    <span className="label capitalize">{key}</span>
                    <div className="relative mt-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min="0"
                        className="field pr-12"
                        value={form[key]}
                        onChange={(event) => set({ [key]: event.target.value })}
                        aria-invalid={Boolean(shownErrors[key])}
                      />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-ink/45">
                        {form.unit}
                      </span>
                    </div>
                    {shownErrors[key] && <span className="mt-2 block text-sm text-alert">{shownErrors[key]}</span>}
                  </label>
                ))}
              </div>
              {areaValid && (
                <p className="mt-3 text-sm text-ink/55">
                  Floor area {((lengthCm * widthCm) / 10000).toFixed(1)} m² ({Math.round((lengthCm * widthCm) / 929.03)} sq ft)
                </p>
              )}
            </Section>

            <Section number="4" title="Budget" hint="The most you want to spend on furniture, in rupees." error={shownErrors.budget}>
              <div className="relative max-w-xs">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50">₹</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1000"
                  className="field pl-9 text-lg tabular-nums"
                  value={form.budget}
                  onChange={(event) => set({ budget: event.target.value })}
                  aria-invalid={Boolean(shownErrors.budget)}
                  aria-label="Budget in rupees"
                />
              </div>
              {!errors.budget && <p className="mt-2 text-sm text-ink/55">{formatINR(Number(form.budget))}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {BUDGET_PRESETS.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => set({ budget: String(amount) })}
                    className={`rounded-full border px-4 py-1.5 text-sm tabular-nums transition-colors ${
                      Number(form.budget) === amount ? "border-olive bg-olive text-ivory" : "border-sand bg-paper hover:border-olive"
                    }`}
                  >
                    {formatINR(amount)}
                  </button>
                ))}
              </div>

              <fieldset className="mt-7 max-w-xl">
                <legend className="label">Products to use</legend>
                <div className="mt-2 grid gap-2" role="radiogroup" aria-label="Products to use">
                  {CATALOG_OPTIONS.map((option) => {
                    const selected = form.catalog === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => set({ catalog: option.id })}
                        className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                          selected ? "border-olive bg-sage-soft/60" : "border-sand bg-paper hover:border-olive"
                        }`}
                      >
                        <span
                          className={`mt-1 h-3.5 w-3.5 shrink-0 rounded-full border ${
                            selected ? "border-olive bg-olive shadow-[inset_0_0_0_2px_var(--color-paper)]" : "border-stone"
                          }`}
                          aria-hidden
                        />
                        <span>
                          <span className="block text-[0.95rem] font-medium">{option.label}</span>
                          <span className="block text-[0.82rem] leading-snug text-ink/60">{option.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </Section>

            <Section
              number="5"
              title="Furniture you need"
              hint={`Suggested for a ${room.label.toLowerCase()}. Tap to add or remove.`}
              error={shownErrors.categories}
            >
              <div className="flex flex-wrap gap-2.5">
                {room.allowed.map((id) => {
                  const selected = form.categories.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleCategory(id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[0.92rem] transition-colors ${
                        selected ? "border-olive bg-olive text-ivory" : "border-sand bg-paper text-ink/80 hover:border-olive"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" aria-hidden />}
                      {CATEGORIES[id].label}
                      {selected && (form.quantities[id] ?? 1) > 1 && (
                        <span className="ml-0.5 text-ivory/80 tabular-nums">× {form.quantities[id]}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {form.categories.some((c) => (MAX_QUANTITY[c] ?? 1) > 1) && (
                <div className="mt-6">
                  <p className="label">How many</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {form.categories.filter((c) => (MAX_QUANTITY[c] ?? 1) > 1).map((c) => {
                      const quantity = form.quantities[c] ?? 1;
                      return (
                        <div key={c} className="inline-flex items-center gap-2 rounded-full border border-sand bg-paper py-1 pl-4 pr-1 text-[0.9rem]">
                          <span>{CATEGORIES[c].label}</span>
                          <button
                            type="button"
                            className="rounded-full p-1.5 hover:bg-linen disabled:opacity-30"
                            onClick={() => setQuantity(c, quantity - 1)}
                            disabled={quantity <= 1}
                            aria-label={`One fewer ${CATEGORIES[c].label.toLowerCase()}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-4 text-center font-medium tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            className="rounded-full p-1.5 hover:bg-linen disabled:opacity-30"
                            onClick={() => setQuantity(c, quantity + 1)}
                            disabled={quantity >= MAX_QUANTITY[c]}
                            aria-label={`One more ${CATEGORIES[c].label.toLowerCase()}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-7">
                <p className="label">Already in the room</p>
                <p className="mt-1 text-sm text-ink/55">
                  Tick what you&apos;re keeping. It costs nothing and still goes on the floor plan.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {room.allowed.map((id) => {
                    const owned = isOwned(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={owned}
                        onClick={() => toggleOwned(id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border border-dashed px-3.5 py-1.5 text-[0.85rem] transition-colors ${
                          owned ? "border-sage-deep bg-sage-soft text-olive" : "border-sand text-ink/65 hover:border-sage-deep"
                        }`}
                      >
                        {owned && <Check className="h-3.5 w-3.5" aria-hidden />}
                        {CATEGORIES[id].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Section>

            <Section number="6" title="Your aesthetic" error={shownErrors.style}>
              <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3" role="radiogroup" aria-label="Interior style">
                {STYLES.map((style) => {
                  const selected = form.style === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => set({ style: style.id })}
                      className="group text-left"
                    >
                      <div className={`relative rounded-[999px_999px_20px_20px] p-1.5 transition-colors ${selected ? "bg-olive" : "bg-transparent"}`}>
                        <SmartImage
                          src={style.image}
                          alt=""
                          className="arch aspect-[3/4]"
                          imgClassName="transition-transform duration-700 group-hover:scale-[1.04]"
                        />
                        {selected && (
                          <span className="absolute bottom-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-olive text-ivory">
                            <Check className="h-4 w-4" aria-hidden />
                          </span>
                        )}
                      </div>
                      <div className="mt-3 px-1">
                        <span className="font-display text-[1.6rem] leading-none">{style.label}</span>
                        <p className="mt-1.5 text-[0.85rem] leading-snug text-ink/60">{style.description}</p>
                        <div className="mt-3 flex gap-1" aria-hidden>
                          {style.palette.map((c) => (
                            <span key={c} className="h-3 w-6 rounded-full border border-ink/5" style={{ background: c }} />
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </Section>
          </div>

          {/* Summary and action */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="panel p-6">
              <h2 className="text-2xl">Your brief</h2>
              <dl className="mt-5 space-y-3 text-[0.92rem]">
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Room</dt>
                  <dd>{room.label}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Size</dt>
                  <dd className="tabular-nums">{areaValid ? `${form.length} × ${form.width} ${form.unit}` : "Not set"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Budget</dt>
                  <dd className="tabular-nums">{errors.budget ? "Not set" : formatINR(Number(form.budget))}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Style</dt>
                  <dd>{STYLE_BY_ID[form.style]?.label}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Items to buy</dt>
                  <dd>{form.categories.reduce((n, c) => n + (form.quantities[c] ?? 1), 0)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Keeping</dt>
                  <dd>{form.owned.length}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Products</dt>
                  <dd>{CATALOG_OPTIONS.find((o) => o.id === form.catalog)?.label}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink/55">Photo</dt>
                  <dd>{form.photo ? "Added" : "None"}</dd>
                </div>
              </dl>
              <button type="submit" className="btn btn-primary mt-6 w-full py-3.5 text-base" disabled={status === "loading"}>
                {status === "loading" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Planning your room
                  </>
                ) : (
                  "Generate my design"
                )}
              </button>
            </div>

            <AnimatePresence>
              {infeasible && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-4 rounded-[22px] border border-alert/25 bg-alert-soft p-6"
                  role="alert"
                >
                  <h3 className="font-sans text-base font-medium text-alert">
                    {infeasible.suggestions.length ? "This budget doesn't cover everything" : "These items don't fit this room"}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/75">{infeasible.message}</p>
                  {infeasible.warnings.map((w) => (
                    <p key={w} className="mt-2 text-sm text-ink/65">{w}</p>
                  ))}
                  <div className="mt-4 flex flex-col gap-2">
                    {infeasible.suggestions.map((s) => (
                      <button
                        key={s.kind}
                        type="button"
                        onClick={() => applySuggestion(s)}
                        className="rounded-2xl border border-alert/20 bg-paper px-4 py-3 text-left text-sm leading-snug transition-colors hover:border-olive"
                      >
                        {s.message}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </aside>
        </form>
      </div>
    </PageTransition>
  );
}
