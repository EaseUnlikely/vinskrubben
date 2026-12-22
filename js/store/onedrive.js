// OneDrive via Microsoft Graph. Hämtar token genom funktionen hamtaToken, så att modulen går att testa utan MSAL.
import { ConflictError, FinnsInte, IngenKontakt, InloggningKravs, StoreFel, medBadaFormer } from "./fel.js";
import { normaliseraIndex, tomtIndex } from "../ren/modell.js";
import { kodaSokvag, kravSkrivbar, kontrolleraSokvag, filtyp, arHeic, filnamn } from "../ren/sokvag.js";

const GRAPH = "https://graph.microsoft.com/v1.0";
const INDEX = "_app/index.json";
const LITEN = 4 * 1024 * 1024;
const BIT = 10 * 320 * 1024; // måste vara en multipel av 320 KiB
const OMFORSOK = 4;
const TID_KORT = 20000, TID_LANG = 120000; // längsta väntan på ett svar, i ms
const LANGSTA_PAUS = 60000;

/**
 * @param hamtaToken (fornya: boolean) => Promise<string>
 * @param getBehorigheter () => string[], det Microsoft faktiskt har beviljat
 * @param hamta      ersättning för fetch i tester
 * @param vanta      (ms) => Promise, ersättning i tester
 */
export function skapaOneDrive({ hamtaToken, getBehorigheter = () => [], hamta = (...a) => fetch(...a),
  vanta = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  // Appens egen mapp, normalt Appar/Vinskrubben. Behörigheten gäller bara den.
  const rot = `${GRAPH}/me/drive/special/approot`;
  const post = (sokvag) => `${rot}:/${kodaSokvag(sokvag)}`;

  /** fetch med tidsgräns. Utan den kan en hängande läsning stoppa allt sparande. */
  async function hamtaMedTid(url, val, ms) {
    let tid;
    const slut = new Promise((_, fel) => { tid = setTimeout(() => fel(new IngenKontakt("OneDrive svarar inte. Försök igen.")), ms); });
    try { return await Promise.race([hamta(url, { ...val, signal: AbortSignal.timeout(ms) }), slut]); } catch { throw new IngenKontakt(); } finally { clearTimeout(tid); }
  }

  const vantetid = (svar, n) => {
    const h = svar?.headers.get("Retry-After");
    const s = h ? (/^\d+$/.test(h) ? Number(h) : (Date.parse(h) - Date.now()) / 1000) : NaN;
    return Math.max(Number.isFinite(s) ? s * 1000 : 700 * 2 ** n, 300);
  };

  async function felUr(svar) {
    let kod = "";
    try { kod = (await svar.json())?.error?.code ?? ""; } catch { /* tomt svar */ }
    if (svar.status === 412 || svar.status === 409) return new ConflictError();
    if (svar.status === 404) return new FinnsInte();
    if (svar.status === 401) return new InloggningKravs();
    if (svar.status === 507) return new StoreFel("OneDrive är fullt.", { status: 507 });
    if (svar.status === 403) return new StoreFel("OneDrive nekade åtkomst.", { status: 403, kod });
    if (svar.status === 429) return new StoreFel("OneDrive är överbelastat just nu. Försök igen om en stund.", { status: 429 });
    return new StoreFel(`OneDrive svarade med fel ${svar.status}${kod ? ` (${kod})` : ""}.`, { status: svar.status, kod });
  }

  /** Anrop till Graph med token. 401 ger ett försök med ny token, 429 och 5xx väntar och försöker igen. */
  async function graph(url, { kommitFram = null, ...val } = {}) {
    if (!url.startsWith(`${GRAPH}/`)) throw new StoreFel("Oväntad adress från OneDrive.");
    let fornyad = false;
    for (let n = 0; ; n++) {
      const token = await hamtaToken(fornyad);
      let svar;
      svar = await hamtaMedTid(url, { ...val, cache: "no-store", credentials: "omit", headers: { ...val.headers, Authorization: `Bearer ${token}` } }, val.method === "PUT" ? TID_LANG : TID_KORT);
      if (svar.ok) return svar;
      if (svar.status === 401 && !fornyad) { fornyad = true; continue; }
      if ((svar.status === 429 || [500, 502, 503, 504].includes(svar.status)) && n < OMFORSOK - 1 && vantetid(svar, n) <= LANGSTA_PAUS) {
        await vanta(vantetid(svar, n));
        const klar = kommitFram && svar.status !== 429 ? await kommitFram() : null;
        if (klar) return { ok: true, json: async () => klar };
        continue;
      }
      throw await felUr(svar);
    }
  }

  const metadata = async (sokvag) => (await graph(post(sokvag))).json();

  /** Förauktoriserade adresser hämtas utan Authorization-huvud. */
  async function laddaNer(meta) {
    const url = meta["@microsoft.graph.downloadUrl"] ?? meta["@content.downloadUrl"];
    if (!url || !url.startsWith("https://")) throw new StoreFel("OneDrive gav ingen nedladdningsadress.");
    for (let n = 0; ; n++) {
      let svar;
      svar = await hamtaMedTid(url, { cache: "no-store", credentials: "omit" }, TID_LANG);
      if (svar.ok) return svar;
      if ((svar.status === 429 || svar.status >= 500) && n < OMFORSOK - 1 && vantetid(svar, n) <= LANGSTA_PAUS) { await vanta(vantetid(svar, n)); continue; }
      throw svar.status === 401 ? new StoreFel("Nedladdningsadressen har gått ut. Försök igen.") : await felUr(svar);
    }
  }

  async function laddaUppStor(sokvag, blob) {
    const session = await (await graph(`${post(sokvag)}:/createUploadSession`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename", name: filnamn(sokvag) } }),
    })).json();
    if (!session.uploadUrl?.startsWith("https://")) throw new StoreFel("OneDrive gav ingen uppladdningsadress.");
    let start = 0, fel = 0;
    for (;;) {
      const slut = Math.min(start + BIT, blob.size);
      let svar = null;
      try {
        svar = await hamtaMedTid(session.uploadUrl, { method: "PUT", credentials: "omit", body: blob.slice(start, slut),
          headers: { "Content-Range": `bytes ${start}-${slut - 1}/${blob.size}` } }, TID_LANG);
      } catch { /* försök igen nedan */ }
      if (svar?.status === 200 || svar?.status === 201) return svar.json();
      if (svar?.status === 202) {
        const nasta = parseInt((await svar.json()).nextExpectedRanges?.[0] ?? "", 10);
        start = Number.isFinite(nasta) ? nasta : slut;
        fel = 0;
        continue;
      }
      // Adressen är förauktoriserad. 401 betyder att den har gått ut, inte att användaren är utloggad.
      if (svar?.status === 401) throw new StoreFel("Uppladdningen tog för lång tid. Försök igen.", { status: 401 });
      if (svar && svar.status !== 429 && svar.status !== 416 && svar.status < 500) throw await felUr(svar);
      if (++fel >= OMFORSOK || vantetid(svar, fel) > LANGSTA_PAUS) throw svar ? await felUr(svar) : new IngenKontakt("Uppladdningen avbröts. Försök igen.");
      await vanta(vantetid(svar, fel));
      // Fråga var uppladdningen ska fortsätta.
      try {
        const lage = await (await hamtaMedTid(session.uploadUrl, { credentials: "omit" }, TID_KORT)).json();
        const nasta = parseInt(lage.nextExpectedRanges?.[0] ?? "", 10);
        if (Number.isFinite(nasta)) start = nasta;
      } catch { /* fortsätt från samma ställe */ }
    }
  }

  return {
    namn: "onedrive",
    async loadIndex({ kandEtag = null } = {}) {
      let meta;
      try { meta = await metadata(INDEX); } catch (e) {
        if (!(e instanceof FinnsInte)) throw e;
        await graph(rot).catch((x) => { if (!(x instanceof FinnsInte)) throw x; }); // första anropet skapar mappen
        return { index: tomtIndex(), etag: null, saknas: true };
      }
      if (kandEtag && meta.eTag === kandEtag) return { oforandrad: true, etag: meta.eTag };
      const svar = await laddaNer(meta);
      let data;
      try { data = await svar.json(); } catch { throw new StoreFel("Indexfilen går inte att tolka. Inget har ändrats."); }
      return { index: normaliseraIndex(data), etag: meta.eTag };
    },

    async saveIndex(index, etag) {
      // If-Match skyddar vid skrivningen. Kontrollen före gör att en konflikt upptäcks även om tjänsten skulle bortse från huvudet.
      let nuvarande = null;
      try { nuvarande = (await metadata(INDEX)).eTag; } catch (e) { if (!(e instanceof FinnsInte)) throw e; }
      if ((etag ?? null) !== nuvarande) throw new ConflictError();
      const svar = await graph(`${post(INDEX)}:/content${etag ? "" : "?@microsoft.graph.conflictBehavior=fail"}`, {
        method: "PUT", body: JSON.stringify(index),
        headers: { "Content-Type": "application/json", ...(etag ? { "If-Match": etag } : {}) },
      });
      return (await svar.json()).eTag;
    },

    async getFile(sokvag) { return (await laddaNer(await medBadaFormer(sokvag, metadata))).blob(); },

    async getThumbnail(sokvag) {
      const svar = await medBadaFormer(sokvag, async (s) => (await graph(`${post(s)}:/thumbnails?$select=large`)).json());
      const url = svar.value?.[0]?.large?.url;
      if (url?.startsWith("https://")) return url;
      // Nyss uppladdade bilder kan sakna miniatyr. Då visas originalet.
      if (filtyp(sokvag) === "image" && !arHeic(sokvag)) return URL.createObjectURL(await this.getFile(sokvag));
      throw new FinnsInte("Ingen miniatyr.");
    },

    async uploadFile(sokvag, blob) {
      kravSkrivbar(sokvag);
      // Ett serverfel kan komma efter att filen sparats. Jämför innehållet, så att den inte laddas upp två gånger.
      const kommitFram = async () => {
        try {
          const m = await metadata(sokvag);
          if (m.size !== blob.size) return null;
          const a = new Uint8Array(await (await laddaNer(m)).arrayBuffer()), b = new Uint8Array(await blob.arrayBuffer());
          return a.length === b.length && a.every((x, i) => x === b[i]) ? m : null;
        } catch { return null; }
      };
      const klar = blob.size <= LITEN
        ? await (await graph(`${post(sokvag)}:/content?@microsoft.graph.conflictBehavior=rename`, {
          method: "PUT", body: blob, kommitFram, headers: { "Content-Type": blob.type || "application/octet-stream" },
        })).json()
        : await laddaUppStor(sokvag, blob);
      const mapp = sokvag.slice(0, sokvag.lastIndexOf("/") + 1);
      return kontrolleraSokvag(mapp + (klar.name || filnamn(sokvag)));
    },

    async listFiles() {
      const filer = [];
      const ko = [""];
      const lasMapp = async (mapp) => {
        let url = `${mapp ? `${post(mapp)}:` : rot}/children?$top=200&$select=name,folder,file,package`;
        while (url) {
          let sida;
          try { sida = await (await graph(url)).json(); } catch (e) {
            if (e instanceof FinnsInte) return;
            throw e;
          }
          for (const x of sida.value) {
            const s = mapp ? `${mapp}/${x.name}` : x.name;
            if (x.folder) { if (s.toLowerCase() !== "_app") ko.push(s); } else filer.push(s);
          }
          url = sida["@odata.nextLink"];
        }
      };
      while (ko.length) await Promise.all(ko.splice(0, 4).map(lasMapp));
      return filer;
    },

    async openOriginal(sokvag) {
      const { webUrl } = await medBadaFormer(sokvag, metadata);
      if (!webUrl?.startsWith("https://")) throw new StoreFel("OneDrive gav ingen adress till filen.");
      return webUrl;
    },

    /**
     * Provar vad appen når utanför sin egen mapp. Inga namn lämnas vidare, bara antal.
     * Med full åtkomst måste roten minst visa mappen som appens mapp ligger i. En tom lista betyder alltså att OneDrive filtrerar.
     * @returns {{ dom: "bra"|"bred"|"oklart", antal: number|null, gamla: "nekas"|"syns"|"oklart", behorigheter: string[] }}
     */
    async kontrolleraAtkomst() {
      await graph(rot); // appens egen mapp ska finnas och gå att nå
      const prova = async (url) => {
        try { return { svar: await (await graph(url)).json() }; } catch (e) {
          if (e instanceof FinnsInte || e.status === 403) return { nekas: true };
          if (e instanceof IngenKontakt || e instanceof InloggningKravs) throw e;
          return {};
        }
      };
      const lista = await prova(`${GRAPH}/me/drive/root/children?$top=200&$select=id`);
      const mapp = await prova(`${GRAPH}/me/drive/root:/Vinskrubben?$select=id`);
      const antal = lista.nekas ? 0 : Array.isArray(lista.svar?.value) ? lista.svar.value.length : null;
      const gamla = mapp.nekas ? "nekas" : mapp.svar?.id ? "syns" : "oklart";
      const behorigheter = getBehorigheter().map((x) => x.split("/").pop());
      const forBred = behorigheter.some((x) => /^(Files|Sites)\./i.test(x) && !/^Files\.ReadWrite\.AppFolder$/i.test(x));
      const dom = forBred || antal > 1 || gamla === "syns" ? "bred" : antal === 0 && gamla === "nekas" ? "bra" : "oklart";
      return { dom, antal, gamla, behorigheter };
    },

    async fileSize(sokvag) {
      try { return (await metadata(sokvag)).size; } catch (e) {
        if (e instanceof FinnsInte) return null;
        throw e;
      }
    },
  };
}
