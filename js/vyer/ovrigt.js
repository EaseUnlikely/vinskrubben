// Lägg till-menyn, inkorgen, utkasten och inställningarna.
import { h, ikon, ikonknapp, knapp, meddela, datum, felmeddelande } from "../dom.js";
import { t, andra, andraPost, lasInkorg, lasOm, importera, rensaEnheten, aterstallReserv, kastaReserv } from "../tillstand.js";
import { oppnaDialog, ga, fraga, lank } from "../navigering.js";
import { nyttUtkast, befintligFil, allaUtkast, kastaUtkast, sparaPaEnheten } from "../utkast.js";
import { arTomt, KATEGORIER } from "../ren/modell.js";
import { filnamn, mappnamn, filtyp } from "../ren/sokvag.js";
import { miniatyr } from "../bilder.js";
import { sidhuvud, tomruta, kor } from "./delar.js";
import { FILTYPER } from "./formular.js";

/* ---------- Lägg till ---------- */
export function oppnaLaggTill() {
  let igang = false;
  const starta = async (val) => {
    if (igang) return;
    igang = true;
    try { const u = await nyttUtkast(val); await ga("ny", u.id); } catch { igang = false; meddela("Filen kunde inte läsas in. Kontrollera att det finns plats på enheten.", { fel: true }); }
  };
  const fil = (text, under, ikonnamn, egenskaper) => {
    const i = h("input.dold", { type: "file", ...egenskaper, onchange: () => { if (i.files.length) starta({ sort: "bild", filer: [...i.files] }); } });
    return h("label.val", ikon(ikonnamn), h("span", h("strong", text), h("small", under)), i);
  };
  const val = (text, under, ikonnamn, sort) => h("button.val", { onclick: () => starta({ sort }) }, ikon(ikonnamn), h("span", h("strong", text), h("small", under)));
  oppnaDialog({ titel: "Lägg till", klass: "ark", bygg: () => h("div.valen",
    fil("Ta foto", "Etikett, recept eller sida", "kamera", { accept: "image/*", capture: "environment" }),
    fil("Välj bild eller fil", "Skärmdump, foto eller PDF", "bild", { accept: FILTYPER, multiple: true }),
    val("Klistra in länk", "Från en webbplats", "lank", "lank"), val("Skriv själv", "Titel och text", "penna", "text")) });
}

/* ---------- Inkorg ---------- */
export function visaInkorg() {
  const kropp = h("div");
  const uppdatera = ikonknapp("uppdatera", "Läs om inkorgen", () => hamta());
  const el = h("section", sidhuvud("Inkorg", uppdatera), h("p.svag", "Filer som ligger i appens mapp i OneDrive men ännu inte hör till någon post."), kropp);
  async function hamta() {
    uppdatera.disabled = true;
    if (!t.inkorg) kropp.replaceChildren(h("p.laddar", { role: "status" }, "Letar efter nya filer…"));
    try { await lasInkorg(); } catch (e) { if (!t.inkorg) kropp.replaceChildren(tomruta("varning", "Inkorgen kunde inte läsas", felmeddelande(e), knapp("Försök igen", hamta))); else meddela(felmeddelande(e), { fel: true }); }
    uppdatera.disabled = false;
  }
  let visat = 60;
  function rita() {
    if (!t.inkorg) return;
    const dolda = t.index.ignored;
    kropp.replaceChildren(
      t.inkorg.length ? h("ul.lista.filista", t.inkorg.slice(0, visat).map(rad)) : tomruta("bock", "Inkorgen är tom", "Lägg filer i appens mapp i OneDrive, Apps/Vinskrubben, så dyker de upp här."),
      ...(t.inkorg.length > visat ? [knapp(`Visa fler (${t.inkorg.length - visat} kvar)`, () => { visat += 60; rita(); })] : []),
      ...(dolda.length ? [h("details.ruta", h("summary", h("h2", `Dolda filer (${dolda.length})`)), h("ul.lista", dolda.map((s) => h("li.filrad", h("div", h("strong", filnamn(s)), h("small", mappnamn(s))), knapp("Visa igen", () => kor(() => andra((i) => { i.ignored = i.ignored.filter((x) => x !== s); })), { klass: "liten" })))))] : []));
  }
  const rad = (s) => h("li.filrad.medbild", miniatyr(["image", "pdf"].includes(filtyp(s)) ? s : null, { reserv: filtyp(s) === "image" ? "bild" : "fil" }),
    h("div", h("strong", filnamn(s)), h("small", mappnamn(s) || "Vinskrubben"),
      h("div.knapprad.vanster", knapp("Läs av och spara", async () => {
        const u = await nyttUtkast({ sort: "fil" });
        u.filer.push(befintligFil(s));
        await sparaPaEnheten(u);
        ga("ny", u.id);
      }, { klass: "liten primar" }), knapp("Dölj", () => kor(() => andra((i) => { if (!i.ignored.includes(s)) i.ignored.push(s); }), { klart: "Filen är dold." }), { klass: "liten" }))));
  rita();
  hamta();
  return { titel: "Inkorg", el, vid: (vad) => { if (vad === "inkorg") rita(); } };
}

/* ---------- Utkast ---------- */
export async function visaUtkast() {
  const kropp = h("div");
  async function rita() {
    const alla = await allaUtkast();
    kropp.replaceChildren(alla.length ? h("ul.lista.filista", alla.map((u) => h("li.filrad", h("div", h("strong", u.falt.title || (u.sort === "lank" ? "Länk utan titel" : "Utan titel")), h("small", `${u.sort === "andra" ? "Ändring" : "Ny post"}, ${datum(u.andrad)}`)),
      h("div.knapprad.vanster", h("a.knapp.liten.primar", { href: u.sort === "andra" ? lank("post", u.postId, "andra") : lank("ny", u.id) }, "Fortsätt"),
        knapp("Kasta", async () => { if (await fraga("Kasta utkastet?", "Det du skrivit och lagt till tas bort från enheten.", "Kasta", { farlig: true })) { await kastaUtkast(u); rita(); } }, { klass: "liten" })))))
      : tomruta("utkast", "Inga utkast", "Det du börjar skriva sparas här tills det är klart."));
  }
  await rita();
  return { titel: "Utkast", el: h("section", sidhuvud("Utkast"), h("p.svag", "Utkast finns bara på den här enheten."), kropp) };
}

/* ---------- Inställningar ---------- */
export function visaInstallningar({ konto, loggaUt, loggaIn }) {
  let utkast = 0;
  allaUtkast().then((a) => { utkast = a.length; if (utkast) rita(); }).catch(() => {});
  const el = h("section");
  async function rita() {
    const borttagna = t.index.items.filter((p) => p.deleted).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const namn = h("input", { id: "nytt-namn", autocomplete: "off", maxlength: "40" });
    const anvant = (n) => t.index.items.some((p) => p.ratings[n]);
    const importfil = h("input.dold", { type: "file", accept: "application/json,.json", onchange: async () => {
      const f = importfil.files[0];
      importfil.value = "";
      if (!f) return;
      try {
        let data;
        try { data = JSON.parse(await f.text()); } catch { throw new Error("Filen är inte en giltig JSON-fil."); }
        const antal = await importera(data);
        meddela(`${antal} poster är importerade.`);
      } catch (e) { meddela(e.message, { fel: true }); }
    } });
    const nya = [
      sidhuvud("Mer"),
      h("a.knapp.bred", { href: lank("utkast") }, ikon("utkast"), h("span", utkast ? `Utkast (${utkast})` : "Utkast")),
      h("section.ruta", h("h2", "Vilka sätter betyg?"),
        t.index.people.length > 0 && h("ul.lista", t.index.people.map((n) => h("li.filrad.rak", h("strong", n), anvant(n) ? h("small", "Har satt betyg") : ikonknapp("kryss", `Ta bort ${n}`, () => kor(() => andra((i) => { i.people = i.people.filter((x) => x !== n); })))))),
        h("form.inrad", { onsubmit: async (e) => {
          e.preventDefault();
          const v = namn.value.trim();
          if (!v) return namn.focus();
          if (t.index.people.some((x) => x.toLowerCase() === v.toLowerCase())) return meddela("Namnet finns redan.");
          // Fältet töms först när namnet är sparat.
          try { await andra((i) => { if (!i.people.includes(v)) i.people.push(v); }); namn.value = ""; meddela(`${v} är tillagd.`); } catch (x) { namn.value = v; meddela(felmeddelande(x), { fel: true }); }
        } }, h("div.falt", h("label", { for: "nytt-namn" }, "Namn"), namn), h("button.knapp", { type: "submit" }, "Lägg till"))),
      h("section.ruta", h("h2", "Innehåll"),
        h("p.svag", `${t.index.items.length - borttagna.length} poster. ${t.senastLast ? `Hämtat ${new Date(t.senastLast).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}.` : "Visar kopian på enheten."}`),
        h("div.knapprad.vanster", knapp("Hämta igen", async () => { if (await lasOm()) meddela("Innehållet är uppdaterat."); else meddela(t.utloggad ? "Du behöver logga in igen." : t.fel || "Ingen kontakt.", { fel: true }); }, { ikon: "uppdatera" }),
          knapp("Exportera index", exportera, { ikon: "fil" }))),
      t.farskt && arTomt(t.index) && h("section.ruta", h("h2", "Importera startindex"), h("p", "Det finns inget index i OneDrive än. Välj filen index.json för att fylla Vinskrubben. Filerna i OneDrive ändras inte."),
        h("label.knapp.primar", "Välj indexfil", importfil)),
      t.farskt && t.reserv && h("section.ruta", h("h2", "Kopia på enheten"), h("p", `Indexet i OneDrive försvann eller tömdes. Den här enheten har en kopia med ${t.reserv.antal} poster från ${datum(t.reserv.tid)}. Den slås ihop med det som finns nu.`),
        h("div.knapprad.vanster", knapp("Återställ kopian", () => kor(aterstallReserv, { klart: "Kopian är återställd." }), { klass: "primar" }),
          knapp("Ta bort kopian", async () => { if (await fraga("Ta bort kopian?", "Den går inte att få tillbaka.", "Ta bort", { farlig: true })) await kastaReserv(); }))),
      borttagna.length > 0 && h("details.ruta", h("summary", h("h2", `Borttagna poster (${borttagna.length})`)), h("ul.lista", borttagna.slice(0, 100).map((p) => h("li.filrad", h("div", h("strong", p.title), h("small", KATEGORIER[p.category].namn)), knapp("Återställ", () => kor(() => andraPost(p.id, (x) => { x.deleted = false; }), { klart: "Posten är tillbaka." }), { klass: "liten" }))))),
      h("section.ruta", h("h2", "Konto"), t.store?.namn === "local" ? h("p", "Appen kör mot den lokala testmappen. Ingen inloggning behövs.")
        : t.utloggad ? knapp("Logga in med Microsoft", loggaIn, { klass: "primar" }) : [h("p", konto() ? `Inloggad som ${konto()}.` : "Inloggad."), h("p.svag", "Appen ska bara komma åt sin egen mapp i OneDrive."), knapp("Kontrollera åtkomsten", kollaAtkomst), h("div", { id: "atkomst", role: "status" }), knapp("Logga ut", async () => {
          if (await fraga("Logga ut?", "Kopian av innehållet tas bort från enheten. Osparade utkast blir kvar. Ditt Microsoft-konto är fortfarande inloggat i webbläsaren.", "Logga ut")) { await loggaUt(); await rensaEnheten(); location.replace("./"); }
        })]),
      h("p.svag", "Bilder och text läses av på enheten. Innehållet ligger bara i din OneDrive."),
    ];
    const oppna = [...el.querySelectorAll("details")].some((d) => d.open);
    const skrivet = document.getElementById("nytt-namn")?.value;
    el.replaceChildren(...nya.filter(Boolean));
    if (oppna) el.querySelector("details")?.setAttribute("open", "");
    if (skrivet) namn.value = skrivet;
  }
  rita();
  return { titel: "Mer", el, vid: (vad) => { if (vad === "index" || vad === "inloggning") rita(); } };
}

async function kollaAtkomst() {
  const ruta = document.getElementById("atkomst");
  ruta.replaceChildren(h("p.svag", "Kontrollerar…"));
  try {
    const { dom, antal, gamla, behorigheter } = await t.store.kontrolleraAtkomst();
    ruta.replaceChildren(
      h("p", h("strong", { bra: "Bra. Appen når bara sin egen mapp.", bred: "Varning: appen når mer än sin egen mapp. Lägg inte in något än.", oklart: "Det går inte att avgöra säkert. Lägg inte in något än." }[dom])),
      h("ul.svag", h("li", `Behörighet från Microsoft: ${behorigheter.filter((x) => /\./.test(x)).join(", ") || "okänd"}`),
        h("li", `Objekt som syns i resten av OneDrive: ${antal ?? "okänt"}`),
        h("li", `Den gamla mappen Vinskrubben: ${gamla}`)));
  } catch (e) { ruta.replaceChildren(h("p", felmeddelande(e))); }
}

function exportera() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(t.index, null, 2)], { type: "application/json" }));
  const a = h("a", { href: url, download: `vinskrubben-index-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
