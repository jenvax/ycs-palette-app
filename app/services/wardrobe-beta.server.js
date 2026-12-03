import { hasDirectoryAdminAccess } from "./color-analyst-directory.server.js";

// Beta policy: only a verified Shopify customer with the existing admin role.
// Purchase and bundle entitlements are deliberately not evaluated here.
export function requireWardrobeBeta(actor) {
  if (!actor?.id) throw Object.assign(new Error("Authentication required"), { status: 401 });
  if (!hasDirectoryAdminAccess(actor.tags)) {
    throw Object.assign(new Error("Not found"), { status: 403 });
  }
  return actor;
}

export const wardrobePrivateHeaders = { "Cache-Control": "private, no-store" };
