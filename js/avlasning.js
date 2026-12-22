// Avläsning av bilder (Tesseract) och PDF (pdf.js) i telefonen. Inget skickas iväg.
import { arHeic, filtyp } from "./ren/sokvag.js";
import { arTextskrap, arStatusrad, stadaText } from "./ren/forslag.js";

const vendor = (s) => new URL(`vendor/${s}`, document.baseURI).href;
const MAX_SIDA = 2200, MAX_PIXLAR = 4_000_000, OCR_SIDOR = 3, TEXT_SIDOR = 40;
export class Avbruten extends Error { constructor() { super("Avläsningen hoppades över."); this.name = "Avbruten"; } }
export class KanInteLasas extends Error { constructor(m) { super(m); this.name = "KanInteLasas"; } }

/* ---------- Tesseract ---------- */
let arbetare = null, vilotid = 0, framsteg = () => {};
async function hamtaArbetare() {
  clearTimeout(vilotid);
  arbetare ??= (async () => {
    const { default: T } = await import(vendor("tesseract/tesseract.esm.min.js"));
    const w = await T.createWorker(["swe", "eng"], 1, {
      workerPath: vendor("tesseract/worker.min.js"), corePath: vendor("tesseract-core"), langPath: vendor("tessdata"),
      workerBlobURL: false, cacheMethod: "none", errorHandler: () => {},
      logger: (m) => framsteg(m.status === "recognizing text" ? m.progress : 0),
    });
    await w.setParameters({ tessedit_pageseg_mode: "3", user_defined_dpi: "300" });
    return w;
  })();
  try { return await arbetare; } catch { arbetare = null; throw new KanInteLasas("Textavläsningen kunde inte starta. Spara ändå, eller försök igen med nät."); }
}
async function stoppaArbetare() {
  const w = arbetare;
  arbetare = null;
  try { await (await w)?.terminate(); } catch { /* redan stoppad */ }
}
const vila = () => { clearTimeout(vilotid); vilotid = setTimeout(stoppaArbetare, 60000); };

/* ---------- Bilder ---------- */
/** Avkodar en bild med rätt rotation enligt EXIF. */
async function avkoda(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch { /* prova img */ }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

function rityta(bredd, hojd) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bredd)); c.height = Math.max(1, Math.round(hojd)); return c; }
const tillBlob = (c, typ = "image/png", kvalitet) => new Promise((klar, fel) => c.toBlob((b) => (b ? klar(b) : fel(new Error("Bilden kunde inte omvandlas."))), typ, kvalitet));

/**
 * Skalar till lagom storlek och ger tre varianter att läsa av:
 * "gra" (hela bilden i gråskala), "mork" (mörk text mot sin omgivning) och "ljus" (ljus text, till exempel ovanpå video).
 * De två sista jämför varje bildpunkt med medelvärdet runt omkring. Originalet rörs inte.
 */
async function forbered(blob) {
  let bild;
  try { bild = await avkoda(blob); } catch { throw new KanInteLasas("Webbläsaren kan inte läsa det här bildformatet. Filen går att spara ändå."); }
  const b = bild.width || bild.naturalWidth, ho = bild.height || bild.naturalHeight;
  // Rullande skärmdumpar är mycket långa: krymp dem efter antal bildpunkter, inte efter längden, annars blir texten oläslig.
  const lang = Math.max(b, ho) / Math.min(b, ho) > 2.6;
  let skala = lang ? Math.min(1.6, Math.sqrt(6_000_000 / (b * ho))) : Math.min(1.6, MAX_SIDA / Math.max(b, ho), Math.sqrt(MAX_PIXLAR / (b * ho)));
  if (Math.max(b, ho) < 1000) skala = Math.min(2, 1400 / Math.max(b, ho)); // små bilder läses bättre förstorade
  const c = rityta(b * skala, ho * skala), B = c.width, H = c.height;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff";
  x.fillRect(0, 0, B, H);
  x.imageSmoothingQuality = "high";
  x.drawImage(bild, 0, 0, B, H);
  bild.close?.();
  const d = x.getImageData(0, 0, B, H), p = d.data, g = new Uint8Array(B * H);
  let ljus = 0;
  for (let i = 0; i < g.length; i++) { g[i] = (p[4 * i] * 77 + p[4 * i + 1] * 150 + p[4 * i + 2] * 29) >> 8; ljus += g[i]; }
  const morkBild = ljus / g.length < 100; // mörkt läge: vänd
  const rita = (varde) => {
    for (let i = 0; i < g.length; i++) { p[4 * i] = p[4 * i + 1] = p[4 * i + 2] = varde(i); p[4 * i + 3] = 255; }
    x.putImageData(d, 0, 0);
    return tillBlob(c);
  };
  let medel = null;
  const omgivning = () => {
    if (medel) return medel;
    const S = new Float64Array((B + 1) * (H + 1)), R = Math.max(8, Math.round(B / 28));
    medel = new Uint8Array(B * H);
    for (let y = 0; y < H; y++) { let r = 0; for (let k = 0; k < B; k++) { r += g[y * B + k]; S[(y + 1) * (B + 1) + k + 1] = S[y * (B + 1) + k + 1] + r; } }
    for (let y = 0; y < H; y++) {
      const o = Math.max(0, y - R) * (B + 1), n = Math.min(H, y + R + 1), nr = n * (B + 1), hojd = n - Math.max(0, y - R);
      for (let k = 0; k < B; k++) { const v = Math.max(0, k - R), h = Math.min(B, k + R + 1); medel[y * B + k] = (S[nr + h] - S[o + h] - S[nr + v] + S[o + v]) / (hojd * (h - v)); }
    }
    return medel;
  };
  return {
    gra: () => rita((i) => (morkBild ? 255 - g[i] : g[i])),
    mork: () => { const m = omgivning(); return rita((i) => (g[i] < m[i] - 22 ? 0 : 255)); },
    ljus: () => { const m = omgivning(); return rita((i) => (g[i] > m[i] + 28 && g[i] > 165 ? 0 : 255)); },
    stang: () => { c.width = c.height = 0; medel = null; },
  };
}

/** Rader ur ett svar, och ett mått på hur mycket säker text det innehåller. */
function tolka(data) {
  const rader = [];
  let poang = 0, tecken = 0;
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) {
    for (const l of p.lines) {
      for (const o of l.words ?? []) {
        const n = (o.text.match(/[\p{L}\d]/gu) ?? []).length;
        if (n > 1) { tecken += n; if (o.confidence >= 70) poang += n; }
      }
      const t = l.text.trim();
      // Rader med mycket låg säkerhet är nästan alltid brus från bilden.
      if (t && l.confidence >= 30) rader.push({ text: t, hojd: l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0, sakerhet: l.confidence });
    }
    if (rader.length) rader.at(-1).slut = true;
  }
  return { rader, sakerhet: data.confidence ?? 0, poang: poang - (tecken - poang) * 0.5 };
}

async function ocr(blob, vidFramsteg, signal) {
  const kasta = () => { if (signal?.aborted) throw new Avbruten(); };
  const bild = await forbered(blob);
  let avbryt;
  const stopp = new Promise((_, fel) => { avbryt = () => { stoppaArbetare(); fel(new Avbruten()); }; signal?.addEventListener("abort", avbryt); });
  stopp.catch(() => {});
  try {
    kasta();
    const w = await Promise.race([hamtaArbetare(), stopp]);
    let bast = null;
    const satt = ["gra", "mork", "ljus"];
    for (const [nr, s] of satt.entries()) {
      framsteg = (f) => vidFramsteg((nr + f) / satt.length);
      const underlag = await bild[s]();
      kasta();
      const { data } = await Promise.race([w.recognize(underlag, {}, { text: true, blocks: true }), stopp]);
      const svar = tolka(data);
      if (!bast || svar.poang > bast.poang) bast = svar;
    }
    const { rader, sakerhet } = bast;
    while (rader.length && arStatusrad(rader[0].text)) rader.shift(); // mobilens klocka och batteri
    return { text: stadaText(rader.map((r) => r.text + (r.slut ? "\n" : "")).join("\n")), rader, sakerhet };
  } finally {
    signal?.removeEventListener("abort", avbryt);
    bild.stang();
    framsteg = () => {};
    vila();
  }
}
/* ---------- PDF ---------- */
let pdfjs = null;
async function oppnaPdf(blob) {
  pdfjs ??= import(vendor("pdfjs/pdf.min.mjs")).then((m) => { m.GlobalWorkerOptions.workerSrc = vendor("pdfjs/pdf.worker.min.mjs"); return m; });
  let lib;
  try { lib = await pdfjs; } catch { pdfjs = null; throw new KanInteLasas("PDF-läsaren kunde inte laddas. Försök igen med nät."); }
  const uppgift = lib.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0,
    standardFontDataUrl: vendor("pdfjs/standard_fonts/"), wasmUrl: vendor("pdfjs/wasm/"), iccUrl: vendor("pdfjs/iccs/"),
  });
  try { return { dok: await uppgift.promise, stang: () => uppgift.destroy() }; } catch (e) {
    uppgift.destroy();
    throw new KanInteLasas(e?.name === "PasswordException" ? "PDF-filen är låst med lösenord." : "PDF-filen går inte att läsa.");
  }
}

/** intent "print" ritar utan requestAnimationFrame, så att avläsningen går vidare även när appen ligger i bakgrunden. */
async function ritaSida(dok, nr, bredd, intent = "display") {
  const sida = await dok.getPage(nr);
  const bas = sida.getViewport({ scale: 1 });
  const vy = sida.getViewport({ scale: Math.min(bredd / bas.width, Math.sqrt(MAX_PIXLAR / (bas.width * bas.height))) });
  const c = rityta(vy.width, vy.height);
  await sida.render({ canvas: c, viewport: vy, intent }).promise;
  sida.cleanup();
  return c;
}

async function lasPdf(blob, vidFramsteg, signal) {
  const { dok, stang } = await oppnaPdf(blob);
  try {
    const rader = [];
    for (let n = 1; n <= Math.min(dok.numPages, TEXT_SIDOR); n++) {
      if (signal?.aborted) throw new Avbruten();
      const sida = await dok.getPage(n);
      const { items } = await sida.getTextContent();
      let rad = "", hojd = 0, y = null;
      const slut = () => { if (rad.trim()) rader.push({ text: rad.trim(), hojd }); rad = ""; hojd = 0; };
      for (const i of items) {
        if (i.str === undefined) continue;
        const nyY = i.transform[5];
        if (y !== null && i.str.trim() && Math.abs(nyY - y) > Math.max(2, (i.height || 8) * 0.5)) slut();
        if (i.str.trim()) { y = nyY; hojd = Math.max(hojd, i.height); }
        rad += i.str;
        if (i.hasEOL) { slut(); y = null; }
      }
      slut();
      sida.cleanup();
    }
    const text = stadaText(rader.map((r) => r.text).join("\n"));
    if (!arTextskrap(text)) return { text, rader, sakerhet: 100 };
    // Skannad PDF eller trasiga typsnitt: läs av de första sidorna som bilder.
    const sidor = Math.min(dok.numPages, OCR_SIDOR), delar = [];
    for (let n = 1; n <= sidor; n++) {
      if (signal?.aborted) throw new Avbruten();
      const c = await ritaSida(dok, n, 1700, "print");
      const b = await tillBlob(c);
      c.width = c.height = 0;
      delar.push(await ocr(b, (f) => vidFramsteg((n - 1 + f) / sidor), signal));
    }
    return { text: delar.map((d) => d.text).join("\n\n").trim(), rader: delar.flatMap((d) => d.rader), sakerhet: Math.min(...delar.map((d) => d.sakerhet)) };
  } finally { stang(); }
}

/** Ritar en PDF i ett element, sida för sida när de syns. Returnerar en städfunktion. */
export async function visaPdf(blob, behallare) {
  const { dok, stang } = await oppnaPdf(blob);
  const forsta = (await dok.getPage(1)).getViewport({ scale: 1 });
  let ko = Promise.resolve(), slut = false;
  const rita = (el) => { ko = ko.then(async () => {
    if (slut || el.firstChild) return;
    const c = await ritaSida(dok, Number(el.dataset.sida), Math.min(behallare.clientWidth, 1100) * Math.min(devicePixelRatio || 1, 2.5));
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", `Sida ${el.dataset.sida} av ${dok.numPages}`);
    if (!slut) el.replaceChildren(c);
  }).catch(() => {}); };
  const vakt = new IntersectionObserver((p) => { for (const x of p) { if (x.isIntersecting) rita(x.target); else x.target.replaceChildren(); } }, { root: behallare, rootMargin: "100% 0px" });
  for (let n = 1; n <= dok.numPages; n++) {
    const el = document.createElement("div");
    el.className = "pdfsida";
    el.dataset.sida = n;
    el.style.aspectRatio = `${forsta.width} / ${forsta.height}`;
    behallare.append(el);
    vakt.observe(el);
  }
  return () => { slut = true; vakt.disconnect(); stang(); };
}

/* ---------- Gemensamt ---------- */
async function lasTextfil(blob) {
  const b = await blob.slice(0, 2_000_000).arrayBuffer();
  let t;
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { t = new TextDecoder("windows-1252").decode(b); }
  return { text: stadaText(t), rader: null, sakerhet: 100 };
}

export const kanLasas = (namn, mime) => ["image", "pdf", "text"].includes(filtyp(namn, mime));

/**
 * Läser av en fil. Ger {text, rader, sakerhet}. Kastar Avbruten eller KanInteLasas.
 * @param {{namn: string, vidFramsteg?: (andel: number) => void, signal?: AbortSignal}} val
 */
export async function lasAv(blob, { namn, vidFramsteg = () => {}, signal } = {}) {
  const typ = filtyp(namn, blob.type);
  if (typ === "pdf") return lasPdf(blob, vidFramsteg, signal);
  if (typ === "text") return lasTextfil(blob);
  if (typ === "image") return ocr(arHeic(namn, blob.type) && !blob.type ? new Blob([blob], { type: "image/heic" }) : blob, vidFramsteg, signal);
  throw new KanInteLasas("Den här filtypen läses inte av, men filen går att spara.");
}
