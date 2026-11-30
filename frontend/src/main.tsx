import { MotionConfig } from "motion/react";
import { lazy, StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import "./index.css";
import { LangProvider } from "./lib";
import { Footer, Nav } from "./components/Shell";
import Landing from "./pages/Landing";
import { Imprint, NotFound, Privacy } from "./pages/Legal";

const Workspace = lazy(() => import("./pages/Workspace"));
const Scorecard = lazy(() => import("./pages/Scorecard"));

function ScrollTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (!hash) window.scrollTo({ top: 0, behavior: "instant" }); }, [pathname, hash]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LangProvider>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ScrollTop />
          <a href="#main" className="button-sm sr-only z-50 rounded-lg bg-ember px-3 py-2 text-black focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
          <Nav />
          <Suspense fallback={<div className="mx-auto max-w-7xl px-4 pt-24"><div className="skeleton h-96" /></div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/app" element={<Workspace />} />
              <Route path="/app/:id" element={<Workspace />} />
              <Route path="/scorecard" element={<Scorecard />} />
              <Route path="/datenschutz" element={<Privacy />} />
              <Route path="/impressum" element={<Imprint />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          <Footer />
        </BrowserRouter>
      </MotionConfig>
    </LangProvider>
  </StrictMode>,
);
