import { useEffect } from "react";
import { checkHealth } from "./lib/api";
import { Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "framer-motion";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import EmptyState from "./components/EmptyState";
import Landing from "./pages/Landing";
import Setup from "./pages/Setup";
import Design from "./pages/Design";
import Planner from "./pages/Planner";
import Saved from "./pages/Saved";

export default function App() {
  const location = useLocation();

  // Wake the backend early (free hosting sleeps when idle) so it's ready by the time a plan is requested.
  useEffect(() => {
    checkHealth().catch(() => {});
  }, []);

  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0 });
  }, [location.pathname, location.hash]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <div className="flex-1">
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<Landing />} />
              <Route path="/setup" element={<Setup />} />
              <Route path="/design" element={<Design />} />
              <Route path="/planner" element={<Planner />} />
              <Route path="/saved" element={<Saved />} />
              <Route
                path="*"
                element={
                  <EmptyState
                    title="Page not found"
                    text="That page doesn't exist. Head back home to start a design."
                    action={{ to: "/", label: "Go home" }}
                  />
                }
              />
            </Routes>
          </AnimatePresence>
        </div>
        <Footer />
      </div>
    </MotionConfig>
  );
}
