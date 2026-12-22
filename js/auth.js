// Inloggning med MSAL 5. Laddas bara när clientId är ifyllt.
import { InloggningKravs, IngenKontakt } from "./store/fel.js";

// Bara appens egen mapp i OneDrive. Microsoft stoppar allt utanför. Byt aldrig till Files.ReadWrite.
export const SCOPES = ["Files.ReadWrite.AppFolder"];
const TIPS = "vinskrubben.konto";
let pca = null;
let beviljat = [];
/** Behörigheterna i den senaste nyckeln från Microsoft. */
export const behorigheter = () => beviljat;

const laddaMsal = () => new Promise((klar, fel) => {
  if (globalThis.msal) return klar(globalThis.msal);
  const s = document.createElement("script");
  s.src = new URL("vendor/msal/msal-browser.min.js", document.baseURI).href;
  s.onload = () => klar(globalThis.msal);
  s.onerror = () => fel(new IngenKontakt("Inloggningen kunde inte laddas."));
  document.head.append(s);
});

export async function startaInloggning(clientId) {
  const msal = await laddaMsal();
  pca = new msal.PublicClientApplication({
    auth: {
      clientId, authority: "https://login.microsoftonline.com/consumers",
      // MSAL 5 kräver en egen svarssida som kör redirect-bryggan.
      redirectUri: new URL("auth.html", document.baseURI).href,
    },
    cache: { cacheLocation: "localStorage" },
    system: { allowPlatformBroker: false, loggerOptions: { logLevel: 0, piiLoggingEnabled: false, loggerCallback: () => {} } },
  });
  await pca.initialize();
  let fel = null;
  try {
    const svar = await pca.handleRedirectPromise();
    if (svar?.account) { pca.setActiveAccount(svar.account); localStorage.setItem(TIPS, svar.account.username); }
  } catch (e) { fel = e; }
  if (!pca.getActiveAccount()) {
    const [forsta] = pca.getAllAccounts();
    if (forsta) pca.setActiveAccount(forsta);
  }
  return { inloggad: !!pca.getActiveAccount(), fel };
}

export async function hamtaToken(fornya = false) {
  const account = pca?.getActiveAccount();
  if (!account) throw new InloggningKravs();
  try {
    // 2 = AccessTokenAndRefreshToken: inget försök i en dold ram, som ändå stoppas av webbläsarnas skydd mot tredjepartskakor.
    const svar = await pca.acquireTokenSilent({ scopes: SCOPES, account, cacheLookupPolicy: fornya ? 3 : 2 });
    beviljat = svar.scopes ?? [];
    return svar.accessToken;
  } catch (e) {
    if (!navigator.onLine || /network|post_request_failed|get_request_failed|endpoints_resolution|openid_config/i.test(e?.errorCode ?? "")) throw new IngenKontakt();
    throw new InloggningKravs();
  }
}

export async function loggaIn() {
  const tips = localStorage.getItem(TIPS);
  sessionStorage.setItem("vinskrubben.aterga", location.hash);
  await pca.loginRedirect({
    scopes: SCOPES, redirectStartPage: new URL("./", document.baseURI).href,
    ...(tips ? { loginHint: tips } : { prompt: "select_account" }),
  });
}

/** Tar bort inloggningen på den här enheten. Microsoft-kontot i webbläsaren påverkas inte. */
export async function loggaUt() {
  localStorage.removeItem(TIPS);
  await pca?.clearCache({ account: pca.getActiveAccount() ?? undefined });
}

export const kontonamn = () => pca?.getActiveAccount()?.username ?? "";
