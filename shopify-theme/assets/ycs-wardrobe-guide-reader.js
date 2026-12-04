import { guideModules } from "./ycs-wardrobe-guide.js";

const kinds = { introduction: "Introduction", lesson: "Standard Lesson", practice: "Put It Into Practice" };
const endpoint = "/apps/palette-data?action=wardrobeGuide";

export function createWardrobeGuide({ admin, body, escape, wardrobeUrl, render, renderOutfit }) {
  let catalog;
  let pending = false;
  let error = "";
  let notice = "";
  let editorUrl = "";
  let dirty = false;
  const content = new Map();
  const failures = new Map();
  const url = (params = {}) => {
    const link = wardrobeUrl("");
    link.searchParams.set("collection", "guide");
    for (const [key, value] of Object.entries(params)) if (value) link.searchParams.set(key, value);
    return link.href;
  };
  const link = (params, label, cls = "ycs-guide-link") =>
    `<a class="${cls}" href="${escape(url(params))}" data-wardrobe-collection>${label}</a>`;

  async function api(operation, data, id) {
    const query = new URLSearchParams({ action: "wardrobeGuide" });
    if (admin) query.set("preview", "1");
    if (id) query.set("id", id);
    const response = await fetch(operation ? endpoint : "/apps/palette-data?" + query, operation ? {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation, ...data })
    } : undefined);
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error || "Could not load lesson content. Please try again.");
    return result;
  }

  function refresh() {
    if (new URLSearchParams(location.search).get("collection") === "guide") render();
  }

  async function load(seed = false) {
    if (pending) return;
    pending = true;
    error = "";
    try {
      catalog = (await api(seed && admin ? "seed" : null)).modules;
    } catch (cause) { error = cause.message; }
    finally { pending = false; refresh(); }
  }

  function lessonBody(lesson) {
    if (!content.has(lesson.id) && !failures.has(lesson.id)) {
      content.set(lesson.id, null);
      api(null, null, lesson.id).then(({ html }) => content.set(lesson.id, html),
        (cause) => failures.set(lesson.id, cause.message)).finally(refresh);
    }
    return content.get(lesson.id);
  }

  const fields = (params) => {
    const module = catalog?.find(({ id }) => id === params.get("module"));
    const edit = params.get("edit");
    const lesson = edit && edit !== "new" ? catalog?.flatMap((entry) => entry.lessons).find(({ id }) => id === edit) : null;
    return { module, edit, lesson };
  };

  function management() {
    return `<div class="ycs-guide-admin">
      ${link({}, "&larr; Back to All Modules")}
      <button class="ycs-wardrobes__button ycs-wardrobes__button--secondary" type="button" data-guide-seed>Seed Missing Lessons</button>
      <p data-guide-status role="status">${escape(error || notice)}</p>
      ${catalog.map((module) => `<details class="ycs-guide-admin-module">
        <summary>${module.id}. ${escape(module.title)} (${module.lessons.length})</summary>
        <form class="ycs-wardrobes-form" data-guide-module-form="${escape(module.id)}">
          <label>Module title<input name="title" value="${escape(module.title)}" maxlength="180" required></label>
          <label>Description<textarea name="description" maxlength="1000" required>${escape(module.description)}</textarea></label>
          <button type="submit" class="ycs-wardrobes__button">Save Module</button>
        </form>
        ${link({ module: module.id, edit: "new" }, "+ Add Lesson")}
        <ol>${module.lessons.map((lesson) => `<li>${link({ module: module.id, edit: lesson.id }, escape(lesson.title))}
          <small>${lesson.status === "published" ? (lesson.hasDraft ? "Published + draft changes" : "Published") : "Draft"} · Order ${lesson.order}</small></li>`).join("")}</ol>
      </details>`).join("")}</div>`;
  }

  function editor(module, lesson) {
    editorUrl = location.href;
    const html = lesson ? lessonBody(lesson) : "";
    if (lesson && failures.has(lesson.id)) return `<p role="alert">${escape(failures.get(lesson.id))}</p>`;
    if (html == null) return '<p role="status">Loading lesson...</p>';
    const label = lesson ? "Edit Lesson" : "Add Lesson";
    const title = lesson?.title || "";
    return `<section class="ycs-guide-admin">
      <p>${link({ manage: "1" }, "Manage Guide")} / ${link({ module: module.id }, escape(module.title))} / ${escape(title || label)}</p>
      <h1 data-guide-module-heading tabindex="-1">${label}</h1>
      <form class="ycs-wardrobes-form" data-guide-editor data-id="${escape(lesson?.id || "")}">
        <label>Lesson title<input name="title" required maxlength="180" value="${escape(title)}"></label>
        <div class="ycs-guide-editor-fields">
          <label>URL slug<input name="slug" required maxlength="140" pattern="[a-z0-9]+(-[a-z0-9]+)*" value="${escape(lesson?.slug || "")}"></label>
          <label>Module<select name="moduleId">${catalog.map((entry) => `<option value="${entry.id}"${entry.id === (lesson?.moduleId || module.id) ? " selected" : ""}>${escape(entry.title)}</option>`).join("")}</select></label>
          <label>Lesson type<select name="kind">${Object.entries(kinds).map(([value, name]) => `<option value="${value}"${value === (lesson?.kind || "lesson") ? " selected" : ""}>${name}</option>`).join("")}</select></label>
          <label>Sort order<input type="number" name="order" min="1" max="999" required value="${lesson?.order || module.lessons.length + 1}"></label>
        </div>
        <p>Status: <strong>${lesson?.status === "published" ? (lesson.hasDraft ? "Published with draft changes" : "Published") : "Draft"}</strong></p>
        <div class="ycs-guide-toolbar" role="group" aria-label="Lesson formatting">
          <button type="button" data-guide-format="bold">Bold</button><button type="button" data-guide-format="italic">Italic</button>
          <button type="button" data-guide-format="insertUnorderedList">Bullets</button><button type="button" data-guide-format="formatBlock">Heading</button>
          <button type="button" data-guide-format="createLink">Link</button><button type="button" data-guide-format="insertImage">Image URL</button>
          <button type="button" data-guide-video>Add Video</button><button type="button" data-guide-source aria-pressed="false">HTML Source</button>
        </div>
        <div class="ycs-guide-editor-body rte" contenteditable="true" role="textbox" aria-label="Lesson content" aria-multiline="true" data-guide-rich>${html}</div>
        <textarea name="source" aria-label="Lesson HTML" rows="16" hidden>${escape(html)}</textarea>
        <div class="ycs-wardrobes-form__actions">
          <button type="submit" class="ycs-wardrobes__button" value="draft">Save Draft</button>
          <button type="button" class="ycs-wardrobes__button ycs-wardrobes__button--secondary" data-guide-preview>Preview</button>
          <button type="submit" class="ycs-wardrobes__button" value="publish">Publish</button>
          ${lesson?.status === "published" ? '<button type="button" class="ycs-wardrobes__button ycs-wardrobes__button--secondary" data-guide-mutate="unpublish">Unpublish</button>' : ""}
          ${lesson ? '<button type="button" class="ycs-wardrobes__button ycs-wardrobes__button--danger" data-guide-mutate="delete">Delete Lesson</button>' : ""}
          ${link({ module: module.id }, "Back to Module")}
        </div>
        <p data-guide-status role="status">${escape(notice)}</p>
      </form>
      <section class="ycs-guide-reading rte" data-guide-preview-body aria-label="Lesson preview" hidden></section>
    </section>`;
  }

  function reader(module, params) {
    const lessons = module.lessons;
    const active = lessons.find(({ slug }) => slug === params.get("lesson")) || lessons[0];
    const header = `<header class="ycs-guide-module-header">${link({}, "&larr; Back to All Modules")}
      <div class="ycs-guide-eyebrow">Module ${module.id}</div>
      <h1 data-guide-module-heading tabindex="-1">${escape(module.title)}</h1><p>${escape(module.description)}</p></header>`;
    if (!active) return header + '<p>Coming Soon</p>';
    const index = lessons.indexOf(active);
    const label = (lesson) => lesson.kind === "lesson"
      ? `Lesson ${lessons.slice(0, lessons.indexOf(lesson) + 1).filter(({ kind }) => kind === "lesson").length}`
      : kinds[lesson.kind];
    const lessonLink = (lesson, caption) => link({ module: module.id, lesson: lesson.slug }, caption);
    const previous = lessons[index - 1], next = lessons[index + 1];
    const nextModule = !next && catalog.slice(catalog.indexOf(module) + 1).find((entry) =>
      entry.lessons.some((lesson) => lesson.status === "published"));
    const html = lessonBody(active);
    return header + `<div class="ycs-guide-reader">
      <details class="ycs-guide-lessons"${matchMedia("(min-width: 721px)").matches ? " open" : ""}>
        <summary>In this module</summary><nav aria-label="Module lessons"><ol>${lessons.map((lesson) =>
          `<li><a href="${escape(url({ module: module.id, lesson: lesson.slug }))}" data-wardrobe-collection${lesson === active ? ' aria-current="page"' : ""}>
            ${lesson.video
              ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 8 5 4-5 4Z"/></svg>'
              : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M12 6C9 3 5 3 3 4v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-2-1-6-1-9 2v15"/></svg>'}
            <span><small>${label(lesson)}${admin && lesson.status === "draft" ? " · Draft" : ""}</small><br>${escape(lesson.title)}</span>
          </a></li>`).join("")}</ol></nav></details>
      <article class="ycs-guide-reading rte">
        <div class="ycs-guide-eyebrow">${label(active)}${admin && (active.status === "draft" || active.hasDraft) ? " · Draft Preview" : ""}</div>
        <h2 data-guide-lesson-heading tabindex="-1">${escape(active.title)}</h2>
        ${admin ? `<p>${link({ module: module.id, edit: active.id }, html ? "Edit Lesson" : "Add Lesson Content")}</p>` : ""}
        ${failures.has(active.id) ? `<p role="alert">${escape(failures.get(active.id))}</p>` : html ?? '<p role="status">Loading lesson...</p>'}
        <nav class="ycs-guide-lesson-nav" aria-label="Lesson navigation">
          ${previous ? lessonLink(previous, "&larr; Previous Lesson") : ""}
          ${next ? lessonLink(next, "Next Lesson &rarr;") : nextModule ? link({ module: nextModule.id }, "Next Module &rarr;") : ""}
        </nav>
      </article></div>`;
  }

  function markup() {
    const params = new URLSearchParams(location.search);
    const { module, edit, lesson } = fields(params);
    if (!catalog && !pending && !error) queueMicrotask(() => load());
    if (admin && params.has("manage")) {
      if (catalog) return management();
      return `<section class="ycs-guide-admin">
        ${link({}, "&larr; Back to All Modules")}
        <h2 data-guide-module-heading tabindex="-1">Manage Guide</h2>
        ${error ? `<p role="alert">${escape(error)} <button type="button" data-guide-retry>Retry</button></p>`
          : '<p role="status">Loading the guide editor...</p>'}
      </section>`;
    }
    if (catalog && admin && edit && (module || lesson)) {
      return editor(lesson ? catalog.find(({ id }) => id === lesson.moduleId) : module, lesson);
    }
    if (module) return reader(module, params);
    const modules = catalog || guideModules;
    return `${admin ? `<p>${link({ manage: "1" }, "Manage Guide")}</p>` : ""}
      ${error ? `<p role="alert">${escape(error)} <button type="button" data-guide-retry>Retry</button></p>` : !catalog ? '<p role="status">Loading lessons...</p>' : ""}
      <section class="ycs-wardrobe-collection ycs-guide-module-grid" aria-label="Wardrobe Guide modules">
      ${modules.map((entry) => {
        const published = (entry.lessons || []).filter(({ status, kind }) => status === "published" && kind !== "introduction").length;
        const open = catalog && (admin || entry.lessons.length > 0);
        const heading = `<span class="ycs-guide-eyebrow">Module ${entry.id}</span><h2>${escape(entry.title)}</h2>
          <p>${escape(entry.description)}</p><small>${published} published ${published === 1 ? "lesson" : "lessons"}</small>`;
        return `<article class="ycs-wardrobe-summary">${open
          ? link({ module: entry.id }, heading + '<span class="ycs-guide-link">Open Module &rarr;</span>', "ycs-guide-card")
          : `<div class="ycs-guide-card">${heading}<span>${catalog ? "Coming Soon" : ""}</span></div>`}</article>`;
      }).join("")}</section>`;
  }

  function hydrate(container = body) {
    for (const example of container.querySelectorAll(".ycs-guide-reading [data-guide-outfit], [data-guide-outfit]")) {
      try {
        const pieces = JSON.parse(example.dataset.guideOutfit);
        if (Array.isArray(pieces)) example.innerHTML = renderOutfit(pieces);
      } catch { /* Keep the author-provided fallback for invalid illustration data. */ }
    }
  }

  function allowLeave() {
    if (!dirty) return true;
    if (!confirm("Discard your unsaved lesson changes?")) return false;
    dirty = false;
    return true;
  }

  function htmlFrom(form) {
    return form.elements.source.hidden ? form.querySelector("[data-guide-rich]").innerHTML : form.elements.source.value;
  }

  function videoEmbed(value) {
    const source = new URL(value);
    const path = source.pathname.split("/").filter(Boolean);
    let embed;
    if (["youtube.com", "www.youtube.com", "www.youtube-nocookie.com", "youtu.be"].includes(source.hostname)) {
      const id = source.hostname === "youtu.be" ? path[0] : source.searchParams.get("v") || path[1];
      if (/^[\w-]{11}$/.test(id || "")) embed = "https://www.youtube-nocookie.com/embed/" + id;
    } else if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(source.hostname)) {
      const id = path.at(-1);
      if (/^\d+$/.test(id || "")) embed = "https://player.vimeo.com/video/" + id;
    }
    if (!embed) throw new Error("Enter a YouTube or Vimeo video URL.");
    return `<iframe src="${embed}" title="Wardrobe Guide video" data-guide-video loading="lazy" allowfullscreen></iframe>`;
  }

  function setFormStatus(form, message) {
    (form.querySelector("[data-guide-status]") || body.querySelector("[data-guide-status]")).textContent = message;
  }

  body.addEventListener("input", ({ target }) => {
    if (target.closest("[data-guide-editor]")) dirty = true;
  });
  body.addEventListener("paste", (event) => {
    if (!event.target.closest("[data-guide-rich]")) return;
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  });
  body.addEventListener("pointerdown", (event) => {
    if (event.target.closest("[data-guide-format]")) event.preventDefault();
  });
  body.addEventListener("click", async (event) => {
    if (event.target.closest("[data-guide-retry]")) { load(); return; }
    if (event.target.closest("[data-guide-seed]")) { load(admin); return; }
    const form = event.target.closest("[data-guide-editor]");
    const button = event.target.closest("[data-guide-format], [data-guide-source], [data-guide-preview], [data-guide-video], [data-guide-mutate]");
    if (!form || !button || button.disabled) return;
    const rich = form.querySelector("[data-guide-rich]");
    const source = form.elements.source;
    button.disabled = true;
    try {
      if (button.hasAttribute("data-guide-source")) {
        if (source.hidden) {
          source.value = rich.innerHTML;
          rich.hidden = true; source.hidden = false; source.focus();
        } else {
          const result = await api("preview", { html: source.value });
          rich.innerHTML = result.html;
          source.hidden = true; rich.hidden = false; rich.focus();
        }
        button.setAttribute("aria-pressed", String(!source.hidden));
      } else if (button.hasAttribute("data-guide-preview")) {
        const { html } = await api("preview", { html: htmlFrom(form) });
        const preview = body.querySelector("[data-guide-preview-body]");
        preview.innerHTML = html;
        preview.hidden = false; hydrate(preview); preview.scrollIntoView({ block: "nearest" });
      } else if (button.hasAttribute("data-guide-video")) {
        const value = prompt("YouTube or Vimeo video URL");
        if (value) {
          const embed = videoEmbed(value.trim());
          if (source.hidden) rich.insertAdjacentHTML("beforeend", embed); else source.value += "\n" + embed;
          dirty = true;
        }
      } else if (button.dataset.guideFormat) {
        if (!source.hidden) throw new Error("Switch to visual editing to use formatting controls.");
        const command = button.dataset.guideFormat;
        let value = command === "formatBlock" ? "h3" : null;
        if (command === "insertImage" || command === "createLink") {
          value = prompt(command === "insertImage" ? "Image URL (HTTPS)" : "Link URL (HTTPS or site path)");
          if (!value) return;
          if (!/^https:\/\//i.test(value) && !(command === "createLink" && /^\/(?!\/)/.test(value))) throw new Error("Enter a supported URL.");
        }
        rich.focus(); document.execCommand(command, false, value); dirty = true;
      } else if (button.dataset.guideMutate) {
        const operation = button.dataset.guideMutate;
        if (operation === "delete" && !confirm("Delete this lesson? This cannot be undone.")) return;
        if (operation === "unpublish" && !confirm("Unpublish this lesson? Unsaved edits will be discarded.")) return;
        await api(operation, { id: form.dataset.id });
        notice = operation === "delete" ? "Lesson deleted." : "Lesson unpublished.";
        dirty = false; content.delete(form.dataset.id);
        if (operation === "delete") history.replaceState(null, "", url({ manage: "1" }));
        await load();
      }
    } catch (cause) { setFormStatus(form, cause.message); }
    finally { button.disabled = false; }
  });
  body.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-guide-editor], [data-guide-module-form]");
    if (!form || !admin) return;
    event.preventDefault();
    const submit = event.submitter;
    if (form.dataset.saving) return;
    form.dataset.saving = "1";
    if (submit) submit.disabled = true;
    const values = Object.fromEntries(new FormData(form));
    try {
      if (form.hasAttribute("data-guide-editor")) {
        const { source, ...metadata } = values;
        const { id } = await api(submit?.value || "draft", { ...metadata, id: form.dataset.id, html: htmlFrom(form) });
        notice = submit?.value === "publish" ? "Lesson published." : "Draft saved.";
        dirty = false; content.delete(id); failures.delete(id);
        history.replaceState(null, "", url({ module: values.moduleId, edit: id }));
      } else {
        await api("module", { ...values, id: form.dataset.guideModuleForm });
        notice = "Module saved.";
      }
      await load();
    } catch (cause) { setFormStatus(form, cause.message); }
    finally { delete form.dataset.saving; if (submit) submit.disabled = false; }
  });
  return { markup, hydrate, allowLeave, isDirty: () => dirty, editorUrl: () => editorUrl };
}
