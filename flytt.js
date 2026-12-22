// Tar bort inloggningen och receptkopian som den gamla appen lämnat på enheten.
// Osparade utkast och varor raderas aldrig härifrån utan att användaren själv trycker på knappen.
const PROGRAM = "cefccfd5-2399-4fc7-bf07-46be14a5e11f";
const lofte = (r) => new Promise((klar, fel) => { r.onsuccess = () => klar(r.result); r.onerror = () => fel(r.error); });
const radera = (namn) => new Promise((klar) => { const r = indexedDB.deleteDatabase(namn); r.onsuccess = r.onerror = r.onblocked = () => klar(); });
const el = (tagg, text) => { const e = document.createElement(tagg); if (text) e.textContent = text; return e; };

/** Öppnar databasen bara om den redan finns. */
const oppna = () => new Promise((klar) => {
  const r = indexedDB.open("vinskrubben");
  r.onupgradeneeded = () => r.transaction.abort();
  r.onsuccess = () => klar(r.result);
  r.onerror = r.onblocked = () => klar(null);
});

function glomInloggning() {
  for (const lager of [localStorage, sessionStorage]) for (const k of Object.keys(lager)) if (/^(msal|vinskrubben)\./.test(k) || k.includes(PROGRAM)) lager.removeItem(k);
  document.cookie = "msal.cache.encryption=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; secure; samesite=none";
}

async function stada() {
  glomInloggning();
  await radera("msal.db");
  for (const n of await globalThis.caches?.keys() ?? []) if (/^(skal|vendor)-/.test(n)) await caches.delete(n);
  for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) if (r.scope === new URL("./", location.href).href) await r.unregister();
  const db = await oppna();
  if (!db) return;
  const skriv = db.transaction("kv", "readwrite").objectStore("kv");
  await lofte(skriv.delete("index")); await lofte(skriv.delete("reserv"));
  const lager = (n) => db.transaction(n).objectStore(n);
  const utkast = await lofte(lager("utkast").getAll());
  const varor = ((await lofte(lager("kv").get("inkop"))) ?? []).filter((v) => v.text && !v.deleted && !v.done);
  if (!utkast.length && !varor.length) { db.close(); await radera("vinskrubben"); await radera("vinskrubben-delning"); return; }

  const ruta = document.getElementById("kvar");
  ruta.append(el("h2", "Det här hann inte sparas"), el("p", "Det finns bara på den här enheten. Kopiera det du vill ha kvar till den nya appen."));
  for (const u of utkast) {
    const f = u.falt ?? {}, a = el("article");
    a.append(el("strong", f.title || "Utan titel"), [f.text, f.note, f.links].filter(Boolean).map((x) => `\n${x}`).join(""));
    for (const fil of u.filer ?? []) {
      const blob = await lofte(lager("filer").get(fil.id));
      if (blob) { const l = el("a", `Spara ${fil.namn || "bilden"}`); l.href = URL.createObjectURL(blob); l.download = fil.namn || "bild.jpg"; a.append(l); }
    }
    ruta.append(a);
  }
  if (varor.length) { const a = el("article"); a.append(el("strong", "Inköpslistan"), varor.map((v) => `\n${v.text}`).join("")); ruta.append(a); }
  const b = el("button", "Jag är klar, ta bort det här");
  b.addEventListener("click", async () => {
    if (!confirm("Ta bort det som inte hann sparas? Det går inte att ångra.")) return;
    db.close(); await radera("vinskrubben"); await radera("vinskrubben-delning"); ruta.hidden = true;
    document.getElementById("status").textContent = "Den gamla appen är borttagen från enheten.";
  });
  ruta.append(b); ruta.hidden = false;
}
stada().catch(() => { document.getElementById("status").textContent = "Allt kunde inte städas bort. Ladda om sidan för att försöka igen."; });
