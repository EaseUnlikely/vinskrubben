// Inköpslistan. Går att ändra utan nät. Ändringarna skickas till OneDrive när det finns kontakt.
import { h, ikon, ikonknapp, knapp, meddela, id } from "../dom.js";
import { t, post as hittaPost, inkopslista, andraInkop } from "../tillstand.js";
import { stadaVara, plockaIngredienser, LANGD } from "../ren/inkop.js";
import { nyTid } from "../ren/modell.js";
import { oppnaDialog, lank, ga } from "../navigering.js";
import { sidhuvud, tomruta } from "./delar.js";

const nyaVaror = (texter, from = "") => {
  const nu = Date.now();
  return texter.map(stadaVara).filter(Boolean).map((text, i) => {
    const tid = new Date(nu + i).toISOString(); // behåller ordningen
    return { id: id("v"), text, done: false, from, createdAt: tid, updatedAt: tid, deleted: false };
  });
};
const andrad = (x, nytt) => ({ ...x, ...nytt, updatedAt: nyTid(x.updatedAt) });

export function visaInkop() {
  const kropp = h("div");
  const falt = h("input", { id: "ny-vara", autocomplete: "off", enterkeyhint: "done", maxlength: String(LANGD), placeholder: "Till exempel mjölk" });
  const el = h("section", sidhuvud("Inköpslista"),
    h("form.inrad", { onsubmit: (e) => {
      e.preventDefault();
      const nya = nyaVaror([falt.value]);
      falt.value = "";
      falt.focus();
      if (nya.length) andraInkop(nya);
    } }, h("div.falt", h("label", { for: "ny-vara" }, "Lägg till en vara"), falt), h("button.knapp.primar", { type: "submit" }, "Lägg till")), kropp);

  const taBort = (varor, text) => {
    andraInkop(varor.map((x) => andrad(x, { deleted: true })));
    meddela(text, { knapp: "Ångra", gor: () => { const nu = new Map(inkopslista(true).map((x) => [x.id, x])); andraInkop(varor.map((x) => andrad(nu.get(x.id) ?? x, { deleted: false }))); } });
  };
  const rad = (x) => h("li.vara",
    h("label.kryss", h("input", { type: "checkbox", checked: x.done, data: { vara: x.id }, onchange: (e) => andraInkop([andrad(x, { done: e.target.checked })]) }), h("span", x.text)),
    ikonknapp("kryss", `Ta bort ${x.text}`, () => taBort([x], `${x.text} är borttagen.`)));

  let oppen = false;
  function rita() {
    const fokus = kropp.contains(document.activeElement) ? document.activeElement.dataset.vara : null;
    if (!t.harIndex) { kropp.replaceChildren(h("p.laddar", { role: "status" }, t.utloggad ? "Logga in för att se listan." : "Hämtar innehållet…")); falt.disabled = true; return; }
    falt.disabled = false;
    const alla = inkopslista().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const kvar = alla.filter((x) => !x.done), klara = alla.filter((x) => x.done);
    const grupper = new Map([["", []]]);
    for (const x of kvar) { const p = x.from && hittaPost(x.from); const n = p && !p.deleted ? x.from : ""; grupper.set(n, [...(grupper.get(n) ?? []), x]); }
    kropp.replaceChildren(...[
      t.vantande.length > 0 && (t.offline || t.utloggad) && h("p.svag", { role: "status" }, t.offline ? "Sparat på den här enheten. Skickas till OneDrive när du har nät." : "Sparat på den här enheten. Logga in för att skicka till OneDrive."),
      !alla.length && tomruta("inkop", "Listan är tom", "Skriv en vara här ovanför, eller öppna ett recept och tryck på Till inköpslistan."),
      ...[...grupper].filter(([, v]) => v.length).map(([n, v]) => h("section.ruta", n ? h("h2", h("a", { href: lank("post", n) }, hittaPost(n).title)) : grupper.size > 1 && h("h2", "Övrigt"), h("ul.lista", v.map(rad)))),
      !kvar.length && klara.length > 0 && h("p.svag.allt", "Allt är avbockat."),
      klara.length > 0 && h("details.ruta.klara", { open: oppen, ontoggle: (e) => { oppen = e.target.open; } }, h("summary", h("h2", `Avbockat (${klara.length})`)), h("ul.lista", klara.map(rad)),
        knapp("Ta bort avbockade", () => taBort(klara, klara.length === 1 ? "1 vara är borttagen." : `${klara.length} varor är borttagna.`), { klass: "liten" })),
    ].filter(Boolean));
    if (fokus) kropp.querySelector(`[data-vara="${CSS.escape(fokus)}"]`)?.focus({ preventScroll: true });
  }
  rita();
  return { titel: "Inköpslista", el, vid: rita };
}

/** Från en post: välj ingredienser ur receptet, eller lägg till vinet direkt. */
export function tillInkop(p) {
  const klart = (n) => meddela(n === 1 ? "1 vara är tillagd." : `${n} varor är tillagda.`, { knapp: "Visa listan", gor: () => ga("inkop") });
  const finns = new Set(inkopslista().filter((x) => !x.done && x.from === p.id).map((x) => x.text.toLowerCase()));
  if (p.category === "vin" || p.category === "whisky") {
    const namn = stadaVara([p.title, p.wine?.vintage && !p.title.includes(p.wine.vintage) && p.wine.vintage].filter(Boolean).join(" "));
    if (inkopslista().some((x) => !x.done && x.text.toLowerCase() === namn.toLowerCase())) return meddela("Finns redan på listan.", { knapp: "Visa listan", gor: () => ga("inkop") });
    andraInkop(nyaVaror([namn]));
    return klart(1);
  }
  const rader = plockaIngredienser(p.text);
  return oppnaDialog({ titel: "Till inköpslistan", bygg: (stang) => {
    const rutor = rader.map((r) => h("input", { type: "checkbox", checked: !finns.has(r.toLowerCase()), value: r, onchange: () => rakna() }));
    const egna = h("textarea", { id: "egna-varor", rows: "2", placeholder: "En vara per rad", oninput: () => rakna() });
    const valda = () => [...rutor.filter((x) => x.checked).map((x) => x.value), ...egna.value.split("\n").map(stadaVara).filter(Boolean)];
    const lagg = h("button.knapp.primar", { onclick: () => stang(valda()) });
    const rakna = () => { const n = valda().length; lagg.textContent = n ? `Lägg till ${n}` : "Lägg till"; lagg.disabled = !n; };
    const alla = (pa) => { rutor.forEach((x) => { x.checked = pa; }); rakna(); };
    rakna();
    return [
      rader.length ? h("p.svag", "Ta bort bocken för det du redan har hemma.") : h("p.svag", p.text ? "Appen hittade inga ingredienser i texten. Skriv dem själv." : "Receptets text är inte avläst. Skriv varorna själv, eller läs av texten i receptet först."),
      rader.length > 1 && h("div.knapprad.vanster", knapp("Markera alla", () => alla(true), { klass: "liten" }), knapp("Avmarkera alla", () => alla(false), { klass: "liten" })),
      rader.length > 0 && h("div.varuval", rutor.map((x) => h("label.kryss", x, h("span", x.value, finns.has(x.value.toLowerCase()) && h("small", "Finns redan på listan"))))),
      h("div.falt", h("label", { for: "egna-varor" }, rader.length ? "Något mer?" : "Varor"), egna),
      h("div.knapprad", h("button.knapp", { onclick: () => stang() }, "Avbryt"), lagg),
    ];
  } }).then((v) => { if (v?.length) { andraInkop(nyaVaror(v, p.id)); klart(v.length); } });
}
