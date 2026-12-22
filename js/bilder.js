// Miniatyrer: laddas när de närmar sig skärmen, få åt gången, och blob-adresser återkallas.
import { ikon } from "./dom.js";

const SAMTIDIGA = 4, GILTIG = 40 * 60 * 1000;
let store = null;
const minne = new Map(); // sökväg → {url, till}
const saknas = new Set();
const ko = [];
let pagar = 0;
export const anvandLagring = (s) => { store = s; minne.clear(); saknas.clear(); };

const vakt = new IntersectionObserver((poster) => {
  for (const { target, isIntersecting } of poster) {
    if (isIntersecting) { if (!target._laddad && !ko.includes(target)) ko.push(target); } else {
      const i = ko.indexOf(target);
      if (i >= 0) ko.splice(i, 1);
    }
  }
  mata();
}, { rootMargin: "350px" });

function mata() {
  while (pagar < SAMTIDIGA && ko.length) {
    const el = ko.shift();
    if (!el.isConnected) continue;
    pagar++;
    el._laddad = true;
    vakt.unobserve(el);
    ladda(el).catch(() => el.classList.add("saknas")).finally(() => { pagar--; mata(); });
  }
}

const visa = (el, url) => new Promise((klar, fel) => {
  const img = new Image();
  img.alt = el.dataset.alt ?? "";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.onload = () => { el.querySelector("img")?.remove(); el.append(img); el.classList.add("klar"); klar(); };
  img.onerror = () => fel(new Error("bild"));
  img.src = url;
});

async function ladda(el, omigen = true) {
  const s = el.dataset.sokvag;
  if (!store || saknas.has(s)) throw new Error("saknas");
  const m = minne.get(s);
  let url = m && m.till > Date.now() ? m.url : null;
  try {
    if (!url) {
      url = await store.getThumbnail(s);
      if (!url.startsWith("blob:")) minne.set(s, { url, till: Date.now() + GILTIG });
    }
  } catch (e) {
    if (e.name === "FinnsInte") saknas.add(s);
    throw e;
  }
  try {
    await visa(el, url);
  } catch (e) {
    minne.delete(s);
    if (omigen && !url.startsWith("blob:")) return ladda(el, false);
    throw e;
  } finally { if (url.startsWith("blob:")) URL.revokeObjectURL(url); }
}

/** Kopplar en ram till en sökväg. Ramen visar kategorins ikon tills bilden finns. */
export function miniatyr(sokvag, { alt = "", reserv = "bild" } = {}) {
  const el = document.createElement("div");
  el.className = "miniatyr";
  el.append(ikon(reserv, "reserv"));
  if (sokvag) { el.dataset.sokvag = sokvag; el.dataset.alt = alt; vakt.observe(el); }
  return el;
}

/** Sluta bevaka ramar som tas bort. */
export function slapp(behallare) {
  for (const el of behallare.querySelectorAll(".miniatyr")) {
    vakt.unobserve(el);
    const i = ko.indexOf(el);
    if (i >= 0) ko.splice(i, 1);
  }
}

/** Försök igen med bilder som inte gick att hämta, till exempel när nätet är tillbaka. */
export function forsokIgen() {
  for (const el of document.querySelectorAll(".miniatyr.saknas")) {
    if (saknas.has(el.dataset.sokvag)) continue;
    el.classList.remove("saknas");
    el._laddad = false;
    vakt.observe(el);
  }
}
