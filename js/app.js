// Startar appen och binder ihop sidor, lagring och inloggning.
import { clientId as programId } from "../config.js";
import { h, ikon, knapp, meddela, felmeddelande } from "./dom.js";
import { t, lyssna, andrat, valjLagring, lasFranEnheten, lasOm, lasInkorg, raknaInkorg, inkopslista, sparaInkop } from "./tillstand.js";
import { startaNavigering, ersatt, ga, uppdateraSida, lank } from "./navigering.js";
import { slapp, forsokIgen } from "./bilder.js";
import { varmUpp } from "./ren/sok.js";
import { delningar } from "./idb.js";
import { hamtaDelningar, allaUtkast } from "./utkast.js";
import { skapaStart, visaStart, lamna, markera, uppdatera as uppdateraStart } from "./vyer/start.js";
import { visaPost } from "./vyer/post.js";
import { visaInkop } from "./vyer/inkop.js";
import { visaNy, visaAndra } from "./vyer/formular.js";
import { oppnaLaggTill, visaInkorg, visaUtkast, visaInstallningar } from "./vyer/ovrigt.js";

const lokalVard = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const clientId = lokalVard ? "" : programId; // lokalt körs appen alltid mot testmappen
const $ = (id) => document.getElementById(id);
const huvud = $("innehall"), sida = $("sida"), startplats = $("start"), banderoll = $("banderoll"), meny = $("meny");
let auth = null, inloggningsfel = "";

/* ---------- Inloggning ---------- */
async function loggaIn() {
  if (!auth) { if (!navigator.onLine) return meddela("Inloggningen behöver nät.", { fel: true }); await kopplaOneDrive(); if (!auth) return; }
  try { await auth.loggaIn(); } catch (e) {
    if (e?.errorCode === "interaction_in_progress") { location.reload(); return; }
    meddela(`Inloggningen kunde inte starta. ${felmeddelande(e)}`, { fel: true });
  }
}
document.addEventListener("logga-in", loggaIn);
// Tillbaka från Microsofts sida med bakåtknappen: starta om i rätt läge.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

async function kopplaOneDrive() {
  try {
    const modul = await import("./auth.js");
    const { inloggad, fel } = await modul.startaInloggning(clientId);
    auth = modul;
    t.utloggad = !inloggad;
    inloggningsfel = fel && !inloggad ? "Inloggningen slutfördes inte. Försök igen." : "";
    if (inloggad) {
      const aterga = sessionStorage.getItem("vinskrubben.aterga");
      if (aterga?.startsWith("#/") && ["", "#/", "#"].includes(location.hash)) { history.replaceState(history.state, "", aterga); uppdateraSida(); }
    }
    sessionStorage.removeItem("vinskrubben.aterga");
  } catch (e) { auth = null; if (e.name === "IngenKontakt") t.offline = true; else t.fel = "Inloggningen kunde inte starta."; }
  andrat("inloggning");
}

/* ---------- Sidor ---------- */
let vy = null, nr = 0;
async function visa(delar) {
  const denna = ++nr;
  const [namn, a, b, c] = delar;
  if (!namn) {
    byt(null);
    startplats.hidden = false;
    visaStart();
    document.title = "Vinskrubben";
    meny.dataset.aktiv = "start";
    return;
  }
  let ny;
  try {
    if (namn === "post" && b === "andra") ny = await visaAndra(a, c);
    else if (namn === "post") ny = visaPost(a);
    else if (namn === "ny") ny = await visaNy(a);
    else if (namn === "inkorg") ny = visaInkorg();
    else if (namn === "inkop") ny = visaInkop();
    else if (namn === "utkast") ny = await visaUtkast();
    else if (namn === "installningar") ny = visaInstallningar({ konto: () => auth?.kontonamn() ?? "", loggaUt: () => auth?.loggaUt(), loggaIn });
    else return ersatt();
  } catch (e) { ny = { titel: "Fel", el: h("section", h("p", felmeddelande(e)), h("a.knapp", { href: "#/" }, "Till startsidan")) }; }
  if (denna !== nr) { ny.stad?.(); return; }
  byt(ny);
  startplats.hidden = true;
  sida.append(ny.el);
  document.title = `${ny.titel} – Vinskrubben`;
  meny.dataset.aktiv = namn;
  scrollTo(0, 0);
}
function byt(ny) {
  vy?.stad?.();
  slapp(sida);
  sida.replaceChildren();
  vy = ny;
  document.body.classList.toggle("utanmeny", !!ny?.utanMeny);
}

/* ---------- Status ---------- */
let antalUtkast = 0;
async function raknaUtkast() { try { antalUtkast = (await allaUtkast()).length; } catch { antalUtkast = 0; } ritaMeny(); }
function ritaBanderoll() {
  const rader = [];
  const harKopia = t.harIndex && !t.farskt;
  if (t.offline) rader.push(h("div.band", ikon("varning"), h("span", `Du är offline.${t.harIndex ? " Du kan läsa allt och ändra inköpslistan. Övriga ändringar behöver nät." : ""}`), knapp("Försök igen", () => ansluta(), { klass: "liten" })));
  else if (t.utloggad && (t.harIndex || startplats.hidden)) rader.push(h("div.band", ikon("varning"), h("span", inloggningsfel || (harKopia ? "Inloggningen har gått ut. Du ser den senaste kopian." : "Du är inte inloggad.")), knapp("Logga in igen", loggaIn, { klass: "liten primar" })));
  else if (t.fel) rader.push(h("div.band.fel", { role: "alert" }, ikon("varning"), h("span", t.fel), knapp("Försök igen", () => ansluta(), { klass: "liten" })));
  if (t.reserv && t.farskt) rader.push(h("div.band", { role: "status" }, ikon("varning"), h("span", `Indexet i OneDrive försvann. En kopia med ${t.reserv.antal} poster finns här.`), knapp("Visa", () => ga("installningar"), { klass: "liten" })));
  const nyckel = rader.map((r) => r.textContent).join();
  if (banderoll.dataset.nyckel !== nyckel) { banderoll.dataset.nyckel = nyckel; banderoll.replaceChildren(...rader); }
  document.body.classList.toggle("laddar", t.laddar);
}
function ritaMeny() {
  for (const [id, n] of [["antal-inkorg", t.inkorg?.length ?? 0], ["antal-inkop", inkopslista().filter((x) => !x.done).length], ["antal-utkast", antalUtkast]]) { $(id).textContent = n > 99 ? "99+" : String(n || ""); $(id).hidden = !n; }
}

const iLugn = globalThis.requestIdleCallback ?? ((fn) => setTimeout(() => fn({ timeRemaining: () => 10 }), 200));
function varmSok() { iLugn((d) => { if (!varmUpp(t.index.items, () => d.timeRemaining() > 2)) varmSok(); }); }

lyssna((vad) => {
  if (vad === "index") {
    varmSok();
    if (startplats.hidden) markera(); else uppdateraStart();
    raknaInkorg().catch(() => {});
    // Formulär ritas aldrig om medan man skriver.
    if (vy && !vy.utanMeny && !vy.vid) ritaOmPaPlats();
    else if (vy?.el.querySelector(":scope > .laddar")) uppdateraSida();
  } else if (!t.harIndex && !startplats.hidden) uppdateraStart();
  vy?.vid?.(vad);
  ritaBanderoll(); ritaMeny();
});

/** Ritar om sidan utan att tappa rullning eller fokus. */
function ritaOmPaPlats() {
  const y = scrollY, fokus = sida.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") || document.activeElement.textContent : null;
  uppdateraSida();
  requestAnimationFrame(() => {
    scrollTo(0, y);
    if (fokus) [...sida.querySelectorAll("button, a")].find((b) => (b.getAttribute("aria-label") || b.textContent) === fokus)?.focus({ preventScroll: true });
  });
}

/* ---------- Anslutning ---------- */
let ansluter = false;
async function ansluta() {
  if (ansluter) return;
  ansluter = true;
  try {
    if (clientId && !auth) await kopplaOneDrive();
    if (clientId && (!auth || t.utloggad)) return;
    if (await lasOm()) { forsokIgen(); sparaInkop(); lasInkorg().catch(() => {}); }
  } finally { ansluter = false; }
}
addEventListener("online", ansluta);
// Det som bockats av ska hinna iväg även om appen läggs undan direkt.
document.addEventListener("visibilitychange", () => { if (t.vantande.length && (document.visibilityState === "hidden" || !t.offline)) sparaInkop(); });
addEventListener("offline", () => { t.offline = true; andrat(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - t.senastLast > 2 * 60000) ansluta(); });

/* ---------- Service worker ---------- */
async function startaServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
    // Leta efter ny version när appen tas fram, inte bara vid omstart.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    const erbjud = (sw) => meddela("En ny version av appen finns.", { knapp: "Uppdatera", tid: 60000, gor: () => {
      navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
      sw.postMessage("byt");
    } });
    if (reg.waiting && navigator.serviceWorker.controller) erbjud(reg.waiting);
    reg.addEventListener("updatefound", () => { const sw = reg.installing; sw?.addEventListener("statechange", () => { if (sw.state === "installed" && navigator.serviceWorker.controller) erbjud(sw); }); });
  } catch { /* appen fungerar utan, men inte offline */ }
}

/* ---------- Start ---------- */
async function starta() {
  history.scrollRestoration = "manual";
  startaServiceWorker();
  if (!clientId && !lokalVard) {
    document.body.classList.add("ejklar");
    huvud.replaceChildren(h("div.tomruta", ikon("vin"), h("h1", "Vinskrubben"), h("p", "Kopplingen till OneDrive är inte klar än. Appen behöver ett program-ID från Microsoft innan den går att använda.")));
    return;
  }
  // Delat innehåll blir ett utkast direkt, så att det överlever en inloggning.
  const adress = new URL(location.href);
  const komFranDelning = adress.searchParams.has("delat");
  if (adress.search) { adress.search = ""; history.replaceState(null, "", adress); }
  let delat = null, delfel = false;
  try { delat = await hamtaDelningar(delningar); } catch { delfel = true; meddela("Det delade innehållet kunde inte läsas in.", { fel: true }); }
  if (delat) history.replaceState(null, "", lank("ny", delat.id));
  else if (komFranDelning && !delfel) meddela("Det delade kunde inte tas emot. Försök igen, eller lägg till det med plusknappen.", { fel: true });

  startplats.append(skapaStart(loggaIn));
  if (clientId) {
    const { skapaOneDrive } = await import("./store/onedrive.js");
    valjLagring(skapaOneDrive({ getBehorigheter: () => auth?.behorigheter() ?? [], hamtaToken: async (fornya) => { if (!auth) await kopplaOneDrive(); if (!auth) { const { IngenKontakt } = await import("./store/fel.js"); throw new IngenKontakt(); } return auth.hamtaToken(fornya); } }));
  } else {
    const { skapaLokal } = await import("./store/local.js");
    valjLagring(skapaLokal());
  }
  await lasFranEnheten();
  startaNavigering(visa, () => { if (!startplats.hidden) lamna(); raknaUtkast(); });
  $("laggtill").addEventListener("click", oppnaLaggTill);
  ritaBanderoll();
  document.body.classList.add("klar");
  navigator.storage?.persist?.().catch(() => {});
  await ansluta();
}
starta();
