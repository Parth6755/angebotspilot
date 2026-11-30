import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

type Lang = "de" | "en";
const Ctx = createContext<{ lang: Lang; t: (de: string, en: string) => string; setLang: (l: Lang) => void }>(null!);
const initial = (): Lang => {
  try {
    const s = localStorage.getItem("lang");
    if (s === "de" || s === "en") return s;
  } catch { /* storage may be blocked */ }
  return navigator.language.startsWith("de") ? "de" : "en";
};
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(initial);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => {
    set(l);
    try { localStorage.setItem("lang", l); } catch { /* ignore */ }
  };
  return <Ctx.Provider value={{ lang, setLang, t: (de, en) => (lang === "de" ? de : en) }}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);

export type Evidence = { source: "email" | "drawing" | "human" | "llm"; text: string; box: number[] | null };
export type FieldV = { value: any; confidence: number; evidence: Evidence[] };
export type Issue = { code: string; field: string; severity: "block" | "warn"; de: string; en: string; options: string[] };
export type Line = { key: string; de: string; en: string; amount: number; formula: string };
export type Tier = { quantity: number; unit_price: number; total: number; lines: Line[] };
export type Brief = { id: string; created: string; sender: string; subject: string; status: string; quote_no: string; title: string; total?: number };
export type Step = { type: string; step: string; state: "start" | "done"; ms?: number; de?: string; en?: string; alert?: boolean };
export type Result = {
  fields?: Record<string, FieldV>; issues?: Issue[]; injection?: string[]; views?: number[][]; method?: string; question?: string;
  customer?: { known: boolean; name: string; terms: string; margin: number }; machine?: { name: string };
  similar?: { number: string; title: string; material: string; quantity: number; unit_price: number; outcome: string; similarity: number }[];
  price?: { tiers: Tier[]; margin: number; minutes_per_part: number; stock: string; mass_kg: number; lead_time_days: number; machine: string };
  refusal?: { de: string; en: string }; margin?: number;
};
export type Full = Brief & { body: string; filename: string; has_preview: boolean; result: Result; events: Step[]; audit: { at: string; actor: string; action: string; detail: any }[] };
export type Meta = { llm: boolean; model: string; materials: string[]; finishes: Record<string, string>; retention_hours: number; samples: { id: string; de: string; en: string; hint_de: string; hint_en: string; subject: string; sender: string }[] };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${path}`, init);
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(typeof d.detail === "string" ? d.detail : `Error ${r.status}`);
  }
  return r.status === 204 ? (undefined as T) : r.json();
}

/** Reads the NDJSON event stream of one agent run. */
export async function stream(path: string, body: unknown, on: (s: Step) => void): Promise<void> {
  const r = await fetch(`/api${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!r.ok || !r.body) {
    const d = await r.json().catch(() => ({}));
    throw new Error(typeof d.detail === "string" ? d.detail : `Error ${r.status}`);
  }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "", ended = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const parts = buf.split("\n");
    buf = parts.pop()!;
    for (const p of parts.filter(Boolean)) {
      const ev = JSON.parse(p);
      if (ev.type === "error") throw new Error(ev.message);
      if (ev.type === "end") ended = true;
      else on(ev);
    }
  }
  if (!ended) throw new Error("Connection lost. Please reload the page.");
}

export const eur = (v: number, lang: string) => new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", { style: "currency", currency: "EUR" }).format(v);
export const pct = (v: number, lang: string) => new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", { style: "percent", maximumFractionDigits: 1 }).format(v);

export function dimsText(d: any): string {
  if (!d) return "";
  return "diameter" in d ? `Ø${d.diameter} × ${d.length} mm` : `${d.length} × ${d.width} × ${d.height} mm`;
}
