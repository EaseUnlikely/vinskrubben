// Utkast: allt användaren skriver ligger på enheten tills posten verkligen är sparad.
import { t, utkastlager, fillager, andra, raknaInkorg, notera } from "./tillstand.js";
import { id } from "./dom.js";
import { filtyp, skapaMalsokvag, filandelse } from "./ren/sokvag.js";
import { skapaPost, delaTaggar, hittaLankar, sakerLank, harVinfalt, tomtVin, nyTid } from "./ren/modell.js";
import { StoreFel } from "./store/fel.js";

const tommaFalt = () => ({ title: "", category: "", subcategory: "", tags: "", text: "", note: "", links: "", wine: tomtVin(), ratings: {}, favorite: false, wantToTry: false, needsReview: false });

export async function nyttUtkast({ sort = "ny", filer = [], falt = {}, rord = {} } = {}) {
  const nu = new Date().toISOString();
  const u = { id: id("u"), sort, postId: id("p"), falt: { ...tommaFalt(), ...falt }, rord, filer: [], borttagna: [], cover: null, avlast: "", skapad: nu, andrad: nu };
  for (const f of filer) await laggTillFil(u, f);
  await utkastlager.spara(u.id, u);
  return u;
}

/** Lägger en fil i utkastet. Innehållet kopieras till enhetens lagring. */
export async function laggTillFil(u, fil) {
  const f = { id: id("f"), namn: fil.name || "", mime: fil.type || "", storlek: fil.size, uppladdad: null, mal: null, forsokt: false, text: "", status: "ny" };
  // En egen kopia: originalfilen kan försvinna eller ändras innan posten sparas.
  await fillager.spara(f.id, new Blob([await fil.arrayBuffer()], { type: fil.type }));
  u.filer.push(f);
  return f;
}
/** En fil som redan finns i OneDrive (inkorgen, eller en post utan text). */
export const befintligFil = (sokvag, extra = {}) => ({ id: id("f"), namn: sokvag.split("/").pop(), mime: "", uppladdad: sokvag, mal: null, forsokt: false, text: "", status: "ny", ...extra });

export const postTillFalt = (p) => ({
  title: p.title, category: p.category, subcategory: p.subcategory, tags: p.tags.join(", "), text: p.text, note: p.note, links: p.links.join("\n"),
  wine: { ...tomtVin(), ...p.wine }, ratings: { ...p.ratings }, favorite: p.favorite, wantToTry: p.wantToTry, needsReview: p.needsReview,
});

/** Utkast för en befintlig post. Finns ett sparat utkast återanvänds det. */
export async function utkastForPost(p, { las = false } = {}) {
  const nyckel = `post:${p.id}`;
  const gammalt = await utkastlager.las(nyckel);
  if (gammalt) return { u: gammalt, aterstallt: true };
  const nu = new Date().toISOString();
  const falt = postTillFalt(p);
  const u = { id: nyckel, sort: "andra", postId: p.id, falt, original: structuredClone(falt), rord: { title: true, category: true, text: !!p.text }, filer: [], borttagna: [], cover: p.cover, originalCover: p.cover, avlast: "", skapad: nu, andrad: nu };
  if (las) u.filer = p.files.filter((f) => ["image", "pdf", "text"].includes(f.type)).slice(0, 4).map((f) => befintligFil(f.path, { finnsIPosten: true }));
  return { u, aterstallt: false };
}

export const sparaPaEnheten = async (u) => { u.andrad = new Date().toISOString(); await utkastlager.spara(u.id, u); };

export async function kastaUtkast(u) {
  for (const f of u.filer) await fillager.taBort(f.id);
  await utkastlager.taBort(u.id);
}
export const allaUtkast = async () => (await utkastlager.alla()).sort((a, b) => b.andrad.localeCompare(a.andrad));

export const arAndrat = (u) => u.sort !== "andra" || u.filer.some((f) => !f.finnsIPosten) || u.borttagna.length > 0 || u.cover !== u.originalCover || JSON.stringify(u.falt) !== JSON.stringify(u.original);

/** Gör om länkfältet till adresser. Kastar om en rad inte är en webbadress. */
export function tolkaLankar(text) {
  const ut = [];
  for (const rad of String(text).split("\n").map((r) => r.trim()).filter(Boolean)) {
    const l = hittaLankar(rad);
    const enkel = l.length ? l : [/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(rad) ? sakerLank(`https://${rad}`) : null];
    if (!enkel[0]) throw new StoreFel(`"${rad.slice(0, 60)}" är inte en webbadress.`, { falt: "links" });
    ut.push(...enkel);
  }
  return [...new Set(ut)];
}

const rader = (s) => s.split("\n").map((r) => r.trim()).filter(Boolean);
/** Länkar som inte har ändrats lämnas som de är, även om de inte går att tolka. */
function tillPostfalt(f, orort = null) {
  const p = { ...f, title: f.title.trim(), tags: delaTaggar(f.tags), links: f.links === orort ? rader(f.links) : tolkaLankar(f.links), text: f.text.trim(), note: f.note.trim() };
  if (harVinfalt(f.category)) p.wine = Object.fromEntries(Object.entries(f.wine).map(([k, v]) => [k, String(v).trim()])); else delete p.wine;
  return p;
}

/**
 * Laddar upp filer som inte redan är uppladdade och sparar posten.
 * Varje steg skrivs till utkastet, så ett nytt försök fortsätter där det slutade.
 */
export async function sparaUtkast(u, vidSteg) {
  try { return await sparaAllt(u, vidSteg); } catch (e) {
    if (e?.name === "InloggningKravs" || e?.name === "IngenKontakt") notera(e);
    throw e;
  }
}
function lasFalt(u) {
  const falt = tillPostfalt(u.falt, u.original?.links);
  if (!falt.title) throw new StoreFel("Skriv en titel.", { falt: "title" });
  if (!falt.category) throw new StoreFel("Välj en kategori.", { falt: "category" });
  return falt;
}
/** Det som avgör om något har ändrats medan sparandet pågick. */
const avtryck = (u) => JSON.stringify([u.falt, u.cover, u.borttagna, u.filer.map((f) => f.id)]);

async function sparaAllt(u, vidSteg = () => {}) {
  let falt = lasFalt(u), n = 0;
  // Listan läses om varje varv, så att filer som läggs till under tiden också följer med.
  for (let f; (f = u.filer.find((x) => !x.uppladdad));) {
    n++;
    const antal = n - 1 + u.filer.filter((x) => !x.uppladdad).length;
    vidSteg(antal > 1 ? `Laddar upp fil ${n} av ${antal}…` : "Laddar upp…");
    const blob = await fillager.las(f.id);
    if (!blob) throw new StoreFel(`Filen ${f.namn || ""} finns inte längre på enheten. Ta bort den och lägg till den igen.`);
    f.mal ??= skapaMalsokvag({ titel: falt.title, originalnamn: f.namn, mime: f.mime, nummer: antal > 1 ? n : 0 });
    // Bröts förbindelsen förra gången kan filen ändå ha kommit fram.
    if (f.forsokt && (await t.store.fileSize(f.mal)) === blob.size) f.uppladdad = f.mal;
    else {
      f.forsokt = true;
      await sparaPaEnheten(u);
      f.uppladdad = await t.store.uploadFile(f.mal, blob);
    }
    await sparaPaEnheten(u);
  }
  vidSteg("Sparar…");
  falt = lasFalt(u);
  const sparat = avtryck(u);
  const nyaFiler = u.filer.filter((f) => !f.finnsIPosten && f.uppladdad).map((f) => ({ path: f.uppladdad, type: filtyp(f.uppladdad, f.mime), duplicates: [] }));
  const cover = (vald) => {
    const viaId = u.filer.find((f) => f.id === vald);
    return viaId ? viaId.uppladdad : vald;
  };
  const forstaBild = nyaFiler.find((f) => f.type === "image")?.path ?? null;

  await andra((index) => {
    const i = index.items.findIndex((p) => p.id === u.postId);
    if (u.sort === "andra") {
      if (i < 0) throw new StoreFel("Posten finns inte längre.");
      const p = index.items[i], original = tillPostfalt(u.original, u.original.links);
      // Bara det som ändrats i formuläret skrivs, så att andras ändringar i övriga fält finns kvar.
      for (const k of new Set([...Object.keys(original), ...Object.keys(falt)])) {
        if (JSON.stringify(falt[k]) === JSON.stringify(original[k])) continue;
        if (k === "ratings") {
          for (const namn of new Set([...Object.keys(original.ratings), ...Object.keys(falt.ratings)])) {
            if (falt.ratings[namn] === original.ratings[namn]) continue;
            if (falt.ratings[namn]) p.ratings[namn] = falt.ratings[namn]; else delete p.ratings[namn];
          }
        } else if (k === "wine" && falt.wine && original.wine && p.wine) {
          for (const v of Object.keys(falt.wine)) if (falt.wine[v] !== original.wine[v]) p.wine[v] = falt.wine[v];
        } else if (falt[k] === undefined) delete p[k]; else p[k] = falt[k];
      }
      p.files = p.files.filter((f) => !u.borttagna.includes(f.path));
      for (const f of nyaFiler) if (!p.files.some((x) => x.path === f.path)) p.files.push(f);
      if (u.cover !== u.originalCover) p.cover = cover(u.cover);
      if (p.cover && u.borttagna.includes(p.cover)) p.cover = null;
      p.cover ??= p.files.find((f) => f.type === "image")?.path ?? null;
      p.updatedAt = nyTid(p.updatedAt);
    } else {
      const p = skapaPost({ ...falt, files: nyaFiler, cover: cover(u.cover) ?? forstaBild }, { id: u.postId });
      if (i >= 0) index.items[i] = { ...p, createdAt: index.items[i].createdAt, updatedAt: nyTid(index.items[i].updatedAt) }; else index.items.push(p);
    }
  });
  // Har något hunnit ändras efter att posten skrevs ligger utkastet kvar, så att det går att spara igen.
  if (avtryck(u) === sparat) await kastaUtkast(u); else await sparaPaEnheten(u);
  raknaInkorg().catch(() => {});
  return u.postId;
}

/** Tar emot det som delats till appen via service workern. */
export async function hamtaDelningar(delningar) {
  const nycklar = await delningar.nycklar();
  let sista = null;
  for (const k of nycklar) {
    const d = await delningar.las(k);
    if (d) {
      const hela = [d.title, d.text, d.url].filter(Boolean).join("\n");
      const lankar = hittaLankar(hela);
      let text = String(d.text ?? "");
      for (const l of hittaLankar(text)) text = text.split(l).join("");
      text = text.replace(/https?:\/\/\S+/g, "").trim();
      const titel = String(d.title ?? "").trim();
      // Med en bild är texten oftast en hälsning. Den blir anteckning, och bilden får ge titeln.
      const note = d.filer?.length ? text : "";
      if (note) text = "";
      const enrad = !titel && text && !text.includes("\n") && text.length <= 90;
      const filer = (d.filer ?? []).map((f) => new File([f.blob], f.namn || `delad.${filandelse(f.namn) || "jpg"}`, { type: f.blob.type || f.mime || "" }));
      const title = /^https?:/.test(titel) ? "" : titel || (enrad ? text : "");
      const brod = enrad || text === titel ? "" : text;
      sista = await nyttUtkast({ sort: filer.length ? "bild" : lankar.length ? "lank" : "text", filer,
        falt: { title, text: brod, note, links: lankar.join("\n") }, rord: { ...(title && { title: true }), ...(brod && { text: true }) } });
    }
    await delningar.taBort(k);
  }
  return sista;
}
