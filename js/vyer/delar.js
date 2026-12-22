// Delar som används på flera sidor.
import { h, ikon, ikonknapp, betygstext, meddela, knapp } from "../dom.js";
import { miniatyr } from "../bilder.js";
import { miniatyrfil, snittbetyg, kategorivag, KATEGORIER } from "../ren/modell.js";
import { oppnaDialog, lank, tillbaka } from "../navigering.js";
import { t } from "../tillstand.js";

export const sidhuvud = (titel, ...hoger) => h("header.sidhuvud", ikonknapp("tillbaka", "Tillbaka", () => tillbaka(...(location.hash.match(/^#\/post\/[^/]+(?=\/andra)/)?.[0].slice(2).split("/").map(decodeURIComponent) ?? []))), h("h1", titel), h("div.hoger", hoger));

export function kort(p) {
  const snitt = snittbetyg(p);
  return h("a.kort", { href: lank("post", p.id) },
    miniatyr(miniatyrfil(p), { reserv: p.category }),
    h("div.korttext", h("h3", p.title),
      h("p.under", [...kategorivag(p.category).slice(-1), p.subcategory !== KATEGORIER[p.category].namn && p.subcategory].filter(Boolean).join(" · ")),
      h("p.kortrad",
        p.needsReview && h("span.kollas", "Behöver kollas"),
        snitt > 0 && h("span.snitt", { "aria-label": `Betyg ${betygstext(snitt)} av 5` }, ikon("stjarna", "fylld"), betygstext(snitt)),
        p.wine?.vintage && h("span", p.wine.vintage),
        p.wantToTry && h("span", { title: "Att testa", role: "img", "aria-label": "Att testa" }, ikon("bokmarke", "fylld")),
        p.favorite && h("span", { title: "Favorit", role: "img", "aria-label": "Favorit" }, ikon("hjarta", "fylld")))));
}

/** Fem stjärnor för en person. Tryck på samma betyg igen för att ta bort det. */
export function stjarnor(namn, varde, vidVal) {
  const rad = h("div.stjarnor", { role: "group", "aria-label": `Betyg från ${namn}` });
  const rita = (v) => rad.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h("button", {
    "aria-label": `${namn}: ${n} av 5`, "aria-pressed": String(n === v),
    onclick: () => { const nytt = n === v ? 0 : n; rita(nytt); rad.children[n - 1].focus({ preventScroll: true }); vidVal(nytt, () => rita(v)); },
  }, ikon("stjarna", n <= v ? "fylld" : ""))));
  rita(varde || 0);
  return h("div.betygsrad", h("span.namn", namn), rad);
}

/** Bilden i full storlek. Tryck växlar mellan hela bilden och förstorad. */
export function visaBild(sokvag, alt) {
  let url = null, stangd = false;
  const lada = h("div.bildruta", h("p.laddar", { role: "status" }, "Hämtar bilden…"));
  const satt = async (src) => {
    const img = new Image();
    img.alt = alt;
    img.referrerPolicy = "no-referrer";
    img.src = src;
    await img.decode();
    if (stangd) return;
    img.addEventListener("click", () => lada.classList.toggle("stor"));
    lada.replaceChildren(img);
  };
  (async () => {
    try {
      const blob = await t.store.getFile(sokvag);
      if (stangd) return;
      url = URL.createObjectURL(blob);
      await satt(url);
    } catch {
      // Webbläsaren kanske inte kan visa formatet (HEIC): visa OneDrives miniatyr.
      try { const m = await t.store.getThumbnail(sokvag); await satt(m); if (m.startsWith("blob:")) URL.revokeObjectURL(m); } catch {
        if (!stangd) lada.replaceChildren(h("p.laddar", t.offline ? "Bilden går inte att hämta utan nät." : "Bilden kunde inte visas. Prova att öppna originalet."));
      }
    }
  })();
  return oppnaDialog({ titel: alt || "Bild", klass: "helskarm", bygg: () => lada, vidStangning: () => { stangd = true; if (url) URL.revokeObjectURL(url); } });
}

export function visaPdfDialog(sokvag, titel) {
  let stada = null, stangd = false;
  const lada = h("div.pdfruta", h("p.laddar", { role: "status" }, "Hämtar PDF…"));
  (async () => {
    try {
      const { visaPdf } = await import("../avlasning.js");
      const blob = await t.store.getFile(sokvag);
      if (stangd) return;
      lada.replaceChildren();
      const s = await visaPdf(blob, lada);
      if (stangd) s(); else stada = s;
    } catch (e) { if (!stangd) lada.replaceChildren(h("p.laddar", e.name === "KanInteLasas" ? e.message : t.offline ? "Filen går inte att hämta utan nät." : "PDF-filen kunde inte visas. Prova att öppna originalet.")); }
  })();
  return oppnaDialog({ titel, klass: "helskarm", bygg: () => lada, vidStangning: () => { stangd = true; stada?.(); } });
}

/** Kör en ändring direkt från en knapp. Vid fel återställs knappen och användaren kan försöka igen. */
export async function kor(fn, { aterstall = null, klart = "" } = {}) {
  try { await fn(); if (klart) meddela(klart); return true; } catch (e) {
    aterstall?.();
    meddela(e.message, { fel: true, knapp: "Försök igen", gor: () => kor(fn, { klart: klart || "Sparat." }) });
    return false;
  }
}

export const tomruta = (namn, rubrik, text, ...knappar) => h("div.tomruta", ikon(namn), h("h2", rubrik), text && h("p", text), knappar.length > 0 && h("div.knapprad", knappar));
export { knapp };
