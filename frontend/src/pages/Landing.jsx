import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import PageTransition from "../components/PageTransition";
import SmartImage from "../components/SmartImage";
import BeforeAfter from "../components/BeforeAfter";
import { IMAGES, STYLE_BY_ID, STYLES } from "../lib/constants";
import { formatINR } from "../lib/format";
import { useDesign } from "../context/DesignContext";

const STEPS = [
  {
    title: "Photograph and measure",
    text: "Upload a photo of the empty room and enter its length and width.",
  },
  {
    title: "Choose a look",
    text: "Pick from six aesthetics, from pared-back Minimalist to deep-toned Luxury.",
  },
  {
    title: "Get a plan within budget",
    text: "roomify picks one piece per item you need, with the total kept under your budget.",
  },
  {
    title: "Arrange the floor plan",
    text: "Drag and rotate every piece on a scaled plan, then save the design to revisit later.",
  },
];

const EASE = [0.22, 1, 0.36, 1];

export default function Landing() {
  const navigate = useNavigate();
  const { updateSetup } = useDesign();
  const japandi = STYLE_BY_ID.japandi;

  const startWithStyle = (style) => {
    updateSetup({ style });
    navigate("/setup");
  };

  return (
    <PageTransition>
      {/* Hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.3fr_0.9fr] lg:gap-14 lg:pt-16">
        <div>
          <h1 className="text-[clamp(2.7rem,4.7vw,4.4rem)] text-olive">
            <span className="block">Scan your space.</span>
            <span className="block">Design your dream.</span>
            <span className="block">Stay within your budget.</span>
          </h1>
          <p className="mt-7 max-w-[34rem] text-[1.08rem] leading-relaxed text-ink/70">
            Tell roomify your room&apos;s size, your budget in rupees and the look you love. You get a furnished
            plan of real products with store prices, a spend breakdown and a floor plan you can rearrange.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link to="/setup" className="btn btn-primary px-7 py-3.5 text-base">
              Design your space
            </Link>
            <a href="#how-it-works" className="btn btn-ghost">
              See how it works
            </a>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[34rem] lg:mr-0">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: EASE }}
          >
            <SmartImage
              src={IMAGES.hero}
              alt="A furnished living room with a neutral sofa and natural textures"
              className="arch aspect-[4/5]"
              eager
            />
            <span className="absolute bottom-4 right-4 rounded-full bg-paper/85 px-2.5 py-1 text-[0.7rem] text-ink/60 backdrop-blur">
              Inspiration photo
            </span>
          </motion.div>

          {/* A real slice of the product: what a finished plan reports */}
          <motion.div
            initial={{ opacity: 0, x: -16, y: 16 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            transition={{ duration: 0.8, delay: 0.55, ease: EASE }}
            className="absolute -left-2 bottom-10 w-[17.5rem] rounded-[20px] border border-linen bg-paper/95 p-5 shadow-[0_24px_48px_-28px_rgba(35,39,29,0.55)] backdrop-blur sm:-left-10"
          >
            <p className="font-display text-[1.35rem] leading-tight">Japandi living room</p>
            <p className="mt-0.5 text-[0.8rem] text-ink/55">4.5 m by 3.8 m, five pieces</p>
            <div className="mt-4 flex items-baseline justify-between text-sm">
              <span className="font-medium tabular-nums">{formatINR(134995)}</span>
              <span className="text-ink/50 tabular-nums">of {formatINR(150000)}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-linen">
              <motion.div
                className="h-full rounded-full bg-olive"
                initial={{ width: 0 }}
                animate={{ width: "90%" }}
                transition={{ duration: 1.1, delay: 0.9, ease: EASE }}
              />
            </div>
            <div className="mt-4 flex gap-1.5" aria-label="Japandi colour palette">
              {japandi.palette.map((colour) => (
                <span key={colour} className="h-5 flex-1 rounded-full border border-ink/5" style={{ background: colour }} />
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Before and after */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="max-w-md">
          <h2 className="text-[clamp(2.2rem,4vw,3.4rem)] text-olive">From bare walls to a finished room</h2>
          <p className="mt-5 leading-relaxed text-ink/70">
            Drag the handle to compare. roomify starts from the room you have: its size, its light and what you
            can spend, and works towards a room that feels complete.
          </p>
          <p className="mt-4 text-sm text-ink/50">
            Both photos are stock inspiration images, not renders produced by roomify.
          </p>
        </div>
        <BeforeAfter before={IMAGES.before} after={IMAGES.after} beforeLabel="Empty room" afterLabel="Furnished" />
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 bg-linen/60 py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 className="max-w-xl text-[clamp(2.2rem,4vw,3.4rem)] text-olive">How it works</h2>
          <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t border-sand pt-6">
                <span className="font-display text-[2.6rem] leading-none text-brass">{index + 1}</span>
                <h3 className="mt-4 font-sans text-lg font-medium">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-ink/65">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Inspiration gallery */}
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-[clamp(2.2rem,4vw,3.4rem)] text-olive">Find your aesthetic</h2>
            <p className="mt-4 leading-relaxed text-ink/70">
              Tap a room you love to start a design in that style. Photos are inspiration from Unsplash.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STYLES.map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => startWithStyle(style.id)}
                className="rounded-full border border-sand bg-paper px-4 py-2 text-sm transition-colors hover:border-olive"
              >
                {style.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-12 columns-1 gap-5 sm:columns-2 lg:columns-3">
          {IMAGES.gallery.map((photo) => (
            <button
              key={photo.src}
              type="button"
              onClick={() => startWithStyle(photo.style)}
              className="group mb-5 block w-full break-inside-avoid text-left"
            >
              <SmartImage
                src={photo.src}
                alt={photo.caption}
                className={`rounded-[22px] ${photo.tall ? "aspect-[3/4]" : "aspect-[4/3]"}`}
                imgClassName="transition-transform duration-700 group-hover:scale-[1.03]"
              />
              <div className="mt-3 flex items-baseline justify-between gap-3 px-1">
                <span className="text-[0.95rem] text-ink/80">{photo.caption}</span>
                <span className="shrink-0 text-sm text-sage-deep">{STYLE_BY_ID[photo.style].label}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Closing call to action */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="relative overflow-hidden rounded-[32px] bg-olive px-8 py-16 text-ivory sm:px-14 sm:py-20">
          <svg
            className="pointer-events-none absolute -right-16 top-1/2 h-[140%] -translate-y-1/2 text-ivory/10"
            viewBox="0 0 200 260"
            fill="none"
            aria-hidden
          >
            <path d="M20 260V100a80 80 0 0 1 160 0v160" stroke="currentColor" strokeWidth="2" />
            <path d="M50 260V105a50 50 0 0 1 100 0v155" stroke="currentColor" strokeWidth="2" />
          </svg>
          <h2 className="relative max-w-2xl text-[clamp(2.2rem,4.5vw,3.8rem)]">
            Your room, furnished on paper before you spend a rupee.
          </h2>
          <Link to="/setup" className="btn relative mt-9 bg-ivory px-7 py-3.5 text-base text-olive hover:bg-paper">
            Design your space
          </Link>
        </div>
      </section>
    </PageTransition>
  );
}
