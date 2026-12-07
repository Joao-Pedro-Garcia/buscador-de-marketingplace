#!/usr/bin/env node
/**
 * Gera o refresh_token do Mercado Livre (OAuth authorization_code).
 *
 *   1) node scripts/ml-oauth.mjs url
 *      → abre a URL no navegador, autorize, copie o parâmetro `code` da URL de retorno.
 *   2) node scripts/ml-oauth.mjs exchange <code>
 *      → imprime ML_REFRESH_TOKEN para colocar no .env.local
 *
 * Requer no ambiente: ML_CLIENT_ID, ML_CLIENT_SECRET, ML_REDIRECT_URI (igual ao cadastrado no app).
 */
const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: secret, ML_REDIRECT_URI: redirect } = process.env;
const [cmd, code] = process.argv.slice(2);
if (!id || !redirect) {
  console.error("Defina ML_CLIENT_ID, ML_CLIENT_SECRET e ML_REDIRECT_URI.");
  process.exit(1);
}
if (cmd === "url") {
  const u = new URL("https://auth.mercadolivre.com.br/authorization");
  u.search = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: redirect }).toString();
  console.log(u.toString());
} else if (cmd === "exchange" && code) {
  const res = await fetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: id, client_secret: secret ?? "", code, redirect_uri: redirect }),
  });
  const j = await res.json();
  if (!res.ok) {
    console.error("Erro:", res.status, j);
    process.exit(1);
  }
  console.log("ML_REFRESH_TOKEN=" + j.refresh_token);
  console.log(`(access_token válido por ${j.expires_in}s; o servidor renova automaticamente)`);
} else {
  console.log("Uso: node scripts/ml-oauth.mjs url | exchange <code>");
}
