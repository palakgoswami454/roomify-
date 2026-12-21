import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import Wordmark from "./Wordmark";
import { listDesigns } from "../lib/storage";

const LINKS = [
  { to: "/setup", label: "Design your space" },
  { to: "/design", label: "Your design" },
  { to: "/planner", label: "Floor plan" },
  { to: "/saved", label: "Saved designs" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    setSavedCount(listDesigns().length);
  }, [location.pathname]);

  const linkClass = ({ isActive }) =>
    `rounded-full px-3.5 py-2 text-[0.92rem] transition-colors ${
      isActive ? "bg-linen text-ink" : "text-ink/70 hover:text-ink"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-linen/80 bg-ivory/85 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link to="/" aria-label="roomify home">
          <Wordmark />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} className={linkClass}>
              {link.label}
              {link.to === "/saved" && savedCount > 0 && (
                <span className="ml-1.5 text-xs text-sage-deep">{savedCount}</span>
              )}
            </NavLink>
          ))}
        </div>

        <button
          type="button"
          className="rounded-full p-2 text-ink md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-linen md:hidden"
          >
            <div className="flex flex-col gap-1 px-5 py-4">
              {LINKS.map((link) => (
                <NavLink key={link.to} to={link.to} className={linkClass}>
                  {link.label}
                </NavLink>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
