import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { EASE, useLang } from "../lib";

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#FF6B2C" />
      <path d="M6 13h5v-3h10v3h5v6h-5v3H11v-3H6z" fill="none" stroke="#000" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M3 16h26" stroke="#000" strokeWidth="1.2" strokeDasharray="3 1.6" />
    </svg>
  );
}

export function Nav() {
  const { t, lang, setLang } = useLang();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", k);
    document.body.style.overflow = open ? "hidden" : "";
    return () => { removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  const links = [["/app", t("Werkbank", "Workbench")], ["/scorecard", t("Messwerte", "Scorecard")]];
  const item = ({ isActive }: { isActive: boolean }) =>
    `title-4 rounded-lg px-3 py-2 ${isActive ? "bg-s4 text-ink" : "text-mute hover:bg-s4 hover:text-ink"}`;
  const toggle = (
    <button className="title-4 rounded-lg px-3 py-2 text-mute hover:bg-s4 hover:text-ink" onClick={() => setLang(lang === "de" ? "en" : "de")}
      aria-label={t("Switch to English", "Auf Deutsch umschalten")}>{lang === "de" ? "EN" : "DE"}</button>
  );
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 top-3 z-40 mx-auto flex w-fit items-center gap-1 rounded-2xl border border-line bg-s2/70 p-1 backdrop-blur-xl">
        <Link to="/" className="title-4 flex items-center gap-2 rounded-xl px-2 py-1"><Logo />AngebotsPilot</Link>
        <div className="hidden items-center gap-1 sm:flex">
          {links.map(([to, l]) => <NavLink key={to} to={to} className={item}>{l}</NavLink>)}
          {toggle}
        </div>
        <button className="relative grid size-10 place-items-center sm:hidden" aria-expanded={open} aria-label={open ? t("Menü schließen", "Close menu") : t("Menü öffnen", "Open menu")} onClick={() => setOpen(!open)}>
          {[0, 1].map((i) => (
            <motion.span key={i} className="absolute h-0.5 w-5 rounded-full bg-ink" animate={open ? { rotate: i ? -45 : 45, y: 0 } : { rotate: 0, y: i ? 4 : -4 }} transition={{ duration: 0.5, ease: EASE }} />
          ))}
        </button>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-30 flex flex-col gap-3 bg-void/90 px-6 pt-24 backdrop-blur-2xl sm:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {[...links, ["/", t("Start", "Home")]].map(([to, l], i) => (
              <motion.div key={to} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.5, ease: EASE }}>
                <Link to={to} className="heading-3 block py-2">{l}</Link>
              </motion.div>
            ))}
            <div>{toggle}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function Footer() {
  const { t } = useLang();
  return (
    <footer className="mt-24 bg-s1">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-12 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div>
          <p className="title-3 flex items-center gap-2"><Logo />AngebotsPilot</p>
          <p className="body-6 mt-3 max-w-md text-mute">{t("Portfolio Projekt von Parth Vaghasiya. Alle Firmen, Preise und Zeichnungen in der Demo sind erfunden.", "Portfolio project by Parth Vaghasiya. All companies, prices and drawings in the demo are fictional.")}</p>
        </div>
        <div className="body-6 flex flex-wrap gap-x-6 gap-y-2 text-mute">
          <a className="hover:text-ink" href="/api/docs">API</a>
          <a className="hover:text-ink" href="https://github.com/Parth6755" target="_blank" rel="noreferrer">GitHub</a>
          <a className="hover:text-ink" href="https://parth-vaghasiya.vercel.app" target="_blank" rel="noreferrer">Portfolio</a>
          <Link className="hover:text-ink" to="/datenschutz">{t("Datenschutz", "Privacy")}</Link>
          <Link className="hover:text-ink" to="/impressum">{t("Impressum und Nutzung", "Imprint and terms")}</Link>
        </div>
      </div>
    </footer>
  );
}

export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 32 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.7, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}
