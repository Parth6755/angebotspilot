"""Reads a technical drawing (vector PDF, scanned PDF or photo).

1. Words with positions: PDF text layer, otherwise RapidOCR on a deskewed image
2. Views: OpenCV keeps only thick outlines, so dimension lines and text disappear
3. Dimensions are assigned to a view by position and CHECKED against the drawn geometry"""
import io
import re
import threading
from dataclasses import dataclass

import cv2
import numpy as np
import pdfplumber
import pypdfium2 as pdfium

from .materials import find_material
from .models import Evidence, FieldValue, Issue

RENDER_PX = 2500  # long edge of the working image
MAX_PIXELS = 40_000_000


class DrawingError(ValueError):
    pass


@dataclass
class Word:
    text: str
    x0: float
    y0: float
    x1: float
    y1: float
    score: float = 1.0

    @property
    def cx(self):
        return (self.x0 + self.x1) / 2

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2


_ocr = None
_lock = threading.Lock()  # the OCR engine and pdfium are not thread safe


def _ocr_words(img: np.ndarray) -> list[Word]:
    global _ocr
    if _ocr is None:
        from rapidocr import RapidOCR

        _ocr = RapidOCR(params={"Global.log_level": "error"})
    res = _ocr(img)
    if res.boxes is None:
        return []
    h, w = img.shape[:2]
    out = []
    for box, text, score in zip(res.boxes, res.txts, res.scores, strict=True):
        xs, ys = [p[0] / w for p in box], [p[1] / h for p in box]
        out.append(Word(normalise_ocr(text), min(xs), min(ys), max(xs), max(ys), float(score)))
    return out


def normalise_ocr(t: str) -> str:
    t = t.strip().replace("φ", "Ø").replace("Φ", "Ø").replace("ø", "Ø").replace("中", "Ø").replace("×", "x").replace("，", ",")
    t = re.sub(r"(?<![\d,.])[0OQ@](?=\d{1,3}(?:[,.]\d+)?(?:\s*[a-zA-Z]{1,2}\d{1,2})?$)", "Ø", t)  # 042 h7 -> Ø42 h7
    return t


def _deskew(img: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    lines = cv2.HoughLinesP(cv2.Canny(gray, 60, 160), 1, np.pi / 1800, 260, minLineLength=img.shape[1] // 3, maxLineGap=25)
    if lines is None:
        return img
    ang = [np.degrees(np.arctan2(y2 - y1, x2 - x1)) for x1, y1, x2, y2 in np.asarray(lines).reshape(-1, 4)]
    ang = [a for a in ang if abs(a) < 8]
    if not ang or abs(np.median(ang)) < 0.1:
        return img
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), float(np.median(ang)), 1)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def load(data: bytes) -> tuple[np.ndarray, list[Word], str, int]:
    """Return RGB image, words (normalised coordinates), method, page count."""
    with _lock:
        pages = 1
        words: list[Word] = []
        if data[:5] == b"%PDF-":
            try:
                doc = pdfium.PdfDocument(data)
                pages = len(doc)
                pw, ph = doc[0].get_size()
                img = np.ascontiguousarray(
                    doc[0].render(scale=RENDER_PX / max(pw, ph), rev_byteorder=True).to_numpy()[:, :, :3])
                with pdfplumber.open(io.BytesIO(data)) as pdf:
                    for w in pdf.pages[0].extract_words(keep_blank_chars=True, x_tolerance=2, y_tolerance=2):
                        words.append(Word(w["text"].strip().replace("×", "x"), w["x0"] / pw, w["top"] / ph, w["x1"] / pw,
                                          w["bottom"] / ph))
            except Exception as e:
                raise DrawingError(f"PDF not readable: {type(e).__name__}") from e
        else:
            from PIL import Image, ImageOps

            try:
                im = Image.open(io.BytesIO(data))
                if im.width * im.height > MAX_PIXELS:
                    raise DrawingError("image too large")
                img = np.array(ImageOps.exif_transpose(im).convert("RGB"))
            except DrawingError:
                raise
            except Exception as e:
                raise DrawingError("file is neither a PDF nor an image") from e
            k = RENDER_PX / max(img.shape[:2])
            img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC if k > 1 else cv2.INTER_AREA)
        if len(words) >= 4:
            return img, words, "text", pages
        img = _deskew(img)
        return img, _ocr_words(img), "ocr", pages


def preview_png(img: np.ndarray) -> bytes:
    small = cv2.resize(img, None, fx=1600 / max(img.shape[:2]), fy=1600 / max(img.shape[:2]), interpolation=cv2.INTER_AREA)
    return cv2.imencode(".png", cv2.cvtColor(small, cv2.COLOR_RGB2BGR))[1].tobytes()


def find_views(img: np.ndarray) -> list[tuple[float, float, float, float]]:
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    ink = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    h, w = ink.shape
    for k in (4, 3):
        thick = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((k, k), np.uint8))
        thick = cv2.dilate(thick, np.ones((9, 9), np.uint8))
        n, _, st, _ = cv2.connectedComponentsWithStats(thick)
        boxes = [(x / w, y / h, (x + bw) / w, (y + bh) / h) for x, y, bw, bh, _ in st[1:n]
                 if bw > 0.012 * w and bh > 0.03 * h and not (bw > 0.85 * w and bh > 0.8 * h)]
        # title block and text live in the lower right corner
        boxes = [b for b in boxes if not (b[1] > 0.8 and b[0] > 0.4)]
        boxes = [b for b in boxes if not any(o is not b and o[0] <= b[0] and o[1] <= b[1] and o[2] >= b[2] and o[3] >= b[3]
                                             for o in boxes)]
        boxes = [b for b in boxes if (b[2] - b[0]) * (b[3] - b[1]) > 0.004]
        if boxes:
            return sorted(boxes, key=lambda b: -(b[2] - b[0]) * (b[3] - b[1]))[:4]
    return []


NUM = r"\d{1,4}(?:[.,]\d{1,3})?"
DIA = re.compile(rf"^(?:(\d{{1,2}})\s*[xX]\s*)?Ø\s*({NUM})\s*([a-zA-Z]{{1,2}}\d{{1,2}})?(?:\s*±\s*{NUM})?$")
THREAD = re.compile(r"^(?:(\d{1,2})\s*[xX]\s*)?M\s?(\d{1,2})(?:\s*[xX]\s*[\d.,]+)?$")
LIN = re.compile(rf"^({NUM})(?:\s*±\s*{NUM})?$")
LABELS = {"benennung": "title", "title": "title", "zeichnungsnr": "drawing_no", "zeichnungsnummer": "drawing_no",
          "drawingno": "drawing_no", "werkstoff": "material", "material": "material",
          "allgemeintoleranz": "general", "allgemeintoleranzen": "general", "tolerance": "general",
          "oberfläche": "ra", "oberflache": "ra", "surface": "ra", "maßstab": "scale", "mabstab": "scale"}


def _f(s: str) -> float:
    return float(s.replace(",", "."))


def _ev(*ws: Word) -> list[Evidence]:
    return [Evidence(source="drawing", text=w.text, box=[round(v, 4) for v in (w.x0, w.y0, w.x1, w.y1)]) for w in ws]


def _title_block(words: list[Word]) -> dict[str, Word]:
    out, labels = {}, []
    for w in words:
        key = LABELS.get(re.sub(r"[^a-zäöüß]", "", w.text.lower()))
        if key:
            labels.append((key, w))
    label_ids = {id(w) for _, w in labels}
    for key, lab in labels:
        below = [w for w in words if id(w) not in label_ids and 0 < w.cy - lab.cy < 0.06 and abs(w.x0 - lab.x0) < 0.03]
        if below:
            out[key] = min(below, key=lambda w: w.cy)
    return out


def read(data: bytes) -> dict:
    img, words, method, pages = load(data)
    aspect = img.shape[1] / img.shape[0]
    fields: dict[str, FieldValue] = {}
    issues: list[Issue] = []
    tb = _title_block(words)
    used = {id(w) for w in tb.values()}

    def put(key, value, *ws, conf=None):
        fields[key] = FieldValue(value=value, confidence=round(conf or min([w.score for w in ws] or [1.0]), 3), evidence=_ev(*ws))

    for key in ("title", "drawing_no"):
        if key in tb:
            put(key, tb[key].text, tb[key])
    if "material" in tb:
        m = find_material(tb["material"].text)
        if m:
            put("material", m[0], tb["material"])
        elif re.search(r"\w{2}", tb["material"].text):
            put("material_unknown", tb["material"].text, tb["material"])
    for w in words:
        g = re.search(r"2768\s*[-–]?\s*([fmcv])\s?([HKL])?\b", w.text)
        if g and "general_tolerance" not in fields:
            put("general_tolerance", g.group(1), w)
        r = re.search(r"\bR[aA]\s*(\d{1,2}(?:[.,]\d+)?)", w.text)
        if r and "ra" not in fields:
            put("ra", _f(r.group(1)), w)

    dias, threads, lins, grades = [], [], [], []
    for w in words:
        if id(w) in used:
            continue
        t = w.text.strip()
        if m := DIA.match(t):
            dias.append((w, int(m.group(1) or 0), _f(m.group(2)), m.group(3)))
            if m.group(3):
                grades.append((w, int(re.sub(r"\D", "", m.group(3)))))
        elif m := THREAD.match(t):
            threads.append((w, int(m.group(1) or 1)))
        elif (m := LIN.match(t)) and _f(m.group(1)) > 0:
            lins.append((w, _f(m.group(1))))
    if grades:
        put("it_grades", sorted({g for _, g in grades}), *[w for w, _ in grades])
    if threads:
        put("threads", sum(n for _, n in threads), *[w for w, _ in threads])
    holes = [d for d in dias if d[1]]
    if holes:
        put("holes", sum(n for _, n, _, _ in holes), *[d[0] for d in holes])
    outer = [d for d in dias if not d[1]]

    views = find_views(img)
    if views:
        v = views[0]
        below = [(w, n) for w, n in lins if v[0] - 0.01 < w.cx < v[2] + 0.01 and v[3] < w.cy < v[3] + 0.2 and w.cy < 0.87]
        left = [(w, n) for w, n in lins if w.cx < v[0] and v[0] - w.cx < 0.14 and v[1] < w.cy < v[3]]
        top = [d for d in outer if v[0] - 0.01 < d[0].cx < v[2] + 0.01 and v[1] - 0.15 < d[0].cy < v[1] + 0.01]
        vw, vh = (v[2] - v[0]) * aspect, v[3] - v[1]
        if top and below and not left:
            lw, length = max(below, key=lambda t: t[1])
            big = max(top, key=lambda d: d[2])
            chain = sorted([b for b in below if b[0] is not lw], key=lambda t: t[0].cx)
            tops = sorted(top, key=lambda d: d[0].cx)
            dims = {"diameter": big[2], "length": length}
            if len(chain) > 1:
                total = sum(n for _, n in chain)
                if abs(total - length) > 0.11:
                    issues.append(Issue(code="chain_sum", field="dims", severity="block",
                                        de=f"Maßkette ergibt {total:g} mm, Gesamtmaß sagt {length:g} mm.",
                                        en=f"Dimension chain adds up to {total:g} mm, overall length says {length:g} mm."))
                elif len(chain) == len(tops):
                    dims["steps"] = [{"d": d[2], "l": n} for d, (_, n) in zip(tops, chain, strict=True)]
            put("part_type", "turned", big[0])
            put("dims", dims, *[d[0] for d in tops], lw, *[w for w, _ in chain])
            _check_ratio(vh / vw, big[2] / length, issues)
        elif below and left:
            lw, length = max(below, key=lambda t: t[1])
            bw, width = max(left, key=lambda t: t[1])
            dims, ws = {"length": length, "width": width}, [lw, bw]
            for v2 in views[1:]:
                if abs((v2[3] - v2[1]) - (v[3] - v[1])) > 0.04:
                    continue
                b2 = [(w, n) for w, n in lins if v2[0] - 0.03 < w.cx < v2[2] + 0.03 and v2[3] < w.cy < v2[3] + 0.12]
                if b2:
                    hw, height = max(b2, key=lambda t: t[1])
                    dims["height"] = height
                    ws.append(hw)
                    break
            put("part_type", "milled", lw)
            if "height" in dims:
                put("dims", dims, *ws)
            _check_ratio(vh / vw, width / length, issues)
    if method == "ocr":
        low = [k for k, f in fields.items() if f.confidence < 0.8 and k in ("dims", "material")]
        for k in low:
            issues.append(Issue(code="low_confidence", field=k, severity="block",
                                de="Scan schlecht lesbar, bitte Wert prüfen.", en="Scan hard to read, please check this value."))
    if pages > 1:
        issues.append(Issue(code="multi_page", field="file", severity="warn",
                            de=f"Nur Seite 1 von {pages} gelesen.", en=f"Only page 1 of {pages} was read."))
    return dict(fields=fields, issues=issues, method=method, words=len(words),
                views=[[round(float(x), 4) for x in b] for b in views], preview=preview_png(img),
                text="\n".join(w.text for w in words))


def _check_ratio(drawn: float, stated: float, issues: list[Issue]) -> None:
    """Compare the aspect ratio of the drawn outline with the stated dimensions."""
    if abs(drawn / stated - 1) > 0.15:
        issues.append(Issue(code="geometry_mismatch", field="dims", severity="block",
                            de="Maße passen nicht zur gezeichneten Geometrie.",
                            en="Stated dimensions do not match the drawn geometry."))
