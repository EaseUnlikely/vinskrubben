// Datamodellen för indexet. Ren modul utan DOM.
import { filtyp, arGiltigSokvag, sokvagsnyckel, arSkrapfil, arHeic } from "./sokvag.js";
import { normaliseraInkop } from "./inkop.js";

// 2: kategorierna ol och ovrigdryck. Äldre appar känner inte till dem och skulle flytta posterna till Kunskap,
// så de vägrar läsa indexet och ber om uppdatering.
export const VERSION = 2;
export const KATEGORIER = {
  mat: { namn: "Mat", under: ["Kött", "Fisk och skaldjur", "Pasta och pizza", "Sallad", "Sås och tillbehör", "Sous vide", "Övrigt"] },
  baka: { namn: "Baka", under: ["Bröd", "Kakor och bullar", "Efterrätter"] },
  vin: { namn: "Vin", grupp: "dryck", under: ["Rött", "Vitt", "Rosé", "Mousserande", "Dessertvin", "Starkvin", "Bag-in-box", "Alkoholfritt", "Övrigt"] },
  ol: { namn: "Öl", grupp: "dryck", under: ["Ljus lager", "Mörk lager", "Pale ale", "IPA", "Veteöl", "Stout och porter", "Belgisk öl", "Suröl", "Julöl", "Alkoholfri", "Övrigt"] },
  drinkar: { namn: "Drinkar", grupp: "dryck", under: ["Drinkar", "Bål", "Glögg", "Shots", "Alkoholfria", "Övrigt"] },
  whisky: { namn: "Whisky", grupp: "dryck", under: ["Flaskor", "Provningar"] },
  ovrigdryck: { namn: "Övrig dryck", kort: "Övrigt", grupp: "dryck", under: ["Cider", "Sprit", "Likör", "Kaffe", "Te", "Saft och läsk", "Övrigt"] },
  kunskap: { namn: "Kunskap", under: ["Munskänkarna", "Temperaturer", "Vinrum", "Övrigt"] },
};
/** Överrubrikerna. En grupp har en eller flera kategorier. */
export const GRUPPER = Object.entries(KATEGORIER).reduce((ut, [k, v]) => {
  const g = v.grupp ?? k;
  (ut[g] ??= { namn: v.grupp ? "Dryck" : v.namn, kategorier: [] }).kategorier.push(k);
  return ut;
}, {});
export const gruppFor = (kategori) => (Object.hasOwn(KATEGORIER, kategori) ? KATEGORIER[kategori].grupp ?? kategori : "");
/** ["Dryck", "Vin"] för vin, ["Mat"] för mat. */
export const kategorivag = (k) => (KATEGORIER[k].grupp ? [GRUPPER[KATEGORIER[k].grupp].namn, KATEGORIER[k].kort ?? KATEGORIER[k].namn] : [KATEGORIER[k].namn]);
export const VINFALT = ["producer", "country", "region", "grapes", "vintage", "price", "articleNo"];

export const harVinfalt = (kategori) => ["vin", "ol", "whisky"].includes(kategori);
export const tomtVin = () => Object.fromEntries(VINFALT.map((f) => [f, ""]));
export const tomtIndex = (nu = new Date().toISOString()) => ({ version: VERSION, updatedAt: nu, people: [], ignored: [], shopping: [], items: [] });
export const arTomt = (index) => !index?.items?.length;

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const strangar = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
const unika = (v) => [...new Set(v)];

export function normaliseraPost(p) {
  const post = {
    ...p,
    id: str(p.id), title: str(p.title).trim() || "Utan titel",
    category: Object.hasOwn(KATEGORIER, str(p.category)) ? p.category : "kunskap",
    subcategory: str(p.subcategory),
    tags: unika(strangar(p.tags).map((t) => t.trim())),
    text: str(p.text), note: str(p.note), links: strangar(p.links),
    files: (Array.isArray(p.files) ? p.files : []).filter((f) => f && typeof f.path === "string")
      .map((f) => ({ ...f, type: f.type || filtyp(f.path), duplicates: strangar(f.duplicates) })),
    cover: typeof p.cover === "string" && p.cover ? p.cover : null,
    ratings: Object.fromEntries(Object.entries(p.ratings && typeof p.ratings === "object" ? p.ratings : {})
      .filter(([, v]) => Number.isInteger(v) && v >= 1 && v <= 5)),
    favorite: p.favorite === true, wantToTry: p.wantToTry === true,
    needsReview: p.needsReview === true, deleted: p.deleted === true,
    createdAt: str(p.createdAt), updatedAt: str(p.updatedAt),
  };
  if (p.wine && typeof p.wine === "object") {
    post.wine = { ...p.wine };
    for (const f of VINFALT) post.wine[f] = str(p.wine[f]);
  } else if (harVinfalt(post.category)) post.wine = tomtVin();
  else delete post.wine;
  return post;
}

/** Samma post ger alltid samma id, så att den inte dubbleras vid nästa läsning. */
function reservId(p) {
  let n = 5381;
  for (const c of JSON.stringify(p)) n = (Math.imul(n, 33) ^ c.codePointAt(0)) >>> 0;
  return `utan-id-${n.toString(36)}`;
}

/** Kontrollerar och kompletterar ett inläst index. Kastar hellre än att tolka en trasig fil som tom. */
export function normaliseraIndex(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.items)) {
    throw new Error("Indexfilen har fel format.");
  }
  if (Number(data.version) > VERSION) throw new Error("Indexfilen är gjord för en nyare version av appen. Ladda om appen.");
  const sedda = new Map();
  for (const p of data.items) {
    if (!p || typeof p !== "object") continue;
    const post = normaliseraPost(p.id ? p : { ...p, id: reservId(p) });
    const forra = sedda.get(post.id);
    if (!forra || post.updatedAt > forra.updatedAt) sedda.set(post.id, post);
  }
  return {
    ...data, version: VERSION, updatedAt: str(data.updatedAt),
    people: unika(strangar(data.people).map((n) => n.trim())),
    ignored: unika(strangar(data.ignored)), shopping: normaliseraInkop(data.shopping), items: [...sedda.values()],
  };
}

/** Bygger en komplett post av formulärets fält. */
export function skapaPost(falt, { id, nu = new Date().toISOString() } = {}) {
  return normaliseraPost({ ...falt, id, createdAt: falt.createdAt || nu, updatedAt: nu, deleted: false });
}

/** Ny tidsstämpel som alltid är senare än den förra, även om klockan går fel. */
export function nyTid(forra, nu = Date.now()) {
  const f = Date.parse(forra) || 0;
  return new Date(Math.max(nu, f + 1)).toISOString();
}

/** Ger en säker http(s)-adress eller null. */
export function sakerLank(lank) {
  const s = str(lank).trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch { return null; }
}

/** Hittar alla webbadresser i en text. "www.exempel.se" tolkas som https. */
export function hittaLankar(text) {
  const ut = [];
  for (const m of str(text).matchAll(/(?:https?:\/\/|www\.)[^\s<>"'`]+/gi)) {
    let s = m[0].replace(/[.,;:!?\]}]+$/, "");
    if (s.endsWith(")") && !s.includes("(")) s = s.slice(0, -1);
    const lank = sakerLank(/^www\./i.test(s) ? `https://${s}` : s);
    if (lank && !ut.includes(lank)) ut.push(lank);
  }
  return ut;
}

export const delaTaggar = (s) => {
  const ut = new Map();
  for (const t of str(s).split(/[,;\n]/).map((x) => x.trim().replace(/^#/, ""))) if (t && !ut.has(t.toLowerCase())) ut.set(t.toLowerCase(), t);
  return [...ut.values()];
};

export function snittbetyg(post) {
  const v = Object.values(post.ratings ?? {});
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}

/** Sökvägen till den fil som bäst kan visas som miniatyr, eller null. */
export function miniatyrfil(post) {
  if (post.cover) return post.cover;
  const f = post.files ?? [];
  return (f.find((x) => x.type === "image" && !arHeic(x.path)) ?? f.find((x) => x.type === "image")
    ?? f.find((x) => x.type === "pdf"))?.path ?? null;
}

/** Filer som finns i mappen men varken hör till en post (även borttagna) eller är dolda. */
export function hittaInkorg(index, sokvagar, ovrigaKanda = []) {
  const kanda = new Set([...index.ignored, ...ovrigaKanda].map(sokvagsnyckel));
  for (const p of index.items) {
    if (p.cover) kanda.add(sokvagsnyckel(p.cover));
    for (const f of p.files) {
      kanda.add(sokvagsnyckel(f.path));
      for (const d of f.duplicates) kanda.add(sokvagsnyckel(d));
    }
  }
  return sokvagar.filter((s) => arGiltigSokvag(s) && !/^_app\//i.test(s) && !arSkrapfil(s) && !kanda.has(sokvagsnyckel(s)))
    .sort((a, b) => a.localeCompare(b, "sv"));
}
