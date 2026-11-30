import { ArrowRight, CaretDown, Database, Eye, HandPalm, Scales, ShieldCheck, Stack } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import HeroScan from "../components/HeroScan";
import { Reveal } from "../components/Shell";
import { api, EASE, pct, useLang } from "../lib";

const Part3D = lazy(() => import("../components/Part3D"));
export type Card = { cases: number; field_accuracy: number; trap_detection: number; traps: number; silent_errors: number; straight_through: number; quotable: number; end_to_end: number; median_ms: number };

function Tagline({ text }: { text: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLParagraphElement>(null);
  const [lit, setLit] = useState(0);
  const words = text.split(" ");
  useEffect(() => {
    if (reduce) { setLit(words.length); return; }
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const b = ref.current?.getBoundingClientRect();
        if (!b) return;
        const p = (innerHeight * 0.85 - b.top) / (b.height + innerHeight * 0.3);
        setLit((v) => Math.max(v, Math.ceil(Math.min(1, Math.max(0, p)) * words.length)));
      });
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => { removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, [reduce, words.length, text]);
  return (
    <p ref={ref} className="heading-2 mx-auto max-w-[680px]">
      {words.map((w, i) => <span key={i} className="transition-opacity duration-500" style={{ opacity: i < lit ? 1 : 0.28 }}>{w} </span>)}
    </p>
  );
}

function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="flex flex-col gap-2">
      {items.map(([q, a], i) => (
        <div key={i} className="card overflow-hidden">
          <button className="title-3 flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-s3" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            {q}<motion.span animate={{ rotate: open === i ? 180 : 0 }} transition={{ duration: 0.5, ease: EASE }}><CaretDown className="text-ember" /></motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && <motion.p className="body-3 px-4 pb-4 text-mute" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>{a}</motion.p>}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

export default function Landing() {
  const { t, lang } = useLang();
  const [card, setCard] = useState<Card | null>(null);
  useEffect(() => { api<Card>("/scorecard").then(setCard).catch(() => {}); }, []);
  const cta = <Link to="/app" className="btn-primary">{t("Anfrage ausprobieren", "Try an inquiry")}<ArrowRight weight="bold" /></Link>;
  const num = card ? [
    [pct(card.trap_detection, lang), t(`von ${card.traps} Fallen erkannt`, `of ${card.traps} traps caught`)],
    [String(card.silent_errors), t("stille Fehler im Angebot", "silent errors in a quote")],
    [pct(card.straight_through, lang), t(`von ${card.quotable} Fällen ohne Rückfrage`, `of ${card.quotable} cases without asking back`)],
  ] : [];
  const benefits = [
    [Eye, t("Jeder Wert hat einen Beleg", "Every value has evidence"), t("Ein Klick zeigt die Stelle auf der Zeichnung oder den Satz in der E-Mail.", "One click shows the spot on the drawing or the sentence in the email.")],
    [HandPalm, t("Fragt statt zu raten", "Asks instead of guessing"), t("Widersprüche, fehlende Mengen und falsche Maßketten stoppen den Ablauf mit fertiger Rückfrage.", "Contradictions, missing quantities and broken dimension chains stop the run with a ready question.")],
    [Scales, t("Preise ohne Sprachmodell", "Prices without a language model"), t("Material, Rüsten, Bearbeitung und Marge rechnet geprüfter Code. Jede Zeile zeigt ihre Formel.", "Material, setup, machining and margin come from tested code. Every line shows its formula.")],
    [ShieldCheck, t("Ein Mensch gibt frei", "A human approves"), t("Ohne Freigabe entsteht kein ERP Beleg. Jede Entscheidung steht im Protokoll.", "Without approval there is no ERP document. Every decision is in the audit trail.")],
  ] as const;
  const how = [
    [t("Anfrage rein", "Inquiry in"), t("E-Mail und Zeichnung als PDF, Foto oder schiefer Scan.", "Email and drawing as PDF, photo or skewed scan.")],
    [t("Agent prüft", "Agent checks"), t("LangGraph liest, vergleicht, fragt das ERP über MCP und kalkuliert.", "LangGraph reads, compares, asks the ERP over MCP and prices.")],
    [t("Sie entscheiden", "You decide"), t("Marge anpassen, freigeben, Angebot als PDF versenden.", "Adjust the margin, approve, send the quote as PDF.")],
  ];
  const stack = [
    [Stack, "LangGraph", t("Ablauf mit zwei Pausen für Menschen, überlebt Neustarts", "Workflow with two human pauses that survives restarts")],
    [Eye, "OpenCV + OCR", t("Entzerrt Scans, findet Ansichten, prüft Maße gegen die Geometrie", "Deskews scans, finds views, checks dimensions against geometry")],
    [Database, "MCP + Postgres", t("ERP hinter Werkzeugen, öffentlich nur lesend", "ERP behind tools, read only for the public")],
    [ShieldCheck, "Eval Gate", t("100 Testfälle entscheiden, ob eine Version live geht", "100 test cases decide whether a version goes live")],
  ] as const;
  const faq: [string, string][] = [
    [t("Kann das Sprachmodell Preise erfinden?", "Can the language model invent prices?"), t("Nein. Es sieht keine Preise und darf nur Felder füllen, deren Wortlaut wörtlich in der Anfrage steht.", "No. It never sees prices and may only fill fields whose wording literally appears in the inquiry.")],
    [t("Was passiert bei Manipulation in der E-Mail?", "What happens if the email tries to manipulate it?"), t("Verdächtige Anweisungen werden markiert, protokolliert und das Sprachmodell wird für diese Anfrage übersprungen.", "Suspicious instructions are flagged and logged, and the language model is skipped for that inquiry.")],
    [t("Welche Teile versteht es?", "Which parts does it understand?"), t("Einfache Dreh und Frästeile. Blech, Schweißen, Guss und Zahnräder lehnt es begründet ab.", "Simple turned and milled parts. It declines sheet metal, welding, casting and gears with a reason.")],
    [t("Funktioniert es mit echten Zeichnungen?", "Does it work with real drawings?"), t("Die Messwerte gelten für synthetische Zeichnungen. Echte Zeichnungen sind vielfältiger, dort wird häufiger nachgefragt.", "The scores apply to synthetic drawings. Real drawings vary more, so expect more questions there.")],
    [t("Was passiert mit meinen Daten?", "What happens to my data?"), t("Nur Sie sehen Ihre Anfragen. Nach 24 Stunden werden sie beim nächsten Aufruf gelöscht. Bitte laden Sie trotzdem nichts Vertrauliches hoch.", "Only you see your inquiries. After 24 hours they are deleted on the next use of the demo. Still, please upload nothing confidential.")],
    [t("Passt das an unser ERP?", "Would it fit our ERP?"), t("Der Agent kennt nur MCP Werkzeuge. Für ein anderes ERP wird eine Datei ersetzt, der Ablauf bleibt.", "The agent only knows MCP tools. For another ERP one file is replaced, the workflow stays.")],
  ];
  return (
    <main id="main">
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-24 pt-32 sm:px-6 lg:grid-cols-[1.15fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}>
          <h1 className="heading-2 hero-text max-w-[680px] pb-1">{lang === "de" ? <>Angebote aus Zeichnungen.<br />Belegt, nicht geraten.</> : <>Quotes from drawings.<br />Proven, not guessed.</>}</h1>
          <p className="title-2 mt-6 max-w-[680px] text-mute">{t("Der KI Agent für Dreh und Frästeile liest E-Mail und Zeichnung, rechnet nachvollziehbar und fragt nach, sobald etwas unklar ist.", "The AI agent for turned and milled parts reads email and drawing, computes traceable prices and asks whenever something is unclear.")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">{cta}<span className="body-6 text-mute">{t("Ohne Anmeldung, sechs fertige Beispiele", "No signup, six ready examples")}</span></div>
          {card && <p className="caption-4 mt-8 text-mute"><Link to="/scorecard" className="text-ok hover:text-ink">{t(`Gemessen an ${card.cases} synthetischen Testfällen`, `Measured on ${card.cases} synthetic test cases`)}</Link></p>}
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, delay: 0.15, ease: EASE }}><HeroScan /></motion.div>
      </section>

      <section className="bg-s1 px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <Reveal><h2 className="heading-2 max-w-[680px]">{t("Gebaut für den Moment, in dem etwas nicht stimmt", "Built for the moment something is wrong")}</h2></Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2">
            {benefits.map(([I, h, b], i) => (
              <Reveal key={h} delay={i * 0.08}>
                <motion.div className="card h-full p-6" whileHover={{ y: -4 }} transition={{ duration: 0.5, ease: EASE }}><I size={28} weight="duotone" className="text-ember" /><h3 className="heading-6 mt-4">{h}</h3><p className="body-3 mt-2 text-mute">{b}</p></motion.div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-24 text-left sm:px-6"><Tagline text={t("Ein falsches Angebot kostet mehr als eine Rückfrage. Deshalb fragt dieser Agent lieber einmal zu viel.", "A wrong quote costs more than a question. That is why this agent would rather ask once too often.")} /></section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Reveal><h2 className="heading-2">{t("Drei Schritte", "Three steps")}</h2></Reveal>
            <ol className="mt-8 flex flex-col gap-4">
              {how.map(([h, b], i) => (
                <Reveal key={h} delay={i * 0.1}><li className="card flex gap-4 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ember font-mono font-semibold text-black">{i + 1}</span><div><h3 className="title-2">{h}</h3><p className="body-3 text-mute">{b}</p></div></li></Reveal>
              ))}
            </ol>
          </div>
          <Reveal className="card h-96 overflow-hidden"><Suspense fallback={<div className="skeleton h-full" />}><Part3D type="turned" dims={{ diameter: 42, length: 196, steps: [{ d: 30, l: 48 }, { d: 42, l: 86 }, { d: 28, l: 62 }] }} material="42CrMo4" holes={0} /></Suspense></Reveal>
        </div>
      </section>

      {card && (
        <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
          <Reveal><h2 className="heading-2 max-w-[680px]">{t("Gemessen, nicht behauptet", "Measured, not claimed")}</h2></Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            {num.map(([v, l], i) => <Reveal key={l} delay={i * 0.1}><div className="card p-6"><p className="heading-2 font-mono text-ok">{v}</p><p className="body-3 mt-2 text-mute">{l}</p></div></Reveal>)}
          </div>
          <p className="body-6 mt-4 text-mute">{t("Alle Fälle sind synthetisch. ", "All cases are synthetic. ")}<Link to="/scorecard" className="text-ink underline underline-offset-4">{t("Auch die Fehlschläge ansehen", "See the failures too")}</Link></p>
        </section>
      )}

      <section className="bg-s1 px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <Reveal><h2 className="heading-2">{t("Unter der Haube", "Under the hood")}</h2></Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stack.map(([I, h, b], i) => <Reveal key={h} delay={i * 0.08}><div className="card h-full p-6"><I size={24} weight="duotone" className="text-cyan" /><h3 className="title-2 mt-3 font-mono">{h}</h3><p className="body-6 mt-2 text-mute">{b}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-24 sm:px-6"><Reveal><h2 className="heading-2 mb-8">{t("Fragen", "Questions")}</h2></Reveal><Faq items={faq} /></section>

      <section className="px-4 pb-12 sm:px-6"><Reveal className="card mx-auto flex max-w-7xl flex-col items-start gap-6 p-8 sm:flex-row sm:items-center sm:justify-between sm:p-12"><h2 className="heading-3 max-w-[680px]">{t("Sehen Sie, wie der Agent eine Falle erkennt", "Watch the agent catch a trap")}</h2>{cta}</Reveal></section>
    </main>
  );
}
