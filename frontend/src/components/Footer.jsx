import { Link } from "react-router-dom";
import Wordmark from "./Wordmark";

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-linen bg-paper">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.2fr_1fr_1fr]">
        <div className="max-w-sm">
          <Wordmark />
          <p className="mt-3 text-sm leading-relaxed text-ink/65">
            Scan your space. Design your dream. Stay within your budget.
          </p>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <Link to="/setup" className="text-ink/75 hover:text-ink">Design your space</Link>
          <Link to="/planner" className="text-ink/75 hover:text-ink">Floor plan</Link>
          <Link to="/saved" className="text-ink/75 hover:text-ink">Saved designs</Link>
        </div>
        <p className="text-sm leading-relaxed text-ink/60">
          Real products link to the store that sells them. Prices were recorded on the date shown and can
          change, so check the store before buying. Sample products are invented and not for sale.
        </p>
      </div>
    </footer>
  );
}
