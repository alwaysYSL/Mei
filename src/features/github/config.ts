// Konfigurasi GitHub App "Mei-alwaysYSL" (v1.8, docs/BLUEPRINT.md 15.S.1). Client ID tidak rahasia;
// tidak ada client secret atau private key di aplikasi.

export const GH_CLIENT_ID = "Iv23li9vq6BH0ygcxOWs";
/** Slug app di github.com/apps/<slug>, untuk halaman pemasangan. */
export const GH_APP_SLUG = "mei-alwaysysl";
export const GH_API_VERSION = "2026-03-10";
export const GH_WEB = "https://github.com";
/** Semua branch buatan Mei memakai awalan ini; aplikasi menolak menulis ref lain. */
export const BRANCH_PREFIX = "mei/";

/** Alamat API. Hanya diubah oleh uji otomatis (gateway uji). */
export const ghEnv = { api: "https://api.github.com", graphql: "https://api.github.com/graphql" };

export const installUrl = () => `${GH_WEB}/apps/${GH_APP_SLUG}/installations/new`;
export const authorizationsUrl = () => `${GH_WEB}/settings/apps/authorizations`;
