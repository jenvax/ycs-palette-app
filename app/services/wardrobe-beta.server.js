const wardrobeTags = new Set(["YCS_ADMIN", "WARDROBE_BUILDER"]);

// These tags grant wardrobe access only, not professional or directory access.
export function requireWardrobeBeta(actor) {
  if (!actor?.id) throw Object.assign(new Error("Authentication required"), { status: 401 });
  if (!actor.tags?.some((tag) => wardrobeTags.has(String(tag).trim().toUpperCase()))) {
    throw Object.assign(new Error("Not found"), { status: 403 });
  }
  return actor;
}

export const wardrobePrivateHeaders = { "Cache-Control": "private, no-store" };
