// Sökning, filter och sortering. Ren modul utan DOM.
import { snittbetyg, VINFALT, gruppFor } from "./modell.js";

/** Gemener utan accenter: "Crème brûlée" → "creme brulee", "Glögg" → "glogg". */
export function vik(text) {
  return String(text ?? "").toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "")
    .replace(/ø/g, "o").replace(/æ/g, "ae").replace(/œ/g, "oe").replace(/ß/g, "ss").replace(/[’´`]/g, "'");
}

export const sokord = (fraga) => vik(fraga).split(/[\s,;]+/).filter(Boolean);

const minne = new WeakMap();
function falt(post) {
  let f = minne.get(post);
  if (!f) {
    f = {
      titel: vik(post.title),
      nara: vik([...(post.tags ?? []), post.subcategory, ...VINFALT.map((k) => post.wine?.[k])].filter(Boolean).join("\n")),
      note: vik(post.note), text: vik(post.text),
    };
    minne.set(post, f);
  }
  return f;
}

/** Förbereder sökningen i bakgrunden, så att första bokstaven inte hackar. */
export function varmUpp(poster, tidKvar = () => true) {
  for (const p of poster) if (!minne.has(p)) { if (!tidKvar()) return false; falt(p); }
  return true;
}

const iOrdborjan = (hela, ord) => {
  for (let i = hela.indexOf(ord); i >= 0; i = hela.indexOf(ord, i + 1)) if (i === 0 || !/[\p{L}\p{N}]/u.test(hela[i - 1])) return true;
  return false;
};

/** 0 = ingen träff. Alla ord måste finnas. Titelträffar väger alltid tyngre än träffar i andra fält. */
export function poang(post, ord) {
  const f = falt(post);
  let titel = 0, ovrigt = 0;
  for (const o of ord) {
    if (f.titel.includes(o)) titel += iOrdborjan(f.titel, o) ? 3 : 2;
    else if (f.nara.includes(o)) ovrigt += 5;
    else if (f.note.includes(o)) ovrigt += 3;
    else if (f.text.includes(o)) ovrigt += iOrdborjan(f.text, o) ? 2 : 1;
    else return 0;
  }
  const hel = ord.length && f.titel === ord.join(" ") ? 500 : ord.length && f.titel.startsWith(ord.join(" ")) ? 200 : 0;
  return titel * 1000 + hel + ovrigt || 1;
}

const namn = new Intl.Collator("sv", { sensitivity: "base", numeric: true });
export const SORTERINGAR = {
  nyast: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || "") || namn.compare(a.title, b.title),
  namn: (a, b) => namn.compare(a.title, b.title),
  betyg: (a, b) => snittbetyg(b) - snittbetyg(a) || namn.compare(a.title, b.title),
};

export const passarFilter = (p, f = {}) => !p.deleted
  && (!f.grupp || gruppFor(p.category) === f.grupp)
  && (!f.kategori || p.category === f.kategori)
  && (!f.underkategori || p.subcategory === f.underkategori)
  && (!f.tagg || (p.tags ?? []).some((t) => vik(t) === vik(f.tagg)))
  && (!f.favorit || p.favorite) && (!f.villProva || p.wantToTry) && (!f.kontroll || p.needsReview)
  && (!f.minBetyg || snittbetyg(p) >= f.minBetyg);

/** @param {{fraga?,grupp?,kategori?,underkategori?,tagg?,favorit?,villProva?,kontroll?,minBetyg?,sortering?}} val */
export function sokPoster(poster, val = {}) {
  const ord = sokord(val.fraga);
  const ordning = SORTERINGAR[val.sortering] ?? SORTERINGAR.nyast;
  const traffar = [];
  for (const p of poster) {
    if (!passarFilter(p, val)) continue;
    const n = ord.length ? poang(p, ord) : 1;
    if (n) traffar.push([n, p]);
  }
  return traffar.sort((a, b) => b[0] - a[0] || ordning(a[1], b[1])).map((t) => t[1]);
}

/** Taggar med antal, vanligast först. */
export function allaTaggar(poster) {
  const m = new Map();
  for (const p of poster) if (!p.deleted) for (const t of p.tags) {
    const k = vik(t), v = m.get(k);
    if (v) v.antal++; else m.set(k, { tagg: t, antal: 1 });
  }
  return [...m.values()].sort((a, b) => b.antal - a.antal || namn.compare(a.tagg, b.tagg));
}
