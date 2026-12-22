// Appens tillstånd: indexet, anslutningen och allt sparande.
import { kv, utkastlager, fillager } from "./idb.js";
import { tomtIndex, arTomt, normaliseraIndex, nyTid, hittaInkorg } from "./ren/modell.js";
import { slaIhopIndex } from "./ren/sammanslag.js";
import { slaIhopInkop, normaliseraInkop, glomGamla } from "./ren/inkop.js";
import { anvandLagring } from "./bilder.js";
import { IngenKontakt, InloggningKravs, StoreFel } from "./store/fel.js";

export const t = {
  store: null, index: tomtIndex(), etag: null,
  harIndex: false, // ett index har lästs, från molnet eller från enheten
  farskt: false, // indexet är läst från molnet i den här sessionen
  saknas: false, // filen finns inte i molnet
  laddar: false, offline: !navigator.onLine, utloggad: false, fel: "",
  inkorg: null, senastLast: 0,
  vantande: [], // varor på inköpslistan som ännu inte är sparade i OneDrive
  reserv: null, // {antal, tid} när enheten har en undanlagd kopia
};
const lyssnare = new Set();
export const lyssna = (fn) => { lyssnare.add(fn); return () => lyssnare.delete(fn); };
export const andrat = (vad = "status") => { for (const fn of lyssnare) fn(vad); };

export function valjLagring(store) { t.store = store; anvandLagring(store); }
export const post = (id) => t.index.items.find((p) => p.id === id);

export async function lasFranEnheten() {
  try {
    const s = await kv.las("index");
    if (s?.index) { t.index = normaliseraIndex(s.index); t.etag = s.etag; t.harIndex = true; andrat("index"); }
  } catch { /* trasig kopia: läs från molnet i stället */ }
  t.vantande = normaliseraInkop(await kv.las("inkop").catch(() => []));
  if (t.vantande.length) andrat("inkop");
  await lasReserv();
}
async function lasReserv() {
  const r = await kv.las("reserv").catch(() => null);
  t.reserv = r?.index?.items?.length ? { antal: r.index.items.filter((p) => !p.deleted).length, tid: r.tid } : null;
}
/** Lägger undan enhetens kopia. En kopia som redan finns fylls på, den ersätts aldrig av en mindre. */
async function laggUndan(index) {
  const gammal = await kv.las("reserv").catch(() => null);
  await kv.spara("reserv", { index: gammal?.index ? slaIhopIndex(gammal.index, index) : index, tid: new Date().toISOString() });
  await lasReserv();
}
const sparaPaEnheten = () => kv.spara("index", { index: t.index, etag: t.etag }).catch(() => {});

/** Tolkar fel till appens status. */
export function notera(e) {
  if (e?.name === "IngenKontakt") t.offline = true;
  else if (e?.name === "InloggningKravs") t.utloggad = true;
  andrat();
}
function kontaktOk() { if (t.offline || t.utloggad || t.fel) { t.offline = false; t.utloggad = false; t.fel = ""; andrat(); } }

// Läsningar och skrivningar av indexet körs en i taget.
let ko = Promise.resolve();
const iKo = (fn) => { const jobb = ko.then(fn); ko = jobb.catch(() => {}); return jobb; };

let laddning = null;
export function lasOm() {
  return (laddning ??= iKo(async () => {
    t.laddar = true; andrat();
    try {
      const svar = await t.store.loadIndex({ kandEtag: t.harIndex ? t.etag : null });
      if (!svar.oforandrad) {
        // Försvinner eller töms filen i molnet sparas enhetens kopia undan, så att den går att återställa.
        if (arTomt(svar.index) && !arTomt(t.index)) await laggUndan(t.index);
        t.index = svar.index; t.etag = svar.etag;
        await sparaPaEnheten();
      }
      t.saknas = !!svar.saknas; t.harIndex = true; t.farskt = true; t.senastLast = Date.now();
      kontaktOk();
      if (!svar.oforandrad) andrat("index");
      return true;
    } catch (e) {
      if (e.name !== "IngenKontakt" && e.name !== "InloggningKravs") t.fel = e.message;
      notera(e);
      return false;
    } finally { t.laddar = false; laddning = null; andrat(); }
  }));
}

/**
 * Ändrar indexet och sparar i molnet. andring(index) får en egen kopia att ändra i.
 * Vid konflikt läses indexet om, slås ihop och sparas igen, högst tre gånger.
 * Misslyckas det är det gamla tillståndet kvar och felet kastas vidare.
 */
export function andra(andring) {
  return iKo(async () => {
    if (!t.store) throw new StoreFel("Appen är inte kopplad till någon lagring.");
    if (!t.harIndex) throw t.utloggad ? new InloggningKravs("Du behöver logga in först.") : t.offline ? new IngenKontakt() : new StoreFel("Innehållet är inte hämtat än. Vänta en stund och försök igen.");
    let bas = t.index, etag = t.etag, nytt = structuredClone(bas), nyEtag;
    andring(nytt);
    nytt.updatedAt = nyTid(bas.updatedAt);
    try {
      for (let forsok = 0; ; forsok++) {
        try { nyEtag = await t.store.saveIndex(nytt, etag); break; } catch (e) {
          if (e.name !== "ConflictError" || forsok >= 3) throw e;
          const farskt = await t.store.loadIndex();
          // Senaste versionen av varje post vinner. Sedan görs vår ändring om på den, så att
          // någon annans ändring i ett annat fält på samma post inte försvinner.
          nytt = structuredClone(slaIhopIndex(farskt.index, bas, farskt.saknas ? null : bas));
          andring(nytt);
          nytt.updatedAt = nyTid(nytt.updatedAt);
          bas = farskt.index; etag = farskt.etag;
        }
      }
    } catch (e) { notera(e); throw e; }
    // Behåll oförändrade objekt, så att sökningens minne gäller även efter en ändring.
    const gamla = new Map(t.index.items.map((p) => [p.id, p]));
    nytt.items = nytt.items.map((p) => { const g = gamla.get(p.id); return g && g.updatedAt === p.updatedAt && JSON.stringify(g) === JSON.stringify(p) ? g : p; });
    t.index = nytt; t.etag = nyEtag; t.saknas = false; t.farskt = true; t.senastLast = Date.now();
    await sparaPaEnheten();
    kontaktOk();
    andrat("index");
    return nytt;
  });
}

/** Ändrar en post. andring(post) ändrar i en kopia. */
export const andraPost = (id, andring) => andra((index) => {
  const p = index.items.find((x) => x.id === id);
  if (!p) throw new StoreFel("Posten finns inte längre.");
  andring(p);
  p.updatedAt = nyTid(p.updatedAt);
});

/** Lägger ett helt index i molnet. Går bara när molnets index saknas eller är tomt. */
export const importera = (data) => iKo(async () => {
  const nytt = normaliseraIndex(data);
  const nu = await t.store.loadIndex();
  if (!arTomt(nu.index)) throw new StoreFel("Det finns redan ett index med poster i OneDrive. Importen avbröts.");
  // Namn och dolda filer som redan lagts till behålls.
  nytt.people = [...new Set([...nytt.people, ...nu.index.people])];
  nytt.ignored = [...new Set([...nytt.ignored, ...nu.index.ignored])];
  nytt.shopping = slaIhopInkop(nu.index.shopping, nytt.shopping);
  const etag = await t.store.saveIndex(nytt, nu.etag);
  t.index = nytt; t.etag = etag; t.harIndex = true; t.farskt = true; t.saknas = false; t.inkorg = null;
  await sparaPaEnheten();
  kontaktOk();
  andrat("index");
  return nytt.items.length;
});

/** Slår ihop den undanlagda kopian med det som finns i molnet. Inget i molnet försvinner. */
export const aterstallReserv = () => iKo(async () => {
  const r = await kv.las("reserv");
  if (!r?.index) throw new StoreFel("Det finns ingen kopia att återställa.");
  const nu = await t.store.loadIndex();
  const nytt = slaIhopIndex(nu.index, normaliseraIndex(r.index));
  nytt.updatedAt = nyTid(nytt.updatedAt);
  const etag = await t.store.saveIndex(nytt, nu.etag);
  Object.assign(t, { index: nytt, etag, harIndex: true, farskt: true, saknas: false, inkorg: null });
  await sparaPaEnheten();
  await kv.taBort("reserv");
  await lasReserv();
  kontaktOk();
  andrat("index");
  return nytt.items.length;
});
export async function kastaReserv() { await kv.taBort("reserv"); await lasReserv(); andrat("index"); }

/* ---------- Inköpslistan ---------- */
/** Listan som den ser ut här: molnets varor och det som väntar på att sparas. */
export const inkopslista = (medBorttagna = false) => slaIhopInkop(t.index.shopping, t.vantande).filter((x) => medBorttagna || !x.deleted);

let inkopstid = 0, inkopsjobb = null;
/** Ändrar eller lägger till varor. Syns direkt, även utan nät, och skickas till OneDrive strax därefter. */
export async function andraInkop(varor) {
  t.vantande = slaIhopInkop(t.vantande, varor);
  andrat("inkop");
  await kv.spara("inkop", t.vantande).catch(() => {});
  clearTimeout(inkopstid);
  inkopstid = setTimeout(sparaInkop, 800); // flera snabba avbockningar blir ett sparande
}
/** Skickar det som väntar. Misslyckas det ligger ändringarna kvar på enheten till nästa försök. */
export function sparaInkop() {
  clearTimeout(inkopstid);
  return (inkopsjobb ??= (async () => {
    await null; // annars hinner jobbet bli klart innan det är tilldelat, och spärren släpper aldrig
    try {
      while (t.vantande.length) {
        if (!t.store || !t.harIndex || t.utloggad) return false;
        const skickat = t.vantande;
        await andra((i) => { i.shopping = glomGamla(slaIhopInkop(i.shopping, skickat)); });
        const tider = new Map(skickat.map((x) => [x.id, x.updatedAt]));
        t.vantande = t.vantande.filter((x) => tider.get(x.id) !== x.updatedAt);
        await kv.spara("inkop", t.vantande).catch(() => {});
        andrat("inkop");
      }
      return true;
    } catch { andrat("inkop"); return false; } finally { inkopsjobb = null; }
  })());
}

let inkorgslasning = null;
/** Läser fillistan. Filer som väntar i utkast räknas inte som nya. */
export function lasInkorg() {
  return (inkorgslasning ??= (async () => {
    try {
      t.filer = await t.store.listFiles();
      await raknaInkorg();
      kontaktOk();
    } catch (e) { notera(e); throw e; } finally { inkorgslasning = null; }
  })());
}
export async function raknaInkorg() {
  if (!t.filer) return;
  const iUtkast = (await utkastlager.alla()).flatMap((u) => u.filer.map((f) => f.uppladdad ?? f.mal).filter(Boolean));
  t.inkorg = hittaInkorg(t.index, t.filer, iUtkast);
  andrat("inkorg");
}

export async function rensaEnheten() {
  await kv.taBort("index");
  await kv.taBort("reserv");
  Object.assign(t, { index: tomtIndex(), etag: null, harIndex: false, farskt: false, inkorg: null, filer: null, reserv: null });
}
export { utkastlager, fillager };
