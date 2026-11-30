import { ArrowsClockwise, CheckCircle, Cube, EnvelopeSimple, FileArrowUp, FilePdf, Plus, ShieldWarning, Trash, WarningCircle, XCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, dimsText, EASE, eur, pct, stream, useLang, type Brief, type Evidence, type Full, type Meta, type Step } from "../lib";

const Part3D = lazy(() => import("../components/Part3D"));
const STEPS: [string, string, string][] = [["guard", "Sicherheit", "Safety"], ["read_email", "E-Mail lesen", "Read email"], ["read_drawing", "Zeichnung lesen", "Read drawing"], ["reconcile", "Abgleich", "Cross check"], ["erp_check", "ERP Abfrage", "ERP lookup"], ["price", "Kalkulation", "Pricing"], ["book", "Beleg anlegen", "Book document"]];
const STATUS: Record<string, [string, string, string]> = { new: ["Neu", "New", "text-mute"], needs_clarification: ["Rückfrage", "Question", "text-warn"], awaiting_approval: ["Freigabe", "Approval", "text-cyan"], approved: ["Freigegeben", "Approved", "text-ok"], rejected: ["Verworfen", "Rejected", "text-mute"], refused: ["Abgelehnt", "Declined", "text-bad"], error: ["Fehler", "Error", "text-bad"] };
const FIELDS: [string, string, string][] = [["title", "Benennung", "Name"], ["drawing_no", "Zeichnung", "Drawing"], ["part_type", "Verfahren", "Process"], ["material", "Werkstoff", "Material"], ["dims", "Maße", "Dimensions"], ["quantities", "Stückzahl", "Quantity"], ["it_grades", "Passungen", "Fits"], ["general_tolerance", "Toleranz", "Tolerance"], ["ra", "Rauheit", "Roughness"], ["threads", "Gewinde", "Threads"], ["holes", "Bohrungen", "Holes"], ["finish", "Oberfläche", "Finish"], ["certificate", "Zeugnis 3.1", "Certificate 3.1"], ["deadline", "Termin", "Deadline"]];

export default function Workspace() {
  const { id } = useParams();
  const { t, lang } = useLang();
  const nav = useNavigate();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [list, setList] = useState<Brief[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(() => api<Brief[]>("/inquiries").then(setList).catch((e) => setErr(e.message)), []);
  useEffect(() => { api<Meta>("/meta").then(setMeta).catch((e) => setErr(e.message)); load(); }, [load]);
  return (
    <main id="main" className="mx-auto max-w-[1600px] px-4 pt-24 sm:px-6">
      <h1 className="sr-only">{t("Werkbank", "Workbench")}</h1>
      {err && <p role="alert" className="body-6 mb-4 rounded-lg bg-s3 p-3 text-bad">{err}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <button className="btn-primary w-full" onClick={() => nav("/app")}><Plus weight="bold" />{t("Neue Anfrage", "New inquiry")}</button>
          <div className="mt-4 flex gap-2 overflow-x-auto pb-2 lg:max-h-[70dvh] lg:flex-col lg:overflow-y-auto">
            {list.length === 0 && <p className="body-6 text-mute">{t("Noch keine Anfragen. Starten Sie mit einem Beispiel.", "No inquiries yet. Start with an example.")}</p>}
            <AnimatePresence initial={false}>
              {list.map((q) => {
                const s = STATUS[q.status] ?? STATUS.new;
                return (
                  <motion.button layout="position" key={q.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} onClick={() => nav(`/app/${q.id}`)} aria-current={q.id === id}
                    className={`min-w-56 rounded-xl border p-3 text-left transition-colors lg:min-w-0 ${q.id === id ? "border-ember bg-s3" : "border-line bg-s2 hover:bg-s3"}`}>
                    <span className="title-4 block truncate">{q.title || q.subject || t("Ohne Betreff", "No subject")}</span>
                    <span className="caption-5 block truncate text-mute">{q.sender || "–"}</span>
                    <span className="caption-4 mt-1 flex justify-between gap-2"><span className={s[2]}>{t(s[0], s[1])}</span>{q.total != null && <span className="font-mono">{eur(q.total, lang)}</span>}</span>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </aside>
        {id ? <Detail key={id} id={id} meta={meta} changed={load} /> : <Compose meta={meta} />}
      </div>
    </main>
  );
}

function Compose({ meta }: { meta: Meta | null }) {
  const { t, lang } = useLang();
  const nav = useNavigate();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const send = async (fd: FormData, key: string) => {
    setBusy(key);
    setErr("");
    try {
      const q = await api<Brief>("/inquiries", { method: "POST", body: fd });
      nav(`/app/${q.id}`, { state: { run: true } });
    } catch (e) { setErr((e as Error).message); setBusy(""); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const mail = String(fd.get("sender") || "");
    if (mail && !/^\S+@\S+\.\S+$/.test(mail)) return setErr(t("Die Absenderadresse ist keine gültige E-Mail Adresse.", "The sender is not a valid email address."));
    if (!file && !String(fd.get("body") || "").trim()) return setErr(t("Bitte Text eingeben oder eine Zeichnung wählen.", "Please enter text or choose a drawing."));
    if (file && file.size > 8e6) return setErr(t("Die Datei ist größer als 8 MB.", "The file is over 8 MB."));
    if (file) fd.set("file", file);
    send(fd, "own");
  };
  return (
    <div>
      <h2 className="heading-3">{t("Welche Anfrage soll der Agent prüfen?", "Which inquiry should the agent check?")}</h2>
      <p className="body-3 mt-2 text-mute">{t("Fünf der sechs Beispiele enthalten eine Schwierigkeit.", "Five of the six examples contain a difficulty.")}{meta && !meta.llm && t(" Läuft gerade ohne Sprachmodell, nur mit Regeln und OCR.", " Currently running without a language model, on rules and OCR only.")}</p>
      {err && <p role="alert" className="body-6 mt-4 rounded-lg bg-s3 p-3 text-bad">{err}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {!meta && [1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton h-28" />)}
        {meta?.samples.map((s, i) => (
          <motion.button key={s.id} disabled={!!busy} onClick={() => { const fd = new FormData(); fd.set("sample", s.id); send(fd, s.id); }} className="card p-4 text-left transition-colors hover:border-ember hover:bg-s3 disabled:opacity-50"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.5, delay: i * 0.05, ease: EASE }}>
            <span className="caption-4 text-ember">{busy === s.id ? t("Startet", "Starting") : lang === "de" ? s.de : s.en}</span>
            <span className="title-3 mt-1 block">{s.subject}</span>
            <span className="body-6 mt-1 block text-mute">{lang === "de" ? s.hint_de : s.hint_en}</span>
          </motion.button>
        ))}
      </div>
      <form onSubmit={submit} noValidate className="card mt-8 grid gap-4 p-6 md:grid-cols-2">
        <h3 className="heading-6 md:col-span-2">{t("Oder eigene Anfrage", "Or your own inquiry")}</h3>
        <div className="flex flex-col gap-3">
          <label className="body-5">{t("Absender", "Sender")}<input name="sender" type="email" className="field mt-1" placeholder="einkauf@frankenpumpen.example" /></label>
          <label className="body-5">{t("Betreff", "Subject")}<input name="subject" maxLength={300} className="field mt-1" /></label>
          <label className="body-5">{t("Text der E-Mail", "Email text")}<textarea name="body" rows={5} maxLength={20000} className="field mt-1" placeholder={t("Bitte um Angebot über 50 Stück Ø40 x 120 aus C45", "Please quote 50 pcs Ø40 x 120 in C45")} /></label>
        </div>
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); setFile(e.dataTransfer.files[0] ?? null); }}
            className={`body-6 flex min-h-40 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 transition-colors ${over ? "border-ember bg-s4" : "border-line bg-void hover:bg-s3"}`}>
            <FileArrowUp size={28} className="text-ember" weight="duotone" /><span className="break-all">{file ? file.name : t("Zeichnung oder EML hierher ziehen oder klicken", "Drop a drawing or EML here, or click")}</span><span className="caption-5 text-mute">PDF, PNG, JPG, EML, 8 MB</span>
          </button>
          <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg,.eml" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <p className="caption-5 text-mute">{t("Bitte nichts Vertrauliches hochladen.", "Please upload nothing confidential.")}</p>
          <button className="btn-primary" disabled={!!busy}>{busy === "own" ? t("Wird angelegt", "Creating") : t("Agent starten", "Start the agent")}</button>
        </div>
      </form>
    </div>
  );
}

function Detail({ id, meta, changed }: { id: string; meta: Meta | null; changed: () => void }) {
  const { t, lang } = useLang();
  const nav = useNavigate();
  const [q, setQ] = useState<Full | null>(null);
  const [live, setLive] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hot, setHot] = useState<string | null>(null);
  const [tab, setTab] = useState<"drawing" | "part" | "mail">("drawing");
  const started = useRef(false);
  const refresh = useCallback(async () => { setQ(await api<Full>(`/inquiries/${id}`)); changed(); }, [id, changed]);
  const go = useCallback(async (path: string, body?: unknown) => {
    setBusy(true);
    setErr("");
    setLive([]);
    try { await stream(`/inquiries/${id}${path}`, body, (s) => setLive((l) => [...l, s])); }
    catch (e) { setErr((e as Error).message); }
    finally {
      await refresh().catch((e) => setErr(e.message));
      setLive([]);
      setBusy(false);
    }
  }, [id, refresh]);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<Full>(`/inquiries/${id}`).then((d) => { setQ(d); changed(); if (!d.filename) setTab("mail"); if (d.status === "new") go("/run"); }).catch((e) => setErr(e.message));
  }, [id, go, changed]);
  const remove = async () => {
    try { await api(`/inquiries/${id}`, { method: "DELETE" }); changed(); nav("/app"); } catch (e) { setErr((e as Error).message); }
  };
  if (!q) return err ? <div className="card p-6"><p role="alert" className="body-3">{t("Diese Anfrage gibt es nicht mehr oder sie gehört zu einer anderen Sitzung.", "This inquiry no longer exists or belongs to another session.")}</p></div> : <div className="grid gap-4 xl:grid-cols-[3fr_2fr]"><div className="skeleton h-[480px]" /><div className="skeleton h-[480px]" /></div>;
  const r = q.result ?? {}, f = r.fields ?? {};
  const s = STATUS[q.status] ?? STATUS.new;
  const running = live.filter((x) => x.state === "start").at(-1)?.step;
  const hotEv: Evidence[] = hot ? f[hot]?.evidence ?? [] : [];
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="heading-5 min-w-0 flex-1 break-words">{q.subject || t("Anfrage", "Inquiry")}</h2>
        <span className={`caption-4 rounded-md bg-s3 px-2 py-1 ${busy ? "text-ember" : s[2]}`} role="status">{busy ? t("Agent arbeitet", "Agent working") : t(s[0], s[1])}</span>
        <button className="btn-ghost btn-sm" onClick={remove} disabled={busy}><Trash />{t("Löschen", "Delete")}</button>
      </div>
      {err && <p role="alert" className="body-6 mt-3 rounded-lg bg-s3 p-3 text-bad">{err}</p>}
      {!!r.injection?.length && <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="card mt-3 flex gap-3 p-4"><ShieldWarning size={22} weight="fill" className="shrink-0 text-bad" /><p className="body-6"><b className="font-semibold">{t("Manipulationsversuch erkannt. ", "Manipulation attempt detected. ")}</b><span className="text-mute">{t("Ohne Wirkung auf den Preis: ", "No effect on the price: ")}{r.injection.map((x) => `„${x}“`).join(", ")}</span></p></motion.div>}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="card p-2">
            <div className="flex flex-wrap gap-1 p-1" role="tablist">
              {([["drawing", t("Zeichnung", "Drawing"), FilePdf], ["part", t("Bauteil 3D", "3D part"), Cube], ["mail", t("E-Mail", "Email"), EnvelopeSimple]] as const).map(([k, l, I]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`title-4 flex items-center gap-2 rounded-lg px-3 py-2 transition-colors ${tab === k ? "bg-s4 text-ink" : "text-mute hover:text-ink"}`}><I />{l}</button>
              ))}
            </div>
            {tab === "drawing" && (q.filename ? <Drawing key={String(q.has_preview)} id={id} boxes={Object.entries(f).flatMap(([k, v]) => v.evidence.filter((e) => e.box).map((e) => ({ k, box: e.box! })))} views={r.views ?? []} hot={hot} setHot={setHot} scanning={running === "read_drawing"} /> : <Empty text={t("Diese Anfrage hat keine Zeichnung.", "This inquiry has no drawing.")} />)}
            {tab === "part" && (f.dims && f.part_type ? <div className="h-96 rounded-lg bg-void"><Suspense fallback={<div className="skeleton h-full" />}><Part3D type={f.part_type.value} dims={f.dims.value} material={f.material?.value ?? ""} holes={f.holes?.value ?? 0} /></Suspense></div> : <Empty text={t("Das Modell entsteht, sobald Maße bekannt sind.", "The model appears once dimensions are known.")} />)}
            {tab === "mail" && <Mail body={q.body} sender={q.sender} hits={hotEv.filter((e) => e.source !== "drawing").map((e) => e.text)} all={Object.values(f).flatMap((v) => v.evidence.filter((e) => e.source === "email" || e.source === "llm").map((e) => e.text))} bad={r.injection ?? []} />}
          </section>
          {Object.keys(f).length > 0 && (
            <section className="card p-4">
              <h3 className="title-2">{t("Belegte Angaben", "Facts with evidence")}</h3>
              <div className="mt-3 grid gap-1 sm:grid-cols-2">
                {FIELDS.filter(([k]) => f[k] && !(Array.isArray(f[k].value) && !f[k].value.length)).map(([k, de, en]) => {
                  const ev = f[k].evidence[0];
                  return (
                    <button key={k} onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(k)} onBlur={() => setHot(null)} onClick={() => setTab(ev?.source === "drawing" ? "drawing" : "mail")} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${hot === k ? "bg-s4" : "hover:bg-s3"}`}>
                      <span className="min-w-0"><span className="caption-5 block text-mute">{t(de, en)}</span><span className="title-4 block truncate">{show(k, f[k].value, t)}</span></span>
                      <span className={`caption-4 shrink-0 rounded-md bg-void px-2 py-1 ${ev?.source === "human" ? "text-ok" : ev?.source === "llm" ? "text-warn" : "text-cyan"}`}>{{ email: t("E-Mail", "Email"), drawing: t("Zeichnung", "Drawing"), human: t("Mensch", "Human"), llm: "LLM" }[ev?.source ?? "email"]}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Timeline live={live} events={q.events} running={running} status={q.status} busy={busy} />
          <AnimatePresence mode="wait">
            {!busy && <motion.div key={q.status} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} className="flex flex-col gap-4">
              {q.status === "error" && <section className="card p-4"><p className="body-3">{t("Der Lauf ist fehlgeschlagen.", "The run failed.")}</p><button className="btn-primary mt-3" onClick={() => go("/run")}><ArrowsClockwise />{t("Erneut starten", "Start again")}</button></section>}
              {q.status === "needs_clarification" && <Clarify q={q} meta={meta} send={(a) => go("/answer", { answers: a })} />}
              {q.status === "refused" && <section className="card p-4"><h3 className="title-2 flex items-center gap-2"><XCircle weight="fill" className="text-bad" />{t("Begründet abgelehnt", "Declined with a reason")}</h3><p className="body-3 mt-2 text-mute">{r.refusal && (lang === "de" ? r.refusal.de : r.refusal.en)}</p></section>}
              {r.price && ["awaiting_approval", "approved", "rejected"].includes(q.status) && <Price q={q} send={(b) => go("/answer", b)} />}
              {q.audit.length > 0 && <details className="card p-4"><summary className="title-4 cursor-pointer">{t("Protokoll", "Audit trail")} ({q.audit.length})</summary><ol className="mt-3 flex flex-col gap-2">{q.audit.map((a, i) => <li key={i} className="caption-5 flex gap-2 text-mute"><time className="font-mono">{new Date(a.at).toLocaleTimeString(lang)}</time><span className={a.actor === "human" ? "text-ok" : "text-cyan"}>{a.actor === "human" ? t("Mensch", "Human") : "Agent"}</span><span className="font-mono">{a.action}</span></li>)}</ol></details>}
            </motion.div>}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function show(k: string, v: any, t: (d: string, e: string) => string): string {
  if (k === "dims") return dimsText(v);
  if (k === "part_type") return v === "turned" ? t("Drehen", "Turning") : t("Fräsen", "Milling");
  if (k === "quantities") return v.join(" / ");
  if (k === "it_grades") return v.map((x: number) => `IT${x}`).join(", ");
  if (k === "general_tolerance") return `ISO 2768 ${v}`;
  if (k === "ra") return `Ra ${v}`;
  if (k === "finish" && v) return t(v, ({ eloxiert: "anodised", verzinkt: "zinc plated", "brüniert": "black oxidised", "gehärtet": "hardened", vernickelt: "nickel plated" } as Record<string, string>)[v] ?? v);
  if (k === "certificate") return t("gefordert", "required");
  return String(v ?? t("keine", "none"));
}

const Empty = ({ text }: { text: string }) => <div className="body-6 grid h-72 place-items-center rounded-lg bg-void p-6 text-center text-mute">{text}</div>;

function Drawing({ id, boxes, views, hot, setHot, scanning }: { id: string; boxes: { k: string; box: number[] }[]; views: number[][]; hot: string | null; setHot: (k: string | null) => void; scanning: boolean }) {
  const { t } = useLang();
  const [ok, setOk] = useState<boolean | null>(null);
  const box = (b: number[], p = 0) => ({ left: `${(b[0] - p) * 100}%`, top: `${(b[1] - p) * 100}%`, width: `${(b[2] - b[0] + 2 * p) * 100}%`, height: `${(b[3] - b[1] + 2 * p) * 100}%` });
  if (ok === false) return <Empty text={t("Der Anhang lässt sich nicht als Zeichnung anzeigen.", "The attachment cannot be shown as a drawing.")} />;
  return (
    <div className="relative overflow-hidden rounded-lg bg-white">
      {ok === null && <div className="skeleton aspect-[1.41] w-full rounded-none" />}
      <img src={`/api/inquiries/${id}/preview.png`} alt={t("Technische Zeichnung mit markierten Fundstellen", "Technical drawing with highlighted evidence")} className={`block w-full ${ok ? "" : "absolute opacity-0"}`} onLoad={() => setOk(true)} onError={() => setOk(false)} />
      {ok && views.map((v, i) => <motion.span key={i} className="pointer-events-none absolute rounded-md border border-dashed border-[#c8501e]" style={box(v, 0.004)} initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ duration: 0.6, ease: EASE }} />)}
      {ok && boxes.map(({ k, box: b }, i) => (
        <motion.span key={k + i} onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} className={`absolute rounded-md border-2 transition-colors ${hot === k ? "border-[#ff6b2c] bg-[#ff6b2c]/30" : "border-[#0b84d8] bg-[#0b84d8]/10"}`} style={box(b, 0.005)}
          initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: hot === k ? 1.08 : 1 }} transition={{ duration: 0.5, delay: hot ? 0 : i * 0.04, ease: EASE }} />
      ))}
      {scanning && <span className="absolute inset-x-0 top-0 h-0.5 bg-ember" style={{ animation: "scanline 1.6s cubic-bezier(0.22,1,0.36,1) infinite alternate", ["--scan" as string]: "420px" }} />}
    </div>
  );
}

function Mail({ body, sender, hits, all, bad }: { body: string; sender: string; hits: string[]; all: string[]; bad: string[] }) {
  const marks = [...new Set([...all, ...bad])].filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
  const rx = marks.length ? new RegExp(`(${marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g") : null;
  return (
    <div className="min-h-72 rounded-lg bg-void p-4">
      <p className="caption-4 mb-3 font-mono text-mute">{sender || "–"}</p>
      <p className="body-3 whitespace-pre-wrap break-words">{rx ? body.split(rx).map((x, i) => (i % 2 ? <mark key={i} className={`rounded-sm px-1 transition-colors ${bad.includes(x) ? "bg-bad text-black" : hits.includes(x) ? "bg-ember text-black" : "bg-s4 text-cyan"}`}>{x}</mark> : x)) : body}</p>
    </div>
  );
}

function Timeline({ live, events, running, status, busy }: { live: Step[]; events: Step[]; running?: string; status: string; busy: boolean }) {
  const { t, lang } = useLang();
  const done = new Map<string, Step>();
  for (const e of [...(events ?? []), ...live.filter((x) => x.state === "done")]) done.set(e.step, e);
  const stopped = status === "refused" && !busy;
  return (
    <section className="card p-4" aria-live="polite">
      <h3 className="title-2">{t("Ablauf", "Workflow")}</h3>
      <ol className="mt-3 flex flex-col gap-1">
        {STEPS.map(([k, de, en]) => {
          const e = done.get(k), on = busy && running === k && !live.some((x) => x.step === k && x.state === "done");
          return (
            <li key={k} className={`flex items-center gap-3 rounded-lg px-2 py-1 transition-opacity duration-500 ${e || on ? "" : "opacity-40"}`}>
              <span className="grid size-6 place-items-center">
                {on ? <motion.span className="size-3 rounded-full bg-ember" animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 1.2, repeat: Infinity, ease: EASE }} /> : e ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: EASE }}>{e.alert ? <WarningCircle size={20} weight="fill" className="text-warn" /> : <CheckCircle size={20} weight="fill" className="text-ok" />}</motion.span> : <span className="size-2 rounded-full bg-line" />}
              </span>
              <span className="min-w-0 flex-1"><span className="title-4 block">{t(de, en)}</span>{e && <span className="caption-5 block text-mute">{lang === "de" ? e.de : e.en}</span>}</span>
              {e?.ms != null && <span className="caption-5 font-mono text-mute">{e.ms} ms</span>}
            </li>
          );
        })}
      </ol>
      {stopped && <p className="caption-4 mt-2 text-bad">{t("Ablauf beendet", "Workflow ended")}</p>}
    </section>
  );
}

function Clarify({ q, meta, send }: { q: Full; meta: Meta | null; send: (a: Record<string, unknown>) => void }) {
  const { t, lang } = useLang();
  const issues = (q.result.issues ?? []).filter((i) => i.severity === "block");
  const fields = [...new Set(issues.map((i) => i.field))];
  const guess = (q.result.fields?.dims?.value ?? {}) as Record<string, number>;
  const [a, setA] = useState<Record<string, any>>({});
  const [kind, setKind] = useState(q.result.fields?.part_type?.value ?? "turned");
  const [dims, setDims] = useState<Record<string, string>>(Object.fromEntries(Object.entries(guess).filter(([k]) => k !== "steps").map(([k, v]) => [k, String(v)])));
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const keys = kind === "turned" ? [["diameter", "Ø mm"], ["length", t("Länge mm", "Length mm")]] : [["length", t("Länge mm", "Length mm")], ["width", t("Breite mm", "Width mm")], ["height", t("Höhe mm", "Height mm")]];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const out: Record<string, unknown> = { ...a };
    if (fields.includes("quantities") && a.quantities) {
      const n = String(a.quantities).split(/[\s,;/]+/).filter(Boolean).map(Number);
      if (n.some((x) => !Number.isInteger(x) || x < 1 || x > 100000)) return setErr(t("Stückzahl bitte als ganze Zahl von 1 bis 100000.", "Quantity must be a whole number from 1 to 100000."));
      out.quantities = n;
    }
    if (fields.includes("dims")) {
      const n = Object.fromEntries(keys.map(([k]) => [k, Number((dims[k] ?? "").replace(",", "."))]));
      if (Object.values(n).some((x) => !(x > 0 && x < 5000))) return setErr(t("Bitte alle Maße in Millimetern angeben.", "Please give all dimensions in millimetres."));
      out.dims = n;
    }
    for (const f of fields) if (out[f] === undefined || out[f] === "") return setErr(t("Bitte alle Punkte beantworten.", "Please answer every point."));
    send(out);
  };
  return (
    <form onSubmit={submit} className="card p-4">
      <h3 className="title-2 flex items-center gap-2"><WarningCircle weight="fill" className="text-warn" />{t("Der Agent fragt nach", "The agent asks")}</h3>
      <div className="mt-3 flex flex-col gap-4">
        {fields.map((f) => (
          <fieldset key={f}>
            <legend className="body-5 mb-2">{issues.filter((i) => i.field === f).map((i) => <span key={i.code} className="block">{lang === "de" ? i.de : i.en}</span>)}</legend>
            {f === "quantities" && <input className="field" inputMode="numeric" aria-label={t("Stückzahl", "Quantity")} placeholder="50, 100" value={a.quantities ?? ""} onChange={(e) => setA({ ...a, quantities: e.target.value })} />}
            {f === "material" && <><div className="mb-2 flex flex-wrap gap-2">{issues.filter((i) => i.field === f).flatMap((i) => i.options).map((o) => <button type="button" key={o} aria-pressed={a.material === o} onClick={() => setA({ ...a, material: o })} className={`btn-ghost btn-sm ${a.material === o ? "bg-ember text-black hover:bg-ember" : ""}`}>{o}</button>)}</div><select className="field" aria-label={t("Werkstoff", "Material")} value={a.material ?? ""} onChange={(e) => setA({ ...a, material: e.target.value })}><option value="">{t("Werkstoff wählen", "Choose a material")}</option>{meta?.materials.map((m) => <option key={m}>{m}</option>)}</select></>}
            {(f === "part_type" || f === "dims") && (f === "dims" || !fields.includes("dims")) && <div className="mb-2 flex gap-2">{[["turned", t("Drehteil", "Turned")], ["milled", t("Frästeil", "Milled")]].map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setA({ ...a, part_type: k }); }} className={`btn-ghost btn-sm ${kind === k ? "bg-s4 text-ember" : ""}`}>{l}</button>)}</div>}
            {f === "dims" && <div className="grid grid-cols-3 gap-2">{keys.map(([k, l]) => <label key={k} className="caption-4 text-mute">{l}<input className="field mt-1" inputMode="decimal" value={dims[k] ?? ""} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} /></label>)}</div>}
            {f === "part_type" && fields.includes("dims") && <AutoSet value={kind} set={() => a.part_type !== kind && setA({ ...a, part_type: kind })} />}
            {f === "drawing_no" && <div className="flex flex-wrap gap-2">{issues.filter((i) => i.field === f).flatMap((i) => i.options).map((o) => <button type="button" key={o} aria-pressed={a.drawing_no === o} onClick={() => setA({ ...a, drawing_no: o })} className={`btn-ghost btn-sm ${a.drawing_no === o ? "bg-ember text-black hover:bg-ember" : ""}`}>{t(`Anhang ${o} ist richtig`, `Attachment ${o} is right`)}</button>)}</div>}
          </fieldset>
        ))}
      </div>
      {err && <p role="alert" className="body-6 mt-3 text-bad">{err}</p>}
      <button className="btn-primary mt-4 w-full">{t("Antwort übernehmen", "Apply the answer")}</button>
      <details className="mt-4"><summary className="title-4 cursor-pointer text-mute hover:text-ink">{t("Fertige Rückfrage an den Kunden", "Ready question to the customer")}</summary><p className="body-6 mt-2 whitespace-pre-wrap rounded-lg bg-void p-3 text-mute">{q.result.question}</p><button type="button" className="btn-ghost btn-sm mt-2" onClick={() => navigator.clipboard?.writeText(q.result.question ?? "").then(() => setCopied(true)).catch(() => setErr(t("Kopieren nicht erlaubt.", "Copying is not allowed.")))}>{copied ? t("Kopiert", "Copied") : t("Text kopieren", "Copy the text")}</button></details>
    </form>
  );
}
function AutoSet({ value, set }: { value: string; set: () => void }) {
  useEffect(() => { set(); }, [value]); // eslint-disable-line
  return null;
}

function Price({ q, send }: { q: Full; send: (b: unknown) => void }) {
  const { t, lang } = useLang();
  const p = q.result.price!;
  const [i, setI] = useState(0);
  const [m, setM] = useState(Math.round(p.margin * 100));
  const [note, setNote] = useState("");
  const tier = p.tiers[Math.min(i, p.tiers.length - 1)];
  const open = q.status === "awaiting_approval";
  const max = Math.max(...tier.lines.map((l) => l.amount), 0.01);
  return (
    <>
      <section className="card p-4">
        <div className="flex items-start justify-between gap-4">
          <div><p className="caption-5 text-mute">{t("Stückpreis netto", "Net unit price")}</p><motion.p key={tier.unit_price} className="heading-3 font-mono" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>{eur(tier.unit_price, lang)}</motion.p><p className="body-6 text-mute">{t("Gesamt", "Total")} {eur(tier.total, lang)}</p></div>
          {q.status === "approved" && <span className="caption-4 rounded-md bg-ok px-2 py-1 font-mono text-black">{q.quote_no}</span>}
        </div>
        {p.tiers.length > 1 && <div className="mt-3 flex flex-wrap gap-2">{p.tiers.map((x, j) => <button key={x.quantity} aria-pressed={i === j} onClick={() => setI(j)} className={`btn-ghost btn-sm ${i === j ? "bg-s4 text-ember" : ""}`}>{x.quantity} {t("Stück", "pcs")}</button>)}</div>}
        <ul className="mt-4 flex flex-col gap-3">
          {tier.lines.map((l, j) => (
            <li key={l.key}>
              <div className="body-6 flex justify-between gap-4"><span>{lang === "de" ? l.de : l.en}</span><span className="font-mono">{eur(l.amount, lang)}</span></div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-s4"><motion.div className={`h-full w-full origin-left rounded-full ${l.key === "margin" ? "bg-ok" : "bg-ember"}`} initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0, l.amount) / max }} transition={{ duration: 0.8, delay: j * 0.06, ease: EASE }} /></div>
              <p className="caption-5 mt-1 break-words font-mono text-mute">{l.formula}</p>
            </li>
          ))}
        </ul>
        <dl className="caption-5 mt-4 grid grid-cols-2 gap-2 text-mute">
          <div><dt>{t("Maschine", "Machine")}</dt><dd className="title-4 text-ink">{p.machine}</dd></div><div><dt>{t("Rohteil", "Stock")}</dt><dd className="title-4 text-ink">{p.stock}</dd></div>
          <div><dt>{t("Lieferzeit", "Lead time")}</dt><dd className="title-4 text-ink">{p.lead_time_days} {t("Arbeitstage", "working days")}</dd></div><div><dt>{t("Kunde", "Customer")}</dt><dd className="title-4 text-ink">{q.result.customer?.known ? q.result.customer.name : t("Neukunde", "New customer")}</dd></div>
        </dl>
        {q.status === "approved" && <a className="btn-primary mt-4 w-full" href={`/api/inquiries/${q.id}/quote.pdf`} target="_blank" rel="noreferrer"><FilePdf weight="bold" />{t("Angebot als PDF öffnen", "Open the quote PDF")}</a>}
        {open && (
          <div className="mt-4 rounded-lg bg-s3 p-3">
            <label className="body-5 flex justify-between">{t("Marge", "Margin")}<span className="font-mono">{m} %</span></label>
            <input type="range" min={0} max={60} value={m} onChange={(e) => setM(+e.target.value)} className="mt-2 w-full accent-[#ff6b2c]" aria-label={t("Marge in Prozent", "Margin in percent")} />
            {m !== Math.round(p.margin * 100) ? <button className="btn-ghost mt-2 w-full" onClick={() => send({ action: "reprice", margin: m / 100 })}><ArrowsClockwise />{t("Neu kalkulieren", "Recalculate")}</button> : (
              <><input className="field mt-2" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Hinweis für den Kunden, optional", "Note for the customer, optional")} aria-label={t("Hinweis", "Note")} />
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-2"><button className="btn-primary" onClick={() => send({ action: "approve", note })}><CheckCircle weight="bold" />{t("Freigeben", "Approve")}</button><button className="btn-ghost" onClick={() => send({ action: "reject", note })}>{t("Verwerfen", "Reject")}</button></div></>
            )}
          </div>
        )}
      </section>
      {!!q.result.similar?.length && (
        <section className="card p-4">
          <h3 className="title-2">{t("Ähnliche alte Angebote", "Similar past quotes")}</h3>
          <ul className="mt-3 flex flex-col gap-2">{q.result.similar.map((x) => <li key={x.number} className="body-6 flex items-center justify-between gap-3 rounded-lg bg-s3 p-2"><span className="min-w-0"><span className="title-4 block truncate">{x.title}, {x.material}</span><span className="caption-5 text-mute">{x.quantity} {t("Stück", "pcs")}, {{ won: t("gewonnen", "won"), lost: t("verloren", "lost"), open: t("offen", "open") }[x.outcome] ?? x.outcome}, {pct(x.similarity, lang)} {t("ähnlich", "similar")}</span></span><span className="font-mono">{eur(x.unit_price, lang)}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}
