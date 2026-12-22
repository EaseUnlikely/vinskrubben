// Små hjälpare för DOM. All text sätts som textnoder, aldrig som HTML.
const SVG = "http://www.w3.org/2000/svg";
const IKONER = {
  plus: "M12 5v14M5 12h14", sok: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4.5 4.5", filter: "M4 7h16M7 12h10M10 17h4", kryss: "M6 6l12 12M18 6 6 18",
  tillbaka: "M15 5l-7 7 7 7", hjarta: "M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20Z", bokmarke: "M7 4h10v16l-5-4-5 4Z",
  stjarna: "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8Z", kamera: "M4 8h3.5L9 6h6l1.5 2H20v11H4ZM12 10a3.3 3.3 0 1 0 0 6.6A3.3 3.3 0 0 0 12 10",
  bild: "M4 5h16v14H4ZM4 16l5-5 4 4 2-2 5 5M15.5 8.5h.01", lank: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  penna: "M5 19l1-4L16.5 4.5l3 3L9 18ZM14 7l3 3", inkorg: "M4 13l2.5-8h11L20 13v6H4ZM4 13h5l1 2.5h4l1-2.5h5", kugge: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  papperskorg: "M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13", fil: "M7 3.5h7l4 4V20.5H7ZM14 3.5v4h4", utkast: "M6 4h12v16H6ZM9 9h6M9 13h6M9 17h3", uppdatera: "M19 12a7 7 0 1 1-2-5M19 4v4h-4", oga: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  inkop: "M3 5h3l2 10h9.500l2-7H6.700M9.500 19h.01M16.500 19h.01",
  bock: "M5 12.5l4.5 4.5L19 7.5", varning: "M12 4 3 19.5h18ZM12 10v4.5M12 17h.01", ut: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5",
  mat: "M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21v-7M17 14c-2.5 0-3-3-3-5.500S15.5 3 17 3Z", baka: "M4 11a4 4 0 0 1 4-5h8a4 4 0 0 1 4 5c0 1.2-.8 2-2 2v6H6v-6c-1.2 0-2-.8-2-2ZM10 10v3M14 10v3",
  vin: "M8 3h8l.5 5.500a4.5 4.5 0 0 1-9 0ZM12 13v7.500M8.5 20.500h7M7.7 8h8.6", drinkar: "M4.5 5h15L12 13ZM12 13v7.500M8.5 20.500h7M7 8h10", whisky: "M6 5h12l-1 15H7ZM6.5 11.500h11M10 14.500h3v3h-3Z",
  ol: "M6 8h9v12.500H6ZM15 10.500h2.500a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500H15M9 11.500v5.500M12 11.500v5.500M6 8a2.500 2.500 0 0 1 1-4.500 3.500 3.500 0 0 1 6 0A2.500 2.500 0 0 1 15 8",
  dryck: "M5 4h7l-.7 6.500a2.800 2.800 0 0 1-5.600 0ZM8.500 13.300V20M6 20h5M14 9h6l-.8 11h-4.400ZM14.300 13h5.400", ovrigdryck: "M7 8h10l-1.200 12.500H8.200ZM6 8h12M12 8l1.500-5H17",
  kunskap: "M12 6.500C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500v13",
};
export function ikon(namn, klass = "") {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", `ikon ${klass}`);
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("d", IKONER[namn] ?? IKONER.fil);
  s.append(p);
  return s;
}

/** h("button.klass", {onclick, aria-label}, barn...) */
export function h(selektor, egenskaper, ...barn) {
  const [tagg, ...klasser] = selektor.split(".");
  const el = document.createElement(tagg || "div");
  if (klasser.length) el.className = klasser.join(" ");
  if (egenskaper instanceof Node || typeof egenskaper !== "object" || egenskaper === null || Array.isArray(egenskaper)) barn.unshift(egenskaper);
  else for (const [k, v] of Object.entries(egenskaper)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden" || k === "open" || k === "multiple") el[k] = v;
    else if (k === "data") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  if (tagg === "button" && !el.hasAttribute("type")) el.type = "button";
  el.append(...barn.flat(3).filter((b) => b != null && b !== false && b !== ""));
  return el;
}
export const knapp = (text, onclick, { ikon: i, klass = "", ...rest } = {}) => h(`button.knapp${klass ? `.${klass.split(" ").join(".")}` : ""}`, { onclick, ...rest }, i && ikon(i), text && h("span", text));
export const ikonknapp = (namn, etikett, onclick, rest = {}) => h("button.ikonknapp", { onclick, "aria-label": etikett, title: etikett, ...rest }, ikon(namn));

let toastTid = 0;
/** Kort meddelande nederst. Ligger i en dialog om en är öppen, annars skulle det döljas bakom den. */
export function meddela(text, { knapp: k = null, gor = null, fel = false, tid = 0 } = {}) {
  clearTimeout(toastTid);
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div.toast", { role: fel ? "alert" : "status" }, h("span", text), k && h("button", { onclick: () => { t.remove(); gor(); } }, k),
    ikonknapp("kryss", "Stäng meddelandet", () => t.remove()));
  if (fel) t.classList.add("fel");
  ([...document.querySelectorAll("dialog[open]")].pop() ?? document.body).append(t);
  toastTid = setTimeout(() => t.remove(), tid || (k || fel ? 9000 : 3500));
}

export const datum = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : d.toLocaleDateString("sv-SE", { day: "numeric", month: "long", year: "numeric" }); };
export const betygstext = (n) => n.toLocaleString("sv-SE", { maximumFractionDigits: 1 });
export const id = (p) => `${p}-${crypto.randomUUID()}`;
export const felmeddelande = (e) => (e?.name && /Fel|Conflict|Inloggning|Kontakt|Finns/.test(e.name) ? e.message : e?.message ? `Något gick fel: ${e.message}` : "Något gick fel.");
