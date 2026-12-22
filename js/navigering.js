// Hash-baserade sidor och dialoger. Androids bakåtknapp stänger en dialog före den lämnar sidan.
import { h, ikonknapp } from "./dom.js";

let visa = null, foreGang = null;
const dialoger = []; // öppna dialoger, överst sist
const djup = () => history.state?.djup ?? 0;

export function startaNavigering(visaSida, innanByte) {
  visa = visaSida; foreGang = innanByte;
  // En omladdning mitt i en dialog lämnar kvar dess historikpost. Den märks om till en vanlig sida.
  if (!history.state || history.state.dialog) history.replaceState({ djup: djup() }, "");
  addEventListener("popstate", (e) => {
    const niva = e.state?.dialog ?? 0;
    while (dialoger.length > niva) dialoger.pop().stang();
    if (!e.state) history.replaceState({ djup: 1 }, ""); // adressen ändrades för hand eller via en länk
    if (nyckel() !== visad) rita();
  });
  rita();
}

let visad = null;
const nyckel = () => location.hash.replace(/^#\/?/, "");
function rita() { foreGang?.(); visad = nyckel(); visa(visad.split("/").filter(Boolean).map((d) => { try { return decodeURIComponent(d); } catch { return d; } })); }

const adress = (delar) => `#/${delar.map(encodeURIComponent).join("/")}`;
export async function ga(...delar) {
  await stangAlla();
  if (adress(delar) === location.hash) return rita();
  history.pushState({ djup: djup() + 1 }, "", adress(delar));
  rita();
}
export async function ersatt(...delar) {
  await stangAlla();
  history.replaceState({ djup: djup() }, "", adress(delar));
  rita();
}
export const lank = (...delar) => adress(delar);
export const uppdateraSida = () => rita();

/** Tillbakapilen: ett steg bakåt i appen, eller till reservsidan (annars startsidan) om man kom direkt hit. */
export function tillbaka(...reserv) { if (djup() > 0) history.back(); else ersatt(...reserv); }

/** Fångar klick på vanliga <a href="#/..."> så att historikens djup stämmer. */
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[href^="#/"]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  ga(...a.getAttribute("href").slice(2).split("/").filter(Boolean).map(decodeURIComponent));
});

const vantaPop = () => new Promise((r) => { addEventListener("popstate", () => setTimeout(r), { once: true }); });
async function stangAlla() {
  while (dialoger.length) { const p = vantaPop(); history.back(); await p; }
}

/**
 * Öppnar en dialog. bygg(stang) returnerar innehållet. Löftet blir det värde som gavs till stang(värde).
 */
export function oppnaDialog({ titel, klass = "", bygg, vidStangning = null }) {
  return new Promise((klar) => {
    let varde, poppad = false;
    const el = h(`dialog${klass ? `.${klass}` : ""}`, { "aria-label": titel });
    const stang = (v) => { varde = v; if (dialoger.at(-1) === post) history.back(); else el.close(); };
    const post = { stang: () => { poppad = true; if (el.open) el.close(); avsluta(); } };
    let slut = false;
    const avsluta = () => { if (slut) return; slut = true; el.remove(); vidStangning?.(); klar(varde); };
    el.append(h("header.dialoghuvud", h("h2", titel), ikonknapp("kryss", "Stäng", () => stang())), h("div.dialogkropp", bygg(stang)));
    el.addEventListener("click", (e) => { if (e.target === el) stang(); });
    // Escape och Androids bakåtgest kan stänga dialogen direkt. Då tas historikposten bort här.
    el.addEventListener("close", () => {
      if (!poppad && dialoger.includes(post)) {
        const n = dialoger.indexOf(post);
        const bort = dialoger.length - n;
        dialoger.splice(n).slice(1).forEach((d) => d.stang());
        // Vänta in historiken, så att den som väntar på svaret kan navigera direkt.
        vantaPop().then(avsluta);
        history.go(-bort);
        return;
      }
      avsluta();
    });
    dialoger.push(post);
    history.pushState({ djup: djup(), dialog: dialoger.length }, "");
    document.body.append(el);
    el.showModal();
  });
}

export const fraga = (titel, text, ja, { farlig = false } = {}) => oppnaDialog({
  titel, klass: "liten",
  bygg: (stang) => [h("p", text), h("div.knapprad", h("button.knapp", { onclick: () => stang(false) }, "Avbryt"), h(`button.knapp.${farlig ? "farlig" : "primar"}`, { onclick: () => stang(true) }, ja))],
}).then((v) => v === true);
