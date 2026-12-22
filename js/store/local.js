// Lokal lagring via verktyg/server.mjs. Används bara på localhost när clientId är tom.
import { ConflictError, FinnsInte, IngenKontakt, StoreFel, medBadaFormer } from "./fel.js";
import { normaliseraIndex, tomtIndex } from "../ren/modell.js";
import { kravSkrivbar, kontrolleraSokvag, filtyp, arHeic, andraFormen } from "../ren/sokvag.js";

export function skapaLokal({ bas = new URL("api/", document.baseURI).href, hamta = (...a) => fetch(...a) } = {}) {
  const adress = (sokvag) => `${bas}file?path=${encodeURIComponent(kontrolleraSokvag(sokvag))}`;
  async function anropa(url, val = {}) {
    let svar;
    try { svar = await hamta(url, { cache: "no-store", ...val }); } catch { throw new IngenKontakt(); }
    if (svar.ok) return svar;
    if (svar.status === 412 || svar.status === 409) throw new ConflictError();
    if (svar.status === 404) throw new FinnsInte();
    throw new StoreFel(`Testservern svarade med fel ${svar.status}.`, { status: svar.status });
  }
  // Adressen ges direkt utom när filnamnet kan finnas i två former. Då kontrolleras vilken som finns.
  const finnsSom = (sokvag) => (andraFormen(sokvag) ? medBadaFormer(sokvag, async (s) => { await anropa(adress(s), { method: "HEAD" }); return adress(s); }) : adress(sokvag));
  return {
    namn: "local",
    async loadIndex({ kandEtag = null } = {}) {
      let svar;
      try { svar = await anropa(`${bas}index`); } catch (e) {
        if (e instanceof FinnsInte) return { index: tomtIndex(), etag: null, saknas: true };
        throw e;
      }
      const etag = svar.headers.get("ETag");
      if (kandEtag && etag === kandEtag) { await svar.body?.cancel(); return { oforandrad: true, etag }; }
      let data;
      try { data = await svar.json(); } catch { throw new StoreFel("Indexfilen går inte att tolka. Inget har ändrats."); }
      return { index: normaliseraIndex(data), etag };
    },
    async saveIndex(index, etag) {
      const svar = await anropa(`${bas}index`, {
        method: "PUT", body: JSON.stringify(index),
        headers: { "Content-Type": "application/json", ...(etag ? { "If-Match": etag } : { "If-None-Match": "*" }) },
      });
      return svar.headers.get("ETag");
    },
    async getFile(sokvag) { return (await medBadaFormer(sokvag, (s) => anropa(adress(s)))).blob(); },
    async getThumbnail(sokvag) {
      if (filtyp(sokvag) !== "image" || arHeic(sokvag)) throw new FinnsInte("Ingen miniatyr.");
      return finnsSom(sokvag);
    },
    async uploadFile(sokvag, blob) {
      kravSkrivbar(sokvag);
      const svar = await anropa(`${bas}upload?path=${encodeURIComponent(sokvag)}`, {
        method: "POST", body: blob, headers: { "Content-Type": "application/octet-stream" },
      });
      return (await svar.json()).path;
    },
    async listFiles() { return (await (await anropa(`${bas}list`)).json()).files; },
    async openOriginal(sokvag) { return finnsSom(sokvag); },
    /** Storlek i byte, eller null om filen inte finns. */
    async fileSize(sokvag) {
      try { return Number((await anropa(adress(sokvag), { method: "HEAD" })).headers.get("Content-Length")); } catch (e) {
        if (e instanceof FinnsInte) return null;
        throw e;
      }
    },
  };
}
