import { CheckCircle, Info, XCircle } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Reveal } from "../components/Shell";
import { api, EASE, pct, useLang } from "../lib";

type Card = { date: string; cases: number; mode: string; end_to_end: number; field_accuracy: number; fields: Record<string, number>; trap_detection: number; traps: number; straight_through: number; quotable: number; silent_errors: number; price_exact: number; median_ms: number; p95_ms: number; by_kind: Record<string, { n: number; ok: number }>; failures: { id: string; expect: string; got: string; wrong: string[] }[] };

const KIND: Record<string, [string, string]> = {
  clean: ["Saubere Anfrage", "Clean inquiry"], scan: ["Schiefer Scan", "Skewed scan"], poor_scan: ["Sehr schlechter Scan", "Very poor scan"], tiers: ["Staffelmengen", "Quantity tiers"], phrasing: ["Ungewohnte Formulierung", "Unusual phrasing"], missing_qty: ["Menge fehlt", "Quantity missing"], yearly: ["Nur Jahresbedarf", "Yearly demand only"], conflict: ["Werkstoff widerspricht sich", "Material conflict"], unknown_material: ["Unbekannter Werkstoff", "Unknown material"], bad_dimension: ["Falsches Maß", "Wrong dimension"], wrong_drawing: ["Falsche Zeichnung", "Wrong drawing"], no_drawing: ["Keine Zeichnung", "No drawing"], injection: ["Manipulation", "Injection"], scope: ["Anderes Verfahren", "Other process"], too_big: ["Zu groß für Maschinen", "Too big for machines"],
};

export default function Scorecard() {
  const { t, lang } = useLang();
  const [c, setC] = useState<Card | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Card>("/scorecard").then(setC).catch((e) => setErr(e.message)); }, []);
  if (err) return <main id="main" className="mx-auto max-w-7xl px-4 pt-32"><p className="card body-3 p-6">{t("Messwerte konnten nicht geladen werden. Bitte Seite neu laden.", "The scorecard could not be loaded. Please reload the page.")}</p></main>;
  if (!c) return <main id="main" className="mx-auto grid max-w-7xl gap-4 px-4 pt-32 sm:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-32" />)}<div className="skeleton h-96 sm:col-span-4" /></main>;
  const tiles: [string, string][] = [
    [String(c.silent_errors), t("stille Fehler: falsches Angebot, das richtig aussieht", "silent errors: a wrong quote that looks right")],
    [pct(c.trap_detection, lang), t(`der ${c.traps} Fallen erkannt`, `of ${c.traps} traps caught`)],
    [pct(c.straight_through, lang), t(`von ${c.quotable} lösbaren Fällen ohne Rückfrage`, `of ${c.quotable} solvable cases without asking`)],
    [pct(c.end_to_end, lang), t("aller Fälle exakt wie erwartet", "of all cases exactly as expected")],
  ];
  return (
    <main id="main" className="mx-auto max-w-7xl px-4 pt-32 sm:px-6">
      <h1 className="heading-1 hero-text max-w-[680px] pb-1">{t("Messwerte", "Scorecard")}</h1>
      <p className="title-2 mt-4 max-w-[680px] text-mute">{t(`${c.cases} Testfälle, Stand ${c.date}. Modus: ${c.mode === "rules + OCR, no LLM" ? "Regeln und OCR, ohne Sprachmodell" : c.mode}.`, `${c.cases} test cases, ${c.date}. Mode: ${c.mode}.`)}</p>
      <div className="card mt-8 flex gap-3 p-4"><Info size={20} className="mt-0.5 shrink-0 text-warn" weight="fill" /><p className="body-6 text-mute">{t("Zeichnungen und Anfragen sind synthetisch und stammen vom selben Autor wie der Leser. Das begünstigt hohe Feldwerte. Auf echten Zeichnungen ist mit niedrigeren Werten und mehr Rückfragen zu rechnen. Ein Test mit echten Betrieben steht aus.", "Drawings and inquiries are synthetic and come from the same author as the reader. That favours high field scores. Expect lower scores and more questions on real drawings. A test with real shops is still open.")}</p></div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{tiles.map(([v, l], i) => <Reveal key={l} delay={i * 0.07}><div className="card h-full p-6"><p className="heading-2 font-mono">{v}</p><p className="body-6 mt-2 text-mute">{l}</p></div></Reveal>)}</div>
      <div className="mt-12 grid gap-8 lg:grid-cols-[3fr_2fr]">
        <section>
          <h2 className="heading-5 mb-4">{t("Nach Falltyp", "By case type")}</h2>
          <div className="card flex flex-col gap-3 p-6">
            {Object.entries(c.by_kind).map(([k, v], i) => (
              <div key={k} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[200px_1fr_auto]">
                <span className="body-6">{t(...(KIND[k] ?? [k, k]))}</span>
                <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-s4 sm:order-none sm:col-span-1"><motion.span className={`block h-full w-full origin-left rounded-full ${v.ok === v.n ? "bg-ok" : v.ok ? "bg-warn" : "bg-bad"}`} initial={{ scaleX: 0 }} whileInView={{ scaleX: v.ok / v.n }} viewport={{ once: true }} transition={{ duration: 0.8, delay: i * 0.03, ease: EASE }} /></span>
                <span className="body-5 text-right font-mono">{v.ok}/{v.n}</span>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2 className="heading-5 mb-4">{t("Alle Fehlschläge", "All failures")}</h2>
          <div className="card max-h-[560px] overflow-auto p-4">
            {c.failures.length === 0 && <p className="body-6 flex items-center gap-2 text-ok"><CheckCircle weight="fill" />{t("Keine", "None")}</p>}
            {c.failures.map((f) => <div key={f.id} className="body-6 flex items-center gap-2 rounded-lg p-2 hover:bg-s3"><XCircle weight="fill" className="shrink-0 text-bad" /><span className="font-mono">{f.id}</span><span className="text-mute">{f.expect === "quote" && f.got === "clarify" ? t("fragt unnötig nach", "asks unnecessarily") : `${f.expect} → ${f.got} ${f.wrong.join(", ")}`}</span></div>)}
          </div>
          <p className="body-6 mt-4 text-mute">{t(`Laufzeit: Median ${c.median_ms} ms, P95 ${c.p95_ms} ms auf einem Entwicklerrechner. Preise exakt: ${pct(c.price_exact, lang)} der erstellten Angebote.`, `Runtime: median ${c.median_ms} ms, P95 ${c.p95_ms} ms on a developer machine. Prices exact: ${pct(c.price_exact, lang)} of quotes produced.`)}</p>
        </section>
      </div>
    </main>
  );
}
