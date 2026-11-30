import { CheckCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EASE, eur, useLang } from "../lib";

// One loop of the real product story: draw, scan, find evidence, price, wait for a human.
const BOXES = [
  { x: 92, y: 38, w: 70, h: 24, k: ["Ø30 k6", "Passung", "Fit"] },
  { x: 222, y: 38, w: 56, h: 24, k: ["Ø42", "Durchmesser", "Diameter"] },
  { x: 354, y: 38, w: 70, h: 24, k: ["Ø28 h7", "Passung", "Fit"] },
  { x: 232, y: 250, w: 52, h: 24, k: ["196", "Länge", "Length"] },
  { x: 352, y: 296, w: 108, h: 24, k: ["42CrMo4", "Werkstoff", "Material"] },
];
const PRICE = 20.36;

export default function HeroScan() {
  const { t, lang } = useLang();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.3 });
  const [n, setN] = useState(0); // 0 drawing, 1..5 evidence, 6 price, 7 human
  useEffect(() => {
    if (reduce) { setN(7); return; }
    if (!seen) return;
    const id = setTimeout(() => setN((v) => (v >= 7 ? 0 : v + 1)), n === 0 ? 2200 : n === 7 ? 5200 : n === 6 ? 1500 : 650);
    return () => clearTimeout(id);
  }, [n, seen, reduce]);
  const draw = (d: string, i: number, w = 2.4, c = "#F6F4EF") => (
    <motion.path key={d + (n === 0)} d={d} fill="none" stroke={c} strokeWidth={w} strokeLinejoin="round" initial={reduce ? false : n === 0 ? { pathLength: 0 } : false}
      animate={{ pathLength: 1 }} transition={{ duration: 1.1, delay: i * 0.12, ease: EASE }} />
  );
  return (
    <div ref={ref} className="card relative overflow-hidden p-2" role="img" aria-label={t("Animation: Der Agent liest eine Zeichnung, belegt fünf Angaben und berechnet einen Preis.", "Animation: the agent reads a drawing, proves five values and computes a price.")}>
      <div className="relative overflow-hidden rounded-lg bg-void">
        <svg viewBox="0 0 500 340" className="block w-full">
          <defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#1f1f1f" strokeWidth="1" /></pattern></defs>
          <rect width="500" height="340" fill="url(#g)" />
          {draw("M72 114h112v76H72z", 0)}
          {draw("M184 92h134v120H184z", 1)}
          {draw("M318 118h112v68H318z", 2)}
          {draw("M50 152h402", 3, 1, "#FF6B2C")}
          {draw("M72 242h358M72 232v18M430 232v18", 4, 1, "#A8A49A")}
          {draw("M128 66v46M250 66v24M388 66v50", 5, 1, "#A8A49A")}
          {draw("M340 284h150v46H340z", 6, 1, "#A8A49A")}
          <g fill="#F6F4EF" fontFamily="Geist Mono Variable" fontSize="14">
            <text x="127" y="55" textAnchor="middle">Ø30 k6</text><text x="250" y="55" textAnchor="middle">Ø42</text>
            <text x="389" y="55" textAnchor="middle">Ø28 h7</text><text x="258" y="267" textAnchor="middle">196</text>
            <text x="360" y="313">42CrMo4</text><text x="346" y="295" fontSize="8" fill="#A8A49A">Werkstoff</text>
          </g>
          {BOXES.map((b, i) => n > i && (
            <motion.rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="4" fill="#74CCFF" fillOpacity="0.14" stroke="#74CCFF" strokeWidth="1.5"
              initial={{ opacity: 0, scale: 1.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} style={{ transformBox: "fill-box", transformOrigin: "center" }} />
          ))}
          {n > 0 && n < 6 && !reduce && (
            <motion.line x1="0" x2="500" stroke="#FF6B2C" strokeWidth="2" initial={{ y: 20 }} animate={{ y: 330 }} transition={{ duration: 3.2, ease: EASE }} key="scan" />
          )}
        </svg>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
        <div className="flex min-h-20 flex-wrap content-start gap-2 p-2">
          <AnimatePresence>
            {BOXES.map((b, i) => n > i && (
              <motion.span key={i} className="caption-4 flex h-6 items-center gap-1 rounded-md bg-s4 px-2" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
                <span className="text-mute">{t(b.k[1], b.k[2])}</span><span className="font-mono text-cyan">{b.k[0]}</span>
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
        <div className="min-h-20 min-w-44 rounded-lg bg-s3 p-3">
          <p className="caption-5 text-mute">{t("Stückpreis, Beispielteil", "Unit price, sample part")}</p>
          <motion.p className="heading-5 mt-1 font-mono" animate={{ opacity: n >= 6 ? 1 : 0.25 }} transition={{ duration: 0.5, ease: EASE }}>{n >= 6 ? eur(PRICE, lang) : "–"}</motion.p>
          <motion.p className="caption-4 mt-1 flex items-center gap-1 text-ok" animate={{ opacity: n >= 7 ? 1 : 0 }} transition={{ duration: 0.5, ease: EASE }}><CheckCircle weight="fill" />{t("Wartet auf Freigabe", "Waiting for approval")}</motion.p>
        </div>
      </div>
    </div>
  );
}
