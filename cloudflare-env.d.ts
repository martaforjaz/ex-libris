declare namespace Cloudflare {
  interface Env {
    LIBRARY_TRUST_AUTH_HEADERS?: string;
    LIBRARY_EDITORS?: string;
    LIBRARY_LINK_KEY?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
