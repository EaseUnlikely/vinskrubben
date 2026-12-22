// En post: bilder, betyg, text, länkar och filer.
import { h, ikon, ikonknapp, knapp, datum, meddela } from "../dom.js";
import { t, post as hittaPost, andraPost } from "../tillstand.js";
import { kategorivag, gruppFor, sakerLank, VINFALT } from "../ren/modell.js";
import { filnamn, arHeic } from "../ren/sokvag.js";
import { miniatyr } from "../bilder.js";
import { ga, ersatt, fraga, tillbaka } from "../navigering.js";
import { sidhuvud, stjarnor, visaBild, visaPdfDialog, kor, tomruta } from "./delar.js";
import { valjUrval } from "./start.js";
import { tillInkop } from "./inkop.js";

export const VINNAMN = { producer: "Producent", country: "Land", region: "Region", grapes: "Druvor", vintage: "Årgång", price: "Pris", articleNo: "Artikelnummer" };
const WHISKYNAMN = { ...VINNAMN, producer: "Destilleri", grapes: "Råvara" };
const OLNAMN = { ...VINNAMN, producer: "Bryggeri", grapes: "Humle och malt" };
export const vinetikett = (kategori, f) => ({ whisky: WHISKYNAMN, ol: OLNAMN }[kategori] ?? VINNAMN)[f];

export function visaPost(id) {
  const p = hittaPost(id);
  if (!p || p.deleted) {
    return { titel: "Posten saknas", el: h("section", sidhuvud("Posten"), !p && !t.farskt && !t.offline && !t.utloggad && !t.fel ? h("p.laddar", { role: "status" }, "Hämtar innehållet…")
      : tomruta("fil", p ? "Posten är borttagen" : "Posten hittades inte", p ? "Den går att återställa i inställningarna." : "", knapp("Till startsidan", () => ersatt()))) };
  }
  const vaxla = (falt, namn, ikonnamn) => {
    const b = knapp(namn, () => {
      const nytt = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(nytt));
      kor(() => andraPost(id, (x) => { x[falt] = nytt; }), { aterstall: () => b.setAttribute("aria-pressed", String(!nytt)) });
    }, { ikon: ikonnamn, klass: "vaxel" });
    b.setAttribute("aria-pressed", String(p[falt]));
    return b;
  };

  const bilder = p.files.filter((f) => f.type === "image");
  if (p.cover) bilder.sort((a, b) => (b.path === p.cover) - (a.path === p.cover));
  const pdf = p.files.find((f) => f.type === "pdf");
  const galleri = bilder.length ? h("div.galleri", { class: bilder.length > 1 ? "galleri flera" : "galleri" }, bilder.map((f, i) => {
    const alt = bilder.length > 1 ? `${p.title}, bild ${i + 1} av ${bilder.length}` : p.title;
    return h("button.galleribild", { "aria-label": `Visa ${alt} i full storlek`, onclick: () => visaBild(f.path, alt) }, miniatyr(f.path, { alt, reserv: p.category }));
  })) : null;

  const testat = () => kor(async () => {
    await andraPost(id, (x) => { x.wantToTry = false; });
    document.getElementById("betyg")?.scrollIntoView({ block: "center" });
    meddela("Flyttad från Att testa. Sätt gärna ett betyg.", { knapp: "Ångra", gor: () => kor(() => andraPost(id, (x) => { x.wantToTry = true; })) });
  });
  const betyg = h("section.ruta", { id: "betyg" }, h("h2", "Betyg"), t.index.people.length
    ? t.index.people.map((namn) => stjarnor(namn, p.ratings[namn], (v, ater) => kor(() => andraPost(id, (x) => { if (v) x.ratings[namn] = v; else delete x.ratings[namn]; }), { aterstall: ater })))
    : h("p", "Lägg till vilka som sätter betyg i ", h("a", { href: "#/installningar" }, "inställningarna"), "."));

  const vin = p.wine && VINFALT.filter((f) => p.wine[f]);
  const el = h("article.post",
    sidhuvud("", ikonknapp("penna", "Ändra", () => ga("post", id, "andra"))),
    p.needsReview && h("div.notis", ikon("varning"), h("p", h("strong", "Behöver kollas. "), p.note ? "Skälet står i anteckningen." : "Någon uppgift är osäker."),
      knapp("Markera som kollad", () => kor(() => andraPost(id, (x) => { x.needsReview = false; }), { klart: "Markerad som kollad." }), { klass: "liten" })),
    p.wantToTry && h("div.notis", ikon("bokmarke", "fylld"), h("p", h("strong", "Att testa. "), "Tryck när du har provat."), knapp("Har testat", testat, { klass: "liten primar" })),
    galleri,
    h("div.posthuvud", h("h1", p.title),
      h("p.under", kategorivag(p.category).map((namn, i, alla) => [i > 0 && " · ", h("a", { href: "#/", onclick: () => valjUrval(i === alla.length - 1 ? { kategori: p.category } : { grupp: gruppFor(p.category) }) }, namn)]),
        p.subcategory && [" · ", h("a", { href: "#/", onclick: () => valjUrval({ kategori: p.category, underkategori: p.subcategory }) }, p.subcategory)]),
      p.tags.length > 0 && h("div.chips", p.tags.map((x) => h("a.chip", { href: "#/", onclick: () => valjUrval({ tagg: x }) }, `#${x}`))),
      h("div.knapprad.vanster", vaxla("favorite", "Favorit", "hjarta"), vaxla("wantToTry", "Att testa", "bokmarke"), p.category !== "kunskap" && knapp("Till inköpslistan", () => tillInkop(p), { ikon: "inkop" }), pdf && knapp("Visa PDF", () => visaPdfDialog(pdf.path, p.title), { ikon: "fil" }))),
    betyg,
    vin?.length > 0 && h("section.ruta", h("h2", "Uppgifter"), h("dl.uppgifter", vin.map((f) => [h("dt", vinetikett(p.category, f)), h("dd", p.wine[f])]))),
    h("section.ruta", h("h2", "Anteckning"), p.note ? h("p.brodtext", p.note) : h("p.svag", "Ingen anteckning än."), knapp(p.note ? "Ändra anteckningen" : "Skriv en anteckning", () => ga("post", id, "andra", "note"), { ikon: "penna", klass: "liten" })),
    p.text ? h("section.ruta", h("h2", "Text"), langText(p.text))
      : p.files.some((f) => ["image", "pdf", "text"].includes(f.type)) && h("section.ruta", h("h2", "Text"), h("p.svag", "Texten i filen är inte avläst, så den går inte att söka på."), knapp("Läs av texten", () => ga("post", id, "andra", "las"), { klass: "liten" })),
    p.links.length > 0 && h("section.ruta", h("h2", "Länkar"), h("ul.lista", p.links.map((l) => {
      const s = sakerLank(l);
      return h("li", s ? h("a.radlank", { href: s, target: "_blank", rel: "noopener noreferrer" }, ikon("lank"), h("span", h("strong", new URL(s).hostname.replace(/^www\./, "")), h("small", s))) : h("span", l));
    }))),
    p.files.length > 0 && filer(p),
    h("footer.postfot", h("p.svag", [p.createdAt && `Tillagd ${datum(p.createdAt)}`, p.updatedAt && p.updatedAt !== p.createdAt && `ändrad ${datum(p.updatedAt)}`].filter(Boolean).join(", ")),
      h("div.knapprad.vanster", knapp("Ändra", () => ga("post", id, "andra"), { ikon: "penna" }), knapp("Ta bort", () => taBort(p), { ikon: "papperskorg", klass: "farligtext" }))));
  return { titel: p.title, el };
}

/** Långa texter visas hopfällda. Resten läggs in först när man ber om det. */
const KORT = 1500;
function langText(text) {
  if (text.length <= KORT * 1.3) return h("div.brodtext", text);
  const kort = text.slice(0, KORT).replace(/\s+\S*$/, "");
  const ruta = h("div.brodtext", `${kort} …`);
  const b = h("button.knapp.liten", { "aria-expanded": "false", onclick: () => {
    const oppna = b.getAttribute("aria-expanded") === "false";
    b.setAttribute("aria-expanded", String(oppna));
    ruta.textContent = oppna ? text : `${kort} …`;
    b.textContent = oppna ? "Visa mindre" : "Visa mer";
    if (!oppna) b.scrollIntoView({ block: "center" });
  } }, "Visa mer");
  return [ruta, b];
}

function filer(p) {
  const d = h("details.ruta", { open: p.files.length <= 3 }, h("summary", h("h2", `Filer (${p.files.length})`)));
  const rader = p.files.map((f) => {
    // Adressen hämtas i förväg, så att en vanlig länk kan öppnas utan att stoppas som popup.
    const a = h("a.knapp.liten", { target: "_blank", rel: "noopener noreferrer" }, ikon("ut"), h("span", "Öppna original"));
    const hamta = async () => { try { a.href = await t.store.openOriginal(f.path); a.removeAttribute("aria-disabled"); return true; } catch { a.setAttribute("aria-disabled", "true"); return false; } };
    a.addEventListener("click", async (e) => {
      if (a.hasAttribute("href")) return;
      e.preventDefault();
      meddela((await hamta()) ? "Filen är klar att öppna. Tryck igen." : t.offline ? "Filen går inte att öppna utan nät." : "Filen hittades inte i OneDrive.", { fel: !a.hasAttribute("href") });
    });
    a.tabIndex = 0;
    return { hamta, li: h("li.filrad", h("div", h("strong", filnamn(f.path)), h("small", f.path.split("/").slice(0, -1).join(" / ")), f.duplicates.length > 0 && h("small", `${f.duplicates.length} identisk${f.duplicates.length > 1 ? "a kopior" : " kopia"} i OneDrive`)),
      h("div.knapprad.vanster", f.type === "pdf" && knapp("Visa", () => visaPdfDialog(f.path, filnamn(f.path)), { klass: "liten" }), f.type === "image" && !arHeic(f.path) && knapp("Visa", () => visaBild(f.path, filnamn(f.path)), { klass: "liten" }), a)) };
  });
  d.append(h("ul.lista", rader.map((r) => r.li)));
  let hamtat = false;
  const hamtaAlla = async () => { if (hamtat || !d.open) return; hamtat = true; for (const r of rader) if (!(await r.hamta()) && t.offline) break; };
  d.addEventListener("toggle", hamtaAlla);
  hamtaAlla();
  return d;
}

async function taBort(p) {
  if (!(await fraga("Ta bort posten?", `"${p.title}" försvinner ur Vinskrubben. Filerna ligger kvar i OneDrive, och posten går att återställa i inställningarna.`, "Ta bort", { farlig: true }))) return;
  try {
    await andraPost(p.id, (x) => { x.deleted = true; });
    tillbaka();
    meddela("Posten är borttagen.", { knapp: "Ångra", gor: () => kor(() => andraPost(p.id, (x) => { x.deleted = false; }), { klart: "Posten är tillbaka." }) });
  } catch (e) { meddela(e.message, { fel: true }); }
}
