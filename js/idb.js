// Lagring i webbläsaren: senaste indexet, utkast och mottagna delningar.
function oppna(namn, version, uppgradera) {
  let p = null;
  return () => (p ??= new Promise((klar, fel) => {
    const r = indexedDB.open(namn, version);
    r.onupgradeneeded = () => uppgradera(r.result);
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); p = null; }; r.result.onclose = () => { p = null; }; klar(r.result); };
    r.onerror = () => fel(r.error);
    r.onblocked = () => fel(new Error("Databasen är upptagen av en annan flik."));
  }).catch((e) => { p = null; throw e; }));
}
const huvud = oppna("vinskrubben", 1, (db) => { for (const s of ["kv", "utkast", "filer"]) db.createObjectStore(s); });
// Samma databas öppnas av service workern (sw.js). Ändra båda samtidigt.
const delning = oppna("vinskrubben-delning", 1, (db) => { db.createObjectStore("delningar", { autoIncrement: true }); });

async function kor(db, lager, lage, fn) {
  const d = await db();
  return new Promise((klar, fel) => {
    const t = d.transaction(lager, lage);
    const r = fn(t.objectStore(lager));
    t.oncomplete = () => klar(r?.result);
    t.onerror = t.onabort = () => fel(t.error ?? new Error("Kunde inte spara på enheten."));
  });
}
const lager = (db, namn) => ({
  las: (k) => kor(db, namn, "readonly", (s) => s.get(k)),
  alla: () => kor(db, namn, "readonly", (s) => s.getAll()),
  nycklar: () => kor(db, namn, "readonly", (s) => s.getAllKeys()),
  spara: (k, v) => kor(db, namn, "readwrite", (s) => s.put(v, k)),
  taBort: (k) => kor(db, namn, "readwrite", (s) => s.delete(k)),
});
export const kv = lager(huvud, "kv");
export const utkastlager = lager(huvud, "utkast");
export const fillager = lager(huvud, "filer");
export const delningar = lager(delning, "delningar");
