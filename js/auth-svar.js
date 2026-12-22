// Tar emot svaret från Microsoft och skickar tillbaka till appen (MSAL 5 redirect bridge).
globalThis.msalRedirectBridge.broadcastResponseToMainFrame().catch(() => {
  document.getElementById("status").textContent = "Inloggningen kunde inte slutföras.";
  document.getElementById("tillbaka").hidden = false;
});
