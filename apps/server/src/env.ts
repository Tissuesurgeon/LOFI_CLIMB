interface Env {
  DB: D1Database;
  SESSION_SECRET: string;
  NETWORK: string;
  APP_HOST: string;
  APP_URL: string;
  ALLOWED_ORIGINS: string;
  PACKAGE_ID: string;
}
