// Sökvägar och filnamn. Ren modul utan DOM.

const BILD = ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "avif"];
const DOK = ["doc", "docx", "odt", "rtf", "xls", "xlsx", "ppt", "pptx", "pages"];
const TEXT = ["txt", "md", "csv", "log"];
const MIME_ANDELSE = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
  "image/heic": "heic", "image/heif": "heif", "image/avif": "avif", "image/bmp": "bmp", "image/tiff": "tif",
  "application/pdf": "pdf", "text/plain": "txt", "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const RESERVERADE = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const SKRAPFILER = /^(desktop\.ini|thumbs\.db|\.ds_store|~\$.*|\..*\.tmp|.*\.tmp)$/i;

export function filandelse(namn) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(namn ?? ""));
  return m ? m[1].toLowerCase() : "";
}

/** image, pdf, doc, text eller other */
export function filtyp(namn, mime = "") {
  const a = filandelse(namn);
  if (BILD.includes(a)) return "image";
  if (a === "pdf") return "pdf";
  if (DOK.includes(a)) return "doc";
  if (TEXT.includes(a)) return "text";
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("text/")) return "text";
  if (DOK.includes(MIME_ANDELSE[mime])) return "doc";
  return "other";
}

export const arHeic = (namn, mime = "") => ["heic", "heif"].includes(filandelse(namn)) || /^image\/hei[cf]/.test(mime);
export const arSkrapfil = (sokvag) => SKRAPFILER.test(String(sokvag).split("/").pop());

/** Tar bort tecken som OneDrive eller Windows inte tillåter. Ger alltid ett användbart namn. */
export function saneraFilnamn(namn, max = 70) {
  let s = String(namn ?? "").normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/["*:<>?/\\|#%]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.~]+/, "");
  s = Array.from(s).slice(0, max).join("").replace(/[\s.]+$/, "");
  if (!s || RESERVERADE.test(s)) s = s ? `${s}_` : "Fil";
  return s;
}

const tva = (n) => String(n).padStart(2, "0");

/** Nytt/ÅÅÅÅ/Titel ÅÅÅÅ-MM-DD TTMMSS.jpg */
export function skapaMalsokvag({ titel = "", originalnamn = "", mime = "", datum = new Date(), nummer = 0 } = {}) {
  const andelse = filandelse(originalnamn) || MIME_ANDELSE[mime] || "";
  const bas = titel.trim() || String(originalnamn).replace(/\.[A-Za-z0-9]{1,8}$/, "");
  const dag = `${datum.getFullYear()}-${tva(datum.getMonth() + 1)}-${tva(datum.getDate())}`;
  const tid = `${tva(datum.getHours())}${tva(datum.getMinutes())}${tva(datum.getSeconds())}`;
  const nr = nummer ? `-${nummer}` : "";
  return `Nytt/${datum.getFullYear()}/${saneraFilnamn(bas)} ${dag} ${tid}${nr}${andelse ? `.${andelse}` : ""}`;
}

/** "bild.jpg" + 2 → "bild (2).jpg" */
export function numreraSokvag(sokvag, n) {
  const i = sokvag.lastIndexOf("/") + 1;
  const namn = sokvag.slice(i);
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/s.exec(namn);
  return `${sokvag.slice(0, i)}${m[1]} (${n})${m[2] ?? ""}`;
}

/** Kastar om sökvägen inte är en ren relativ sökväg med "/". Returnerar den annars oförändrad. */
export function kontrolleraSokvag(sokvag) {
  if (typeof sokvag !== "string" || !sokvag) throw new Error("Sökvägen saknas.");
  if (sokvag.length > 800 || /[\u0000-\u001f\\:]/.test(sokvag)) throw new Error("Ogiltig sökväg.");
  for (const del of sokvag.split("/")) {
    if (!del || /^\.+$/.test(del) || /[. ]$/.test(del) && /^[. ]+$/.test(del)) throw new Error("Ogiltig sökväg.");
  }
  return sokvag;
}

export function arGiltigSokvag(sokvag) {
  try { kontrolleraSokvag(sokvag); return true; } catch { return false; }
}

/** Appen får bara skriva i _app/ och Nytt/. */
export function kravSkrivbar(sokvag) {
  kontrolleraSokvag(sokvag);
  if (!/^(_app|Nytt)\/./.test(sokvag)) throw new Error("Appen får bara skriva i _app och Nytt.");
  return sokvag;
}

export const kodaSokvag = (sokvag) => kontrolleraSokvag(sokvag).split("/").map(encodeURIComponent).join("/");

/** Nyckel för jämförelser: OneDrive skiljer inte på versaler och gemener. */
export const sokvagsnyckel = (sokvag) => String(sokvag).normalize("NFC").toLowerCase();

/** Samma sökväg i den andra Unicode-formen (sammansatt eller uppdelad), eller null om de är lika. */
export function andraFormen(sokvag) {
  const nfc = sokvag.normalize("NFC");
  const annan = sokvag === nfc ? sokvag.normalize("NFD") : nfc;
  return annan === sokvag ? null : annan;
}

export const filnamn = (sokvag) => String(sokvag).split("/").pop();
export const mappnamn = (sokvag) => String(sokvag).split("/").slice(0, -1).join(" / ");
