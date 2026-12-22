// Formuläret för nya och befintliga poster, med avläsning och förslag.
import { h, ikon, ikonknapp, knapp, meddela, felmeddelande } from "../dom.js";
import { t, post as hittaPost, utkastlager, fillager } from "../tillstand.js";
import { KATEGORIER, GRUPPER, gruppFor, harVinfalt, VINFALT } from "../ren/modell.js";
import { foresla, stadaText, foreslaKategori, foreslaVin } from "../ren/forslag.js";
import { filtyp, arHeic } from "../ren/sokvag.js";
import { allaTaggar, vik } from "../ren/sok.js";
import { miniatyr } from "../bilder.js";
import { ersatt, fraga, tillbaka, lank } from "../navigering.js";
import { utkastForPost, sparaUtkast, sparaPaEnheten, kastaUtkast, laggTillFil, arAndrat, tolkaLankar } from "../utkast.js";
import { lasAv, kanLasas } from "../avlasning.js";
import { sidhuvud, stjarnor, tomruta } from "./delar.js";
import { vinetikett } from "./post.js";

export const FILTYPER = "image/*,.heic,.heif,application/pdf,.pdf,text/plain,.txt,.doc,.docx";

export async function visaNy(id) {
  const u = await utkastlager.las(id);
  if (!u) return { titel: "Utkast", el: h("section", sidhuvud("Lägg till"), tomruta("utkast", "Utkastet finns inte längre", "Det är redan sparat eller kastat.", knapp("Till startsidan", () => ersatt()))) };
  return formular(u);
}
export async function visaAndra(id, mal) {
  const p = hittaPost(id);
  if (!p || p.deleted) return { titel: "Ändra", el: h("section", sidhuvud("Ändra"), t.harIndex ? tomruta("fil", "Posten hittades inte", "", knapp("Till startsidan", () => ersatt())) : h("p.laddar", "Hämtar innehållet…")) };
  const { u, aterstallt } = await utkastForPost(p, { las: mal === "las" });
  const vy = formular(u, { fokus: mal === "note" ? "note" : null });
  if (aterstallt) setTimeout(() => meddela("Dina osparade ändringar är kvar."));
  return vy;
}

function formular(u, { fokus = null } = {}) {
  const ny = u.sort !== "andra";
  const f = u.falt;
  const falt = {}, urler = [];
  let borta = false, sparar = false, tid = 0, avbryt = null;

  /* ---------- Sparande på enheten ---------- */
  const spola = async () => { clearTimeout(tid); tid = 0; if (borta === "klar") return; if (ny || arAndrat(u)) await sparaPaEnheten(u).catch(() => meddela("Utkastet kunde inte sparas på enheten.", { fel: true })); else await utkastlager.taBort(u.id).catch(() => {}); };
  const andrad = () => { clearTimeout(tid); tid = setTimeout(spola, 400); visaFel(null); };
  const vidDold = () => { if (document.visibilityState === "hidden") spola(); };
  document.addEventListener("visibilitychange", vidDold);
  addEventListener("pagehide", spola);

  /* ---------- Fält ---------- */
  const ror = (n) => { u.rord[n] = true; };
  const textfalt = (namn, etikett, egenskaper = {}, tagg = "input") => {
    const id = `falt-${namn}`;
    const i = h(tagg, { id, value: f[namn], autocomplete: "off", ...egenskaper, oninput: () => { f[namn] = i.value; ror(namn); i.closest(".falt").classList.remove("forslag"); if (tagg === "textarea") vax(i); andrad(); egenskaper.vid?.(); } });
    i.removeAttribute("vid");
    falt[namn] = i;
    return h("div.falt", h("label", { for: id }, etikett), i);
  };
  const vax = (i) => { i.style.height = "auto"; i.style.height = `${Math.min(i.scrollHeight + 2, innerHeight * 0.6)}px`; };
  const satt = (namn, varde) => {
    if (!varde || u.rord[namn] || f[namn] === varde) return;
    f[namn] = varde;
    falt[namn].value = varde;
    falt[namn].closest(".falt").classList.add("forslag");
    if (falt[namn].tagName === "TEXTAREA") vax(falt[namn]);
  };

  const kategorival = h("fieldset.falt", h("legend", "Kategori"));
  const under = h("select", { id: "falt-under", onchange: () => { f.subcategory = under.value; ror("subcategory"); ritaKategori(); andrad(); } });
  const vinruta = h("fieldset.falt.vinfalt");
  let oppenGrupp = ""; // överrubrik med flera kategorier som är vald, men utan vald kategori
  function ritaKategori() {
    if (f.category) oppenGrupp = gruppFor(f.category);
    const valj = (k) => { f.category = k; f.subcategory = ""; ror("category"); foreslaUnder(); ritaKategori(); andrad(); };
    const ruta = (namn, k, text, vald, vid) => h("label", h("input", { type: "radio", name: namn, value: k, checked: vald, onchange: () => { vid(); kategorival.querySelector(`input[name="${namn}"]:checked`)?.focus({ preventScroll: true }); } }), ikon(k), h("span", text));
    const flera = GRUPPER[oppenGrupp]?.kategorier.length > 1;
    kategorival.replaceChildren(...[h("legend", "Kategori"),
      h("div.kategorival.grupper", Object.entries(GRUPPER).map(([g, v]) => ruta("grupp", g, v.namn, oppenGrupp === g, () => { oppenGrupp = g; valj(v.kategorier.length > 1 ? "" : v.kategorier[0]); }))),
      flera && h("p.fraga", { id: "sorts-dryck" }, "Vilken sorts dryck?"),
      flera && h("div.kategorival", { role: "group", "aria-labelledby": "sorts-dryck" }, GRUPPER[oppenGrupp].kategorier.map((k) => ruta("kategori", k, KATEGORIER[k].kort ?? KATEGORIER[k].namn, f.category === k, () => valj(k))))].filter(Boolean));
    const val = KATEGORIER[f.category]?.under ?? [];
    under.replaceChildren(h("option", { value: "" }, "Välj, om du vill"), ...(f.subcategory && !val.includes(f.subcategory) ? [f.subcategory, ...val] : val).map((n) => h("option", { value: n }, n)));
    under.value = f.subcategory;
    under.closest(".falt")?.toggleAttribute("hidden", !f.category);
    const visaVin = harVinfalt(f.category);
    vinruta.hidden = !visaVin;
    if (visaVin) vinruta.replaceChildren(h("legend", { vin: "Om vinet", ol: "Om ölen" }[f.category] ?? "Om flaskan"), h("div.tvakol", VINFALT.map((k) => h("div.falt", { class: u.forslagVin?.[k] && u.forslagVin[k] === f.wine[k] ? "falt forslag" : "falt" }, h("label", { for: `vin-${k}` }, vinetikett(f.category, k)),
      h("input", { id: `vin-${k}`, value: f.wine[k], autocomplete: "off", inputmode: k === "vintage" ? "numeric" : null, oninput: (e) => { f.wine[k] = e.target.value; ror(`wine.${k}`); e.target.closest(".falt").classList.remove("forslag"); andrad(); } })))));
  }
  /** Användaren har valt kategori själv: fyll på det som texten säger inom den. */
  function foreslaUnder() {
    if (!u.avlast) return;
    const kat = foreslaKategori(u.avlast, f.title);
    if (kat?.category === f.category && !u.rord.subcategory) f.subcategory = kat.subcategory;
    if (harVinfalt(f.category)) fyllVin(foreslaVin(u.avlast));
  }
  function fyllVin(vin) {
    u.forslagVin ??= {};
    for (const k of VINFALT) if (vin[k] && !f.wine[k] && !u.rord[`wine.${k}`]) { f.wine[k] = vin[k]; u.forslagVin[k] = vin[k]; }
  }

  /* ---------- Filer ---------- */
  const filruta = h("div.filer");
  const gamla = () => (hittaPost(u.postId)?.files ?? []).filter((x) => !u.borttagna.includes(x.path));
  const bildram = async (fil, ram) => {
    if (filtyp(fil.namn, fil.mime) !== "image") return;
    try {
      const b = await fillager.las(fil.id);
      if (!b) return;
      const url = URL.createObjectURL(b);
      urler.push(url);
      const img = new Image();
      img.alt = "";
      img.onload = () => ram.append(img);
      img.src = url; // HEIC i Android: bilden visas inte, men ikonen ligger kvar
    } catch { /* visa bara ikonen */ }
  };
  function ritaFiler() {
    const nya = u.filer.filter((x) => !x.finnsIPosten);
    const bilder = [...(ny ? [] : gamla()).map((x) => ({ nyckel: x.path, sokvag: x.path, namn: x.path.split("/").pop(), typ: x.type })), ...nya.map((x) => ({ nyckel: x.id, fil: x, sokvag: x.uppladdad, namn: x.namn || "Foto", typ: filtyp(x.namn, x.mime) }))];
    const forsta = bilder.find((b) => b.typ === "image")?.nyckel;
    filruta.replaceChildren(...bilder.map((b) => {
      const ram = b.fil && !(b.sokvag && !b.fil.mal && !b.fil.storlek) ? h("div.miniatyr", ikon(b.typ === "image" ? "bild" : "fil", "reserv")) : miniatyr(b.typ === "image" || b.typ === "pdf" ? b.sokvag : null, { reserv: b.typ === "image" ? "bild" : "fil" });
      if (b.fil && b.fil.storlek) bildram(b.fil, ram);
      const arOmslag = (u.cover ?? forsta) === b.nyckel || (b.sokvag && u.cover === b.sokvag);
      return h("figure.filkort", ram, h("figcaption", b.namn),
        b.typ === "image" && bilder.filter((x) => x.typ === "image").length > 1 && h("button.omslag", { "aria-pressed": String(arOmslag), onclick: () => { u.cover = b.nyckel; ritaFiler(); andrad(); } }, arOmslag ? "Visas på kortet" : "Visa på kortet"),
        ikonknapp("kryss", `Ta bort ${b.namn}`, () => taBortFil(b)));
    }), h("div.filknappar",
      filval("Ta foto", "kamera", { accept: "image/*", capture: "environment" }), filval(ny && u.sort === "lank" ? "Lägg till skärmdump eller fil" : "Lägg till bild eller fil", "bild", { accept: FILTYPER, multiple: true })));
  }
  function filval(text, ikonnamn, egenskaper) {
    const i = h("input.dold", { type: "file", ...egenskaper, onchange: async () => {
      const valda = [...i.files];
      i.value = "";
      try { for (const x of valda) await laggTillFil(u, x); } catch { meddela("Filen kunde inte läsas in. Kontrollera att det finns plats på enheten.", { fel: true }); }
      await spola(); ritaFiler(); lasNasta();
    } });
    return h("label.knapp.liten", ikon(ikonnamn), text, i);
  }
  async function taBortFil(b) {
    if (!b.fil && !(await fraga("Ta bort filen från posten?", "Filen ligger kvar i OneDrive och hamnar i inkorgen.", "Ta bort"))) return;
    if (b.fil) { u.filer = u.filer.filter((x) => x !== b.fil); fillager.taBort(b.fil.id); if (b.fil === laser) avbryt?.abort(); } else u.borttagna.push(b.sokvag);
    if (u.cover === b.nyckel || u.cover === b.sokvag) u.cover = null;
    ritaFiler(); andrad();
  }

  /* ---------- Avläsning ---------- */
  const lasruta = h("div.lasruta", { hidden: true });
  const lasstatus = h("p", { role: "status" });
  const matare = h("progress", { max: "1", value: 0, "aria-label": "Avläsning" });
  let laser = null;
  async function lasNasta() {
    if (laser || borta) return;
    const fil = u.filer.find((x) => x.status === "ny");
    if (!fil) return;
    if (!kanLasas(fil.namn, fil.mime)) {
      fil.status = "fel";
      visaLas(filtyp(fil.namn, fil.mime) === "doc" ? "Word-filer läses inte av, men filen sparas med posten." : "Den här filtypen läses inte av, men filen sparas med posten.");
      const forslag = foresla({ filnamn: fil.namn });
      satt("title", forslag.title);
      return lasNasta();
    }
    laser = fil;
    avbryt = new AbortController();
    const kvar = u.filer.filter((x) => x.status === "ny").length;
    lasstatus.textContent = kvar > 1 ? `Läser av texten (${kvar} filer kvar)…` : "Läser av texten…";
    matare.removeAttribute("value");
    lasruta.replaceChildren(h("div", lasstatus, matare), knapp("Hoppa över", () => { for (const x of u.filer) if (x.status === "ny") x.status = "hoppad"; lasruta.hidden = true; avbryt.abort(); }, { klass: "liten" }));
    lasruta.hidden = false;
    try {
      const blob = fil.storlek ? await fillager.las(fil.id) : await t.store.getFile(fil.uppladdad);
      const svar = await lasAv(blob, { namn: fil.namn, signal: avbryt.signal, vidFramsteg: (a) => { if (a > 0) matare.value = a; } });
      if (borta || !u.filer.includes(fil)) return;
      fil.status = "klar";
      fil.text = svar.text;
      anvand(svar, fil);
    } catch (e) {
      if (borta) return;
      if (e.name === "Avbruten") { if (fil.status === "ny") fil.status = "hoppad"; lasruta.hidden = true; } else {
        fil.status = "fel";
        visaLas(["KanInteLasas", "IngenKontakt", "InloggningKravs", "FinnsInte"].includes(e.name) ? e.message : "Texten kunde inte läsas av. Du kan spara ändå.", { fil: arHeic(fil.namn, fil.mime) ? null : fil });
      }
      satt("title", foresla({ filnamn: fil.namn }).title);
    } finally { laser = null; if (!borta) { andrad(); lasNasta(); } }
  }
  const visaLas = (text, { fil = null, extra = null } = {}) => {
    lasruta.replaceChildren(...[h("p", { role: "status" }, text), fil && knapp("Försök igen", () => { fil.status = "ny"; lasNasta(); }, { klass: "liten" }), extra].filter(Boolean));
    lasruta.hidden = false;
  };
  function anvand(svar, fil) {
    u.avlast = stadaText(u.filer.map((x) => x.text).filter(Boolean).join("\n\n"));
    if (!svar.text.trim()) { satt("title", foresla({ filnamn: fil.namn }).title); visaLas("Ingen text hittades i bilden. Skriv en titel själv."); return; }
    const forslag = foresla({ text: svar.text, rader: svar.rader, filnamn: fil.namn });
    if (!f.title) satt("title", forslag.title);
    const kat = foreslaKategori(u.avlast, f.title);
    if (kat && !u.rord.category) { f.category = kat.category; if (!u.rord.subcategory) f.subcategory = kat.subcategory; }
    if (harVinfalt(f.category)) fyllVin(foreslaVin(u.avlast));
    ritaKategori();
    const osaker = svar.sakerhet < 60 ? " Avläsningen är osäker." : "";
    if (!u.rord.text) { satt("text", u.avlast); visaLas(`Klart. Kontrollera förslagen.${osaker}`); } else {
      const laggTill = knapp("Lägg till texten sist", () => { f.text = [f.text.trim(), svar.text].filter(Boolean).join("\n\n"); falt.text.value = f.text; vax(falt.text); laggTill.remove(); andrad(); }, { klass: "liten" });
      visaLas(`Ny text är avläst.${osaker}`, { extra: laggTill });
    }
  }

  /* ---------- Länkar och taggar ---------- */
  const lankinfo = h("p.svag", { role: "status" });
  const kollaLank = () => {
    let l = [];
    try { l = tolkaLankar(f.links); } catch { /* visas när man sparar */ }
    const dubblett = l.length && t.index.items.find((p) => !p.deleted && p.id !== u.postId && p.links.some((x) => l.includes(x)));
    lankinfo.replaceChildren(...(dubblett ? ["Länken finns redan i ", h("a", { href: lank("post", dubblett.id) }, dubblett.title), "."] : []));
  };
  const lankfalt = textfalt("links", ny && u.sort === "lank" ? "Länk" : "Länkar, en per rad", { rows: ny && u.sort === "lank" ? 2 : 3, inputmode: "url", autocapitalize: "off", spellcheck: "false", placeholder: "https://", vid: kollaLank }, "textarea");
  const klistra = navigator.clipboard?.readText && ny && u.sort === "lank" ? knapp("Klistra in", async () => {
    try { const s = (await navigator.clipboard.readText()).trim(); if (s) { f.links = [f.links.trim(), s].filter(Boolean).join("\n"); falt.links.value = f.links; vax(falt.links); kollaLank(); andrad(); falt.title.focus(); } } catch { falt.links.focus(); meddela("Håll fingret i fältet och välj Klistra in."); }
  }, { klass: "liten" }) : null;
  const lankdel = h("div", lankfalt, klistra, lankinfo);

  const taggforslag = h("div.chips");
  const ritaTaggar = () => {
    const har = f.tags.split(",").map((x) => vik(x.trim()));
    taggforslag.replaceChildren(...allaTaggar(t.index.items).filter((x) => !har.includes(vik(x.tagg))).slice(0, 8).map((x) => h("button.chip", { onclick: () => {
      f.tags = [f.tags.trim().replace(/,$/, ""), x.tagg].filter(Boolean).join(", "); falt.tags.value = f.tags; ritaTaggar(); andrad();
    } }, `+ ${x.tagg}`)));
  };
  const kryss = (namn, text) => h("label.kryss", h("input", { type: "checkbox", checked: f[namn], onchange: (e) => { f[namn] = e.target.checked; andrad(); } }), text);

  /* ---------- Spara ---------- */
  const felruta = h("div.felruta", { role: "alert", hidden: true });
  function visaFel(e) {
    if (!e) { felruta.hidden = true; return; }
    felruta.replaceChildren(h("p", felmeddelande(e), !e.falt && " Det du skrivit finns kvar på enheten."),
      ...(e.name === "InloggningKravs" ? [knapp("Logga in igen", async () => { await spola(); document.dispatchEvent(new Event("logga-in")); }, { klass: "liten" })] : []));
    felruta.hidden = false;
    const m = e.falt === "category" ? kategorival.querySelector(".kategorival:last-of-type") : falt[e.falt];
    if (m) { m.closest("details")?.setAttribute("open", ""); (m.querySelector?.("input") ?? m).focus(); m.scrollIntoView({ block: "center" }); }
  }
  const sparaknapp = knapp("Spara", spara, { klass: "primar stor" });
  async function spara() {
    if (sparar) return;
    sparar = true;
    el.inert = true; // inget får ändras medan posten sparas
    clearTimeout(tid);
    visaFel(null);
    sparaknapp.disabled = true;
    const text = sparaknapp.querySelector("span");
    // Sparandet väntar aldrig på avläsningen.
    if (laser) { for (const x of u.filer) if (x.status === "ny") x.status = "hoppad"; avbryt.abort(); }
    try {
      if (!ny && !arAndrat(u)) { await kastaUtkast(u); if (!borta) { borta = "klar"; tillbaka("post", u.postId); } return; }
      if (ny || arAndrat(u)) await sparaPaEnheten(u);
      const id = await sparaUtkast(u, (s) => { text.textContent = s; });
      const lamnat = borta; // användaren har redan gått vidare: flytta inte sidan
      borta = "klar";
      meddela("Sparat.");
      if (lamnat) return;
      if (ny) ersatt("post", id); else tillbaka("post", id);
    } catch (e) {
      el.inert = false;
      if (!borta) visaFel(e); else meddela(`Posten är inte sparad. ${felmeddelande(e)} Den finns under Utkast.`, { fel: true });
    } finally { sparar = false; el.inert = false; sparaknapp.disabled = false; text.textContent = "Spara"; }
  }
  async function kasta() {
    if ((ny || arAndrat(u)) && !(await fraga(ny ? "Kasta utkastet?" : "Kasta ändringarna?", ny ? "Det du skrivit och lagt till tas bort från enheten." : "Posten blir som den var innan.", "Kasta", { farlig: true }))) return;
    avbryt?.abort();
    borta = "klar";
    clearTimeout(tid);
    await kastaUtkast(u);
    if (u.filer.some((x) => x.uppladdad && x.mal)) meddela("Redan uppladdade filer finns i inkorgen.");
    tillbaka(...(ny ? [] : ["post", u.postId]));
  }

  /* ---------- Layout ---------- */
  ritaKategori(); ritaFiler(); ritaTaggar(); kollaLank();
  const mer = h("details.mer", { open: !ny }, h("summary", "Anteckning, taggar, betyg och länkar"),
    textfalt("note", "Anteckning", { rows: 3 }, "textarea"),
    textfalt("tags", "Taggar, skilda med komma", { autocapitalize: "off", vid: ritaTaggar }), taggforslag,
    !(ny && u.sort === "lank") && lankdel,
    t.index.people.length > 0 && h("fieldset.falt", h("legend", "Betyg"), t.index.people.map((n) => stjarnor(n, f.ratings[n], (v) => { if (v) f.ratings[n] = v; else delete f.ratings[n]; andrad(); }))),
    kryss("favorite", "Favorit"), !ny && kryss("wantToTry", "Att testa"), !ny && kryss("needsReview", "Behöver kollas"));
  const el = h("form.formular", { novalidate: true, onsubmit: (e) => { e.preventDefault(); spara(); } },
    sidhuvud(ny ? "Lägg till" : "Ändra", ikonknapp("papperskorg", ny ? "Kasta utkastet" : "Kasta ändringarna", kasta)),
    ny && u.sort === "lank" && [h("p.svag", "Appen kan inte läsa andra webbplatser. Skriv en titel, och klistra gärna in texten eller lägg till en skärmdump så går den att söka på."), lankdel],
    filruta, lasruta,
    textfalt("title", "Titel", { enterkeyhint: "done", maxlength: "200" }),
    ny && kryss("wantToTry", "Att testa: jag har inte provat det än"),
    kategorival, h("div.falt", { hidden: !f.category }, h("label", { for: "falt-under" }, "Underkategori"), under), vinruta,
    textfalt("text", "Text", { rows: 5, placeholder: ny && u.sort === "lank" ? "Klistra in receptet eller texten här" : "" }, "textarea"),
    mer, felruta, h("div.sparrad", sparaknapp));

  setTimeout(() => {
    if (borta) return;
    for (const n of ["text", "note", "links"]) if (falt[n].value) vax(falt[n]);
    if (fokus) { falt[fokus].focus(); falt[fokus].scrollIntoView({ block: "center" }); } else if (ny && u.sort === "lank" && !f.links) falt.links.focus(); else if (ny && u.sort === "text" && !f.title) falt.title.focus();
    lasNasta();
  });
  return {
    titel: ny ? "Lägg till" : "Ändra", el, utanMeny: true,
    stad: () => {
      const klar = borta === "klar";
      if (!klar) spola();
      borta ||= true;
      avbryt?.abort();
      document.removeEventListener("visibilitychange", vidDold);
      removeEventListener("pagehide", spola);
      urler.forEach((x) => URL.revokeObjectURL(x));
    },
  };
}
