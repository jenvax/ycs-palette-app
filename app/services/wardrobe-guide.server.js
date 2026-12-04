import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import sanitizeHtml from "sanitize-html";
import { guideModules, moduleLessons } from "../../shopify-theme/assets/ycs-wardrobe-guide.js";
import { wardrobeGuideStore } from "./wardrobes.server.js";
import { wardrobePrivateHeaders } from "./wardrobe-beta.server.js";

const kinds = ["introduction", "lesson", "practice"];
const text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const moduleKey = (id) => `guide-module-${id}`;
const seedLessonKey = (id, slug) => `guide-lesson-${id}-${slug}`;

export function sanitizeGuideHtml(value) {
  if (typeof value !== "string" || value.length > 36000) throw fail("Lesson HTML must be 36,000 characters or fewer.");
  const html = sanitizeHtml(value, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "iframe", "video", "source"],
    allowedAttributes: {
      "*": ["class", "style"], a: ["href", "title"], img: ["src", "alt", "width", "height", "loading"],
      iframe: ["src", "title", "loading", "allowfullscreen", "data-guide-video"],
      video: ["src", "controls", "poster", "preload"], source: ["src", "type"],
      td: ["colspan", "rowspan"], th: ["colspan", "rowspan", "scope"], ol: ["start"],
      div: ["data-guide-outfit"]
    },
    allowedClasses: { "*": [/^ycs-guide-(?:callout|swatch|palette|button)$/] },
    allowedStyles: { "*": { color: [/^#[a-f0-9]{3,8}$/i], "background-color": [/^#[a-f0-9]{3,8}$/i], "text-align": [/^(left|right|center)$/] } },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { iframe: ["https"], img: ["https"], video: ["https"], source: ["https"] },
    allowProtocolRelative: false,
    allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"],
    exclusiveFilter: (frame) => frame.tag === "iframe" && !frame.attribs.src
  });
  if (html.length > 36000) throw fail("Formatted lesson HTML must be 36,000 characters or fewer.");
  return html;
}

function decode(record) {
  try { return JSON.parse(record.fields.ColorsJson); }
  catch { return null; }
}

function fields(key, type, value) {
  return { ItemId: key, RecordType: type, ColorsJson: JSON.stringify(value) };
}

function catalog(records, admin, includeBody = false) {
  const modules = new Map(guideModules.map(({ id, title, description }) => [id, { id, title, description, lessons: [] }]));
  for (const record of records) {
    if (record.fields.RecordType !== "guide_module") continue;
    const module = decode(record);
    if (modules.has(module?.id)) Object.assign(modules.get(module.id), { title: module.title, description: module.description });
  }
  for (const record of records) {
    if (record.fields.RecordType !== "guide_lesson") continue;
    const lesson = decode(record);
    const revision = admin ? lesson?.draft : lesson?.published;
    if (!revision || lesson.deleted || !modules.has(revision.moduleId)) continue;
    const { html, ...summary } = revision;
    modules.get(revision.moduleId).lessons.push({
      ...summary, id: record.fields.ItemId, video: /<(?:iframe|video)\b/.test(html),
      status: lesson.published ? "published" : "draft",
      ...(admin ? { createdAt: lesson.createdAt, updatedAt: lesson.updatedAt, hasDraft: Boolean(lesson.published && JSON.stringify(lesson.draft) !== JSON.stringify(lesson.published)) } : {}),
      ...(includeBody ? { html } : {})
    });
  }
  for (const module of modules.values()) module.lessons.sort((a, b) =>
    kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.order - b.order || a.slug.localeCompare(b.slug));
  return { modules: [...modules.values()] };
}

export function curriculumSeeds(records, now = new Date().toISOString()) {
  const existing = new Set(records.map(({ fields }) => fields.ItemId));
  const defaults = guideModules.flatMap((module) => [
    fields(moduleKey(module.id), "guide_module", { id: module.id, title: module.title, description: module.description }),
    ...moduleLessons(module).map(({ title, id, kind }, index) => fields(seedLessonKey(module.id, id), "guide_lesson", {
      draft: { moduleId: module.id, title, slug: id, kind, order: index + 1, html: "" },
      published: null, createdAt: now, updatedAt: now
    }))
  ]);
  return defaults.filter(({ ItemId }) => !existing.has(ItemId));
}

function validateDraft(body) {
  const draft = {
    moduleId: text(body.moduleId, 10), title: text(body.title, 180),
    slug: text(body.slug, 140).toLowerCase(), kind: body.kind, order: Number(body.order),
    html: sanitizeGuideHtml(body.html ?? "")
  };
  if (!guideModules.some(({ id }) => id === draft.moduleId) || !draft.title ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug) || !kinds.includes(draft.kind) ||
      !Number.isInteger(draft.order) || draft.order < 1 || draft.order > 999) {
    throw fail("Enter a title, valid slug, lesson type and sort order from 1 to 999.");
  }
  return draft;
}

export async function wardrobeGuideResponse(request, { admin = false, store = wardrobeGuideStore } = {}) {
  const json = (data, status = 200) => Response.json(data, { status, headers: wardrobePrivateHeaders });
  try {
    const url = new URL(request.url);
    const preview = admin && url.searchParams.get("preview") === "1";
    if (request.method !== "GET" && !admin) return json({ error: "Administrator access required." }, 403);
    if (request.method === "GET") {
      const records = await store.list();
      const id = url.searchParams.get("id");
      if (!id) return json(catalog(records, preview));
      const record = records.find(({ fields }) => fields.RecordType === "guide_lesson" && fields.ItemId === id);
      const lesson = record && decode(record);
      const revision = preview ? lesson?.draft : lesson?.published;
      return revision && !lesson.deleted ? json({ html: revision.html }) : json({ error: "Lesson not available." }, 404);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const body = await request.json();
    if (body.operation === "preview") return json({ html: sanitizeGuideHtml(body.html ?? "") });
    const records = await store.list();
    if (body.operation === "seed") {
      const missing = curriculumSeeds(records);
      for (let i = 0; i < missing.length; i += 10) {
        if (i) await delay(240);
        await store.seed(missing.slice(i, i + 10));
      }
      return json({ created: missing.length, ...catalog(await store.list(), true) });
    }
    if (body.operation === "module") {
      const record = records.find(({ fields }) => fields.RecordType === "guide_module" && fields.ItemId === moduleKey(body.id));
      const title = text(body.title, 180), description = text(body.description, 1000);
      if (!record || !title || !description) throw fail("Choose a module and enter its title and description.");
      await store.update(record.id, fields(record.fields.ItemId, "guide_module", { id: body.id, title, description }));
      return json({ success: true });
    }
    const record = records.find(({ fields }) => fields.RecordType === "guide_lesson" && fields.ItemId === body.id);
    const previous = record && decode(record);
    if ((body.id && !previous) || previous?.deleted) throw fail("Lesson not found.", 404);
    const now = new Date().toISOString();
    const lesson = previous || { createdAt: now, published: null };
    if (body.operation === "delete" || body.operation === "unpublish") {
      if (!record) throw fail("Lesson not found.", 404);
      lesson.published = null;
      if (body.operation === "delete") { lesson.deleted = true; lesson.draft = null; }
    } else if (body.operation === "draft" || body.operation === "publish") {
      const draft = validateDraft(body);
      const conflict = records.some((candidate) => {
        if (candidate === record || candidate.fields.RecordType !== "guide_lesson") return false;
        const other = decode(candidate);
        return !other?.deleted && [other?.draft, other?.published].some((revision) =>
          revision?.moduleId === draft.moduleId && revision.slug === draft.slug);
      });
      if (conflict) throw fail("That lesson URL slug is already in use in this module.", 409);
      if (body.operation === "publish") {
        if (!sanitizeHtml(draft.html, { allowedTags: [], allowedAttributes: {} }).replace(/&nbsp;|&#160;/g, "").trim() &&
            !/<(?:img|iframe|video)\b/.test(draft.html)) throw fail("Add lesson content before publishing.");
        lesson.published = draft;
      }
      lesson.draft = draft;
    } else throw fail("Unknown guide operation.");
    lesson.updatedAt = now;
    const id = record?.fields.ItemId || `guide-lesson-${randomUUID()}`;
    const data = fields(id, "guide_lesson", lesson);
    if (data.ColorsJson.length > 95000) throw fail("The draft and published versions together are too large. Shorten the HTML or split this into two lessons.");
    if (record) await store.update(record.id, data);
    else await store.create([data]);
    return json({ id });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Wardrobe Guide:", error);
    return json({ error: error.status && error.status < 500 ? error.message : "Could not update the Wardrobe Guide." }, error.status || 500);
  }
}
