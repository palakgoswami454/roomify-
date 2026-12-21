import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Plus } from "lucide-react";
import PageTransition from "../components/PageTransition";
import EmptyState from "../components/EmptyState";
import SmartImage from "../components/SmartImage";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { deleteDesign, listDesigns } from "../lib/storage";
import { summarizeBudget } from "../lib/budget";
import { ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";
import { formatDate, formatINR, formatMeters } from "../lib/format";

export default function Saved() {
  const [designs, setDesigns] = useState(() => listDesigns());
  const [confirmId, setConfirmId] = useState(null);
  const { design: current, openDesign, startOver } = useDesign();
  const { notify } = useToast();
  const navigate = useNavigate();

  const open = (saved) => {
    openDesign(saved);
    navigate("/design");
  };

  const remove = (saved) => {
    try {
      deleteDesign(saved.id);
      setDesigns(listDesigns());
      setConfirmId(null);
      notify(`Deleted ${saved.name}.`);
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const newDesign = () => {
    startOver();
    navigate("/setup");
  };

  if (!designs.length) {
    return (
      <EmptyState
        title="No saved designs"
        text="Designs you save are kept in this browser, with their furniture, floor plan and room photo."
        action={{ to: "/setup", label: "Design your space" }}
      />
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 lg:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-[clamp(2.4rem,5vw,4rem)] text-olive">Saved designs</h1>
            <p className="mt-2 text-ink/60">Stored in this browser only. Clearing site data removes them.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={newDesign}>
            <Plus className="h-4 w-4" aria-hidden /> New design
          </button>
        </div>

        <ul className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence>
            {designs.map((saved) => {
              const style = STYLE_BY_ID[saved.setup?.style];
              const room = ROOM_BY_ID[saved.setup?.roomType];
              const summary = summarizeBudget(saved.items ?? [], saved.setup?.budget ?? 0);
              const isCurrent = current.id === saved.id;
              return (
                <motion.li
                  key={saved.id}
                  layout
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="flex flex-col"
                >
                  <button type="button" onClick={() => open(saved)} className="group text-left">
                    {saved.setup?.photo ? (
                      <div className="arch aspect-[4/5] bg-linen">
                        <img
                          src={saved.setup.photo}
                          alt={`Room photo for ${saved.name}`}
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                        />
                      </div>
                    ) : (
                      <SmartImage
                        src={style?.image}
                        alt=""
                        className="arch aspect-[4/5]"
                        imgClassName="transition-transform duration-700 group-hover:scale-[1.03]"
                      />
                    )}
                    <div className="mt-4 flex items-start justify-between gap-3">
                      <h2 className="text-[1.7rem] leading-tight">{saved.name}</h2>
                      {isCurrent && (
                        <span className="mt-1.5 shrink-0 rounded-full bg-sage-soft px-2.5 py-1 text-xs text-olive">Open now</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink/60">
                      {style?.label} {room?.label.toLowerCase()}, {formatMeters(saved.setup.lengthCm)} by{" "}
                      {formatMeters(saved.setup.widthCm)}
                    </p>
                    <p className="mt-1 text-sm tabular-nums text-ink/60">
                      {formatINR(summary.total)} of {formatINR(saved.setup.budget)}, {saved.items?.length ?? 0} pieces
                    </p>
                    <p className="mt-1 text-xs text-ink/45">Saved {formatDate(saved.updatedAt)}</p>
                  </button>

                  <div className="mt-4 flex items-center gap-2">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => open(saved)}>
                      Open
                    </button>
                    {confirmId === saved.id ? (
                      <>
                        <button type="button" className="btn btn-sm bg-alert text-paper" onClick={() => remove(saved)}>
                          Delete for good
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmId(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmId(saved.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      </div>
    </PageTransition>
  );
}
