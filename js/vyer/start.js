// Startsidan: sökning, kategorier, filter och kort.
import { h, ikon, ikonknapp, knapp } from "../dom.js";
import { t } from "../tillstand.js";
import { sokPoster, allaTaggar, passarFilter } from "../ren/sok.js";
import { KATEGORIER, GRUPPER, gruppFor, arTomt } from "../ren/modell.js";
import { oppnaDialog, ga } from "../navigering.js";
import { slapp } from "../bilder.js";
import { kort, tomruta } from "./delar.js";

const PER_GANG = 40, NYCKEL = "vinskrubben.urval";
const TOMT = { fraga: "", grupp: "", kategori: "", underkategori: "", tagg: "", favorit: false, villProva: false, kontroll: false, minBetyg: 0, sortering: "nyast" };
let val = { ...TOMT };
try { val = { ...TOMT, ...JSON.parse(sessionStorage.getItem(NYCKEL)) }; } catch { /* inget sparat urval */ }

let el = null, falt, kategorier, sorter, under, verktyg, lista, antal, vakt, traffar = [], visade = 0, scroll = 0, smutsig = true, loggaIn = () => {};

export function skapaStart(vidInloggning) {
  loggaIn = vidInloggning;
  falt = h("input", { type: "search", placeholder: "Sök recept, vin, råvara…", "aria-label": "Sök", enterkeyhint: "search", autocomplete: "off", spellcheck: "false", value: val.fraga,
    oninput: () => { val.fraga = falt.value; uppdatera({ hoppa: true }); }, onkeydown: (e) => { if (e.key === "Enter") falt.blur(); } });
  kategorier = h("div.chips.kategorier", { role: "group", "aria-label": "Kategorier" });
  sorter = h("div.chips.kategorier.niva", { role: "group", "aria-label": "Sorters dryck" });
  under = h("div.chips.kategorier.niva", { role: "group", "aria-label": "Underkategorier" });
  verktyg = h("div.verktyg");
  antal = h("p.antal", { role: "status" });
  lista = h("div.rutnat");
  const slutmarke = h("div.slutmarke");
  vakt = new IntersectionObserver((p) => { if (p.some((x) => x.isIntersecting)) visaFler(); }, { rootMargin: "800px" });
  vakt.observe(slutmarke);
  el = h("section.start", h("div.sokrad", h("label.sokfalt", ikon("sok"), falt)), kategorier, sorter, under, verktyg, antal, lista, slutmarke);
  return el;
}

/** Ändrar urvalet utifrån, till exempel när man trycker på en tagg. */
export function valjUrval(nytt) { val = { ...TOMT, sortering: val.sortering, ...nytt }; falt.value = val.fraga; smutsig = true; scroll = 0; }
export function markera() { smutsig = true; }
export function lamna() { scroll = window.scrollY; }
export function visaStart() { if (smutsig) uppdatera(); scrollTo(0, scroll); }

const chip = (text, aktiv, onclick, ...barn) => h("button.chip", { "aria-pressed": String(!!aktiv), onclick }, barn, text);
/** Byter knapparna i en rad utan att tappa rullning eller fokus. */
function fyllRad(rad, knappar) {
  const fokus = rad.contains(document.activeElement) ? [...rad.children].indexOf(document.activeElement) : -1, x = rad.scrollLeft;
  rad.replaceChildren(...knappar);
  rad.hidden = !knappar.length;
  rad.scrollLeft = x;
  // Den valda knappen ska synas även när raden är bredare än skärmen.
  requestAnimationFrame(() => {
    const vald = rad.querySelector('[aria-pressed="true"]');
    if (!vald) return;
    const r = rad.getBoundingClientRect(), k = vald.getBoundingClientRect();
    if (k.left < r.left + 16) rad.scrollLeft += k.left - r.left - 16;
    else if (k.right > r.right - 16) rad.scrollLeft += k.right - r.right + 16;
  });
  if (fokus >= 0) rad.children[fokus]?.focus({ preventScroll: true });
}
const satt = (nytt) => { Object.assign(val, nytt); uppdatera({ hoppa: true }); };

export function uppdatera({ hoppa = false } = {}) {
  smutsig = false;
  try { sessionStorage.setItem(NYCKEL, JSON.stringify(val)); } catch { /* privat läge */ }
  const poster = t.index.items;
  if (val.kategori) val.grupp = gruppFor(val.kategori);
  else if (GRUPPER[val.grupp]?.kategorier.length === 1) val.kategori = GRUPPER[val.grupp].kategorier[0];
  if (!val.kategori) val.underkategori = "";
  const rakna = {}, iGrupp = {}, iUnder = {};
  let attTesta = 0;
  for (const p of poster) if (!p.deleted) {
    const g = gruppFor(p.category);
    attTesta += p.wantToTry;
    rakna[p.category] = (rakna[p.category] ?? 0) + 1;
    iGrupp[g] = (iGrupp[g] ?? 0) + 1;
    if (p.category === val.kategori && p.subcategory) iUnder[p.subcategory] = (iUnder[p.subcategory] ?? 0) + 1;
  }
  const medTal = (c, n) => { if (n) c.append(h("span.tal", String(n))); return c; };
  fyllRad(kategorier, [
    chip("Allt", !val.grupp && !val.villProva, () => satt({ grupp: "", kategori: "", underkategori: "", villProva: false })),
    medTal(chip("Att testa", val.villProva, () => satt({ villProva: !val.villProva }), ikon("bokmarke")), attTesta),
    ...Object.entries(GRUPPER).map(([g, v]) => medTal(chip(v.namn, val.grupp === g, () => satt({ grupp: val.grupp === g ? "" : g, kategori: "", underkategori: "" }), ikon(g)), iGrupp[g])),
  ]);
  const typer = GRUPPER[val.grupp]?.kategorier ?? [];
  fyllRad(sorter, typer.length > 1 ? typer.map((k) => medTal(chip(KATEGORIER[k].kort ?? KATEGORIER[k].namn, val.kategori === k, () => satt({ kategori: val.kategori === k ? "" : k, underkategori: "" }), ikon(k)), rakna[k])) : []);
  const namn = val.kategori ? [...new Set([...KATEGORIER[val.kategori].under, ...Object.keys(iUnder)])] : [];
  fyllRad(under, namn.map((u) => medTal(chip(u, val.underkategori === u, () => satt({ underkategori: val.underkategori === u ? "" : u })), iUnder[u])));

  const aktiva = [
    val.tagg && [`#${val.tagg}`, { tagg: "" }], val.favorit && ["Favoriter", { favorit: false }],
    val.minBetyg > 0 && [`Minst ${val.minBetyg} ★`, { minBetyg: 0 }], val.kontroll && ["Behöver kollas", { kontroll: false }],
  ].filter(Boolean);
  verktyg.replaceChildren(
    h("div.chips", knapp(aktiva.length ? `Filter (${aktiva.length})` : "Filter", oppnaFilter, { ikon: "filter", klass: "liten" }),
      aktiva.map(([text, bort]) => h("button.chip.aktiv", { "aria-label": `Ta bort filtret ${text}`, onclick: () => satt(bort) }, text, ikon("kryss")))),
    h("label.sortering", h("span.dold", "Sortera"), h("select", { onchange: (e) => satt({ sortering: e.target.value }) },
      [["nyast", "Nyast"], ["namn", "Namn"], ["betyg", "Betyg"]].map(([v, n]) => { const o = h("option", { value: v }, n); o.selected = val.sortering === v; return o; }))));

  traffar = sokPoster(poster, val);
  const forr = hoppa ? 0 : visade;
  slapp(lista);
  lista.replaceChildren();
  visade = 0;
  const filtrerat = val.fraga.trim() || val.grupp || val.villProva || aktiva.length;
  antal.textContent = traffar.length && filtrerat ? `${traffar.length} ${traffar.length === 1 ? "träff" : "träffar"}` : "";
  lista.classList.toggle("tom", !traffar.length);
  if (!traffar.length) lista.append(tomt(filtrerat));
  else do visaFler(); while (visade < forr);
  if (hoppa && window.scrollY > 0) scrollTo(0, 0);
}

function tomt(filtrerat) {
  if (!t.harIndex) {
    if (t.utloggad) return tomruta("vin", "Välkommen till Vinskrubben", "Dina recept, viner och anteckningar ligger i din egen OneDrive. Logga in för att öppna dem.", knapp("Logga in med Microsoft", loggaIn, { klass: "primar" }));
    if (t.offline) return tomruta("varning", "Ingen kontakt", "Appen behöver nät första gången för att hämta innehållet.");
    if (t.fel) return tomruta("varning", "Innehållet kunde inte läsas", t.fel);
    return h("p.laddar", { role: "status" }, "Hämtar innehållet…");
  }
  if (!t.index.items.some((p) => !p.deleted)) {
    return tomruta("vin", "Skrubben är tom", arTomt(t.index) ? "Lägg till din första post med plusknappen. Har du ett startindex kan du importera det i inställningarna." : "Lägg till en post med plusknappen.", arTomt(t.index) && knapp("Inställningar", () => ga("installningar")));
  }
  if (val.villProva && !t.index.items.some((p) => !p.deleted && p.wantToTry)) return tomruta("bokmarke", "Inget att testa än", "Hittar du något du vill prova? Lägg till det med plusknappen och kryssa i Att testa. Du kan också öppna en post och trycka på Att testa.", knapp("Visa allt", () => { valjUrval({}); uppdatera({ hoppa: true }); }));
  return tomruta("sok", "Inget hittades", filtrerat ? "Prova färre ord eller ta bort ett filter." : "", knapp("Rensa sökningen", () => { valjUrval({}); uppdatera({ hoppa: true }); }));
}

function visaFler() {
  if (visade >= traffar.length || !el.isConnected) return;
  const nya = traffar.slice(visade, visade + PER_GANG);
  visade += nya.length;
  lista.append(...nya.map(kort));
}

function oppnaFilter() {
  oppnaDialog({
    titel: "Filter",
    bygg: (stang) => {
      const n = { ...val };
      const i = h("span");
      const rakna = () => { i.textContent = `Visa ${sokPoster(t.index.items, n).length} poster`; };
      const under = h("select", { id: "f-under", onchange: () => { n.underkategori = under.value; rakna(); } });
      const kat = h("select", { id: "f-kat", onchange: () => { const g = kat.value.startsWith("g:"); n.grupp = g ? kat.value.slice(2) : gruppFor(kat.value); n.kategori = g ? "" : kat.value; n.underkategori = ""; fyllUnder(); rakna(); } });
      const alt = (v, namn, valt) => { const o = h("option", { value: v }, namn); o.selected = v === valt; return o; };
      const valt = n.kategori || (n.grupp ? `g:${n.grupp}` : "");
      kat.append(alt("", "Alla", valt), ...Object.entries(GRUPPER).map(([g, v]) => (v.kategorier.length > 1
        ? h("optgroup", { label: v.namn }, alt(`g:${g}`, `All ${v.namn.toLowerCase()}`, valt), v.kategorier.map((k) => alt(k, KATEGORIER[k].namn, valt))) : alt(g, v.namn, valt))));
      const fyllUnder = () => {
        under.replaceChildren(alt("", "Alla", n.underkategori), ...(n.kategori ? KATEGORIER[n.kategori].under.map((u) => alt(u, u, n.underkategori)) : []));
        under.disabled = !n.kategori;
      };
      fyllUnder();
      const tagg = h("select", { id: "f-tagg", onchange: () => { n.tagg = tagg.value; rakna(); } }, alt("", "Alla", n.tagg), allaTaggar(t.index.items).map((x) => alt(x.tagg, `${x.tagg} (${x.antal})`, n.tagg)));
      const betyg = h("select", { id: "f-betyg", onchange: () => { n.minBetyg = Number(betyg.value); rakna(); } }, alt("0", "Alla", String(n.minBetyg)), [1, 2, 3, 4, 5].map((b) => alt(String(b), b === 5 ? "5" : `Minst ${b}`, String(n.minBetyg))));
      const kryss = (namn, text) => h("label.kryss", h("input", { type: "checkbox", checked: n[namn], onchange: (e) => { n[namn] = e.target.checked; rakna(); } }), text);
      const osakra = t.index.items.some((p) => passarFilter(p, { kontroll: true }));
      rakna();
      return [
        h("label", { for: "f-kat" }, "Kategori"), kat, h("label", { for: "f-under" }, "Underkategori"), under, h("label", { for: "f-tagg" }, "Tagg"), tagg, h("label", { for: "f-betyg" }, "Lägsta betyg"), betyg,
        kryss("favorit", "Bara favoriter"), kryss("villProva", "Bara Att testa"), (osakra || n.kontroll) && kryss("kontroll", "Bara det som behöver kollas"),
        h("div.knapprad", knapp("Rensa", () => stang({ ...TOMT, fraga: val.fraga, sortering: val.sortering })), h("button.knapp.primar", { onclick: () => stang(n) }, i)),
      ];
    },
  }).then((n) => { if (n) satt(n); });
}
