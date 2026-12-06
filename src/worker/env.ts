import type { UserRecord } from "../shared/types";

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_URL: string;
  /** Comma-separated storefront origins allowed to call /api/public (custom domains). */
  PUBLIC_ALLOWED_ORIGINS?: string;
  SHOPIFY_API_KEY: string;
  SHOPIFY_API_VERSION: string;
  SHOPIFY_API_SECRET?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  SIGNING_SECRET?: string;
};

export type Variables = {
  user: UserRecord;
  sessionId: string;
  csrfToken: string;
  clientIpHash: string;
};

export type AppEnv = { Bindings: Env; Variables: Variables };

const DEV_SIGNING = "codflow-dz-local-development-signing-key-do-not-deploy";
const DEV_ENCRYPTION_SEED = "codflow-dz-local-development-encryption-key-do-not-deploy";

export function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".vercel.run") ||
    hostname.endsWith(".local")
  );
}

export type Secrets = {
  signingSecret: string;
  encryptionKeyB64: string;
  shopifySecret: string;
  isDev: boolean;
};

const base64FromString = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export function secrets(env: Env, hostname: string): Secrets {
  const configured =
    env.SIGNING_SECRET && env.TOKEN_ENCRYPTION_KEY ? true : false;
  if (configured) {
    return {
      signingSecret: env.SIGNING_SECRET as string,
      encryptionKeyB64: env.TOKEN_ENCRYPTION_KEY as string,
      shopifySecret: env.SHOPIFY_API_SECRET ?? "",
      isDev: false,
    };
  }
  if (!isLocalHost(hostname)) {
    throw new Error(
      "Server is not configured: set SIGNING_SECRET, TOKEN_ENCRYPTION_KEY and SHOPIFY_API_SECRET with `wrangler secret put`.",
    );
  }
  return {
    signingSecret: DEV_SIGNING,
    encryptionKeyB64: base64FromString(DEV_ENCRYPTION_SEED),
    shopifySecret: env.SHOPIFY_API_SECRET ?? "dev_shopify_api_secret",
    isDev: true,
  };
}
