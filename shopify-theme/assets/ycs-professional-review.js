import { paletteLabels } from './ycs-color-identity.js';
import { evaluationErrors, evaluationFields, evaluationSections, evaluationTemplates, introductionChoices,
  normalizeEvaluation, professionalTraits } from './ycs-review-evaluation.js?v=2';

const page = '/pages/diy-color-analysis?view=diy-color-analysis&professionalReview=1';
const api = '/apps/palette-data?action=professionalReview';
const states = {
  purchased: ['Purchased', 'Ready for expert confirmation? Submit your photos and DIY color analysis for your professional review.', 'Submit My Analysis'],
  submitted: ['Awaiting Review', 'Your analysis has been submitted. Check back here for your review status and results.', 'View Review Status'],
  inProgress: ['In Progress', 'Your color analyst is reviewing your submitted photos.', 'View Review Status'],
  delivering: ['In Progress', 'Your color analyst is preparing your results.', 'View Review Status'],
  photosRequested: ['New Photos Requested', 'Your color analyst needs additional photos to complete your professional review.', 'Update My Photos'],
  completed: ['Review Complete', 'Your professional color analysis results and complete digital color palette are ready!', 'View My Professional Results']
};
const paletteCodes = 'CCL CCM CCD CWL CWM CWD SCL SCM SCD SWL SWM SWD LO MO DO CWLG CWMG CWDG SWLG SWMG SWDG'.split(' ');
const paletteName = (code) => paletteLabels[code] || code;
function renderProfessionalFindings(container, findings, { preview = false, linkToPalette = false } = {}) {
  const blocks = evaluationSections(findings);
  if (!blocks) {
    container.append(element('p', findings.explanation, { class: 'ycs-review-explanation' }));
    return;
  }
  container.append(element('h3', 'Your Color Type: ' + findings.name));
  for (const [heading, value] of blocks) {
    if (heading) container.append(element('h3', heading));
    container.append(element('p', value, { class: 'ycs-review-explanation' }));
  }
  container.append(element('h3', 'Your Digital Color Palette'));
  container.append(element('p', preview
    ? 'Palette access will be granted when the review is delivered.'
    : 'Your complete ' + findings.name + ' Digital Color Palette has been added to your My YCS account. You can access it in the My Colors module on your dashboard.'));
  container.append(element('p', 'Use your digital color palette as a guide when shopping, coordinating outfits and exploring your personal colors.'));
  container.append(element('p', 'I hope this review gives you greater clarity and confidence in understanding your natural coloring!'));
  container.append(element('p', 'To your colorful life,\n\n' + (findings.analystName ? findings.analystName + '\n\n' : '') + 'Your Color Style',
    { class: 'ycs-review-explanation' }));
  if (linkToPalette) container.append(link('Open My Digital Palette', '/pages/my-colors?view=my-colors-personal&colorTab=palette&palette=' + encodeURIComponent(findings.code), true));
}
const consent = 'I authorize my reviewing color analyst to access my selected photos, DIY color analysis results and notes for the purpose of completing my professional color review.';
function element(tag, value = '', attrs = {}) {
  const el = document.createElement(tag);
  el.textContent = value;
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  return el;
}
const link = (label, href, primary = false) => element('a', label, { href, ...(primary ? { class: 'ycs-management-button' } : {}) });
async function load(url, payload) {
  const response = await fetch(url, payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {});
  const value = await response.json();
  if (!response.ok) throw Error(value.error || 'Professional review could not be loaded.');
  return value;
}
function readEyePhoto(file) {
  if (!file) return Promise.resolve(undefined);
  if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return Promise.reject(Error('Choose a JPEG, PNG, or WebP eye photo under 2 MB.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('The eye photo could not be read.'));
    reader.readAsDataURL(file);
  });
}
export async function startReviewCards() {
  const cards = [...document.querySelectorAll('[data-diy-professional-review][data-purchased]')];
  if (!cards.length) return;
  try {
    const { status } = await load(api + '&summary=1');
    const state = states[status];
    if (!state) return;
    for (const card of cards) {
      card.querySelector('[data-review-card-state]').textContent = state[0];
      card.querySelector('[data-review-card-copy]').textContent = state[1];
      card.querySelector('[data-review-card-link]').textContent = state[2];
    }
    if (status === 'completed') document.querySelector('[data-diy-digital-offer]')?.setAttribute('hidden', '');
  } catch { /* The purchased link still opens the authenticated page. */ }
}
export async function startProfessionalReview() {
  const root = document.querySelector('[data-professional-review]');
  if (!root || root.closest('[hidden]')) return;
  const params = new URLSearchParams(location.search);
  const admin = params.get('mode') === 'admin';
  const customer = admin ? params.get('customer') : '';
  const queue = admin && !customer;
  const url = api + (admin ? '&mode=admin' + (customer ? '&customer=' + encodeURIComponent(customer) : '') : '');
  const status = root.querySelector('[data-review-status]');
  const content = root.querySelector('[data-review-body]');
  if (admin) {
    root.classList.add('ycs-review-admin');
    root.querySelector('h1').textContent = 'Professional Reviews';
    if (queue) {
      root.classList.add('ycs-review-queue');
      root.querySelector('h1').after(element('p', 'Manage customer submissions and deliver professional color analysis reviews.'));
    }
  }
  let busy = false;
  async function send(payload, feedback = status) {
    if (busy) return;
    busy = true;
    feedback.textContent = 'Saving review...';
    const buttons = [...content.querySelectorAll('button')].filter(button => !button.disabled);
    buttons.forEach(button => { button.disabled = true; });
    try {
      await load(url, payload);
      draftDirty = false;
      await refresh();
      if (payload.operation === 'draft') status.textContent = 'Draft saved.';
      if (payload.operation === 'requestPhotos') status.textContent = 'Additional photos requested.';
      if (payload.operation === 'complete') status.textContent = 'Review completed and digital palette delivered.';
      if (payload.operation === 'resetTestReview') status.textContent = 'Test review reset. The customer can submit again.';
      if (payload.operation === 'editSubmission') status.textContent = 'Your submission was updated.';
      if (payload.operation === 'submit') {
        status.textContent = 'Your professional review has been submitted!';
        status.setAttribute('tabindex', '-1');
        status.focus({ preventScroll: true });
        status.scrollIntoView({ block: 'center' });
      }
    } catch (error) { feedback.textContent = error.message; }
    finally { busy = false; buttons.forEach(button => { button.disabled = false; }); }
  }
  function section(title) {
    const node = element('section');
    node.append(element('h2', title));
    content.append(node);
    return node;
  }
  function photosGrid(photos, key, select, imageLabel = 'Prepared photo', editing = false) {
    const grid = element('div', '', { class: 'ycs-review-photos' });
    photos.forEach(({ id }, index) => {
      const tile = element(select ? 'label' : 'div');
      const label = imageLabel + ' ' + (index + 1);
      const params = new URLSearchParams({ [key]: id });
      if (editing && key === 'candidate') params.set('edit', '1');
      tile.append(element('img', '', { src: url + '&' + params, alt: label, loading: 'lazy' }));
      if (select) tile.append(element('input', '', { type: 'checkbox', name: 'photo', value: id }), ' ' + label);
      grid.append(tile);
    });
    return grid;
  }
  function analysisPanel(analysis) {
    const panel = section('Your DIY Color Analysis');
    if (analysis?.complete) {
      panel.append(element('p', 'Preliminary color type: ' + (analysis.name || analysis.code)),
        element('p', [analysis.depth, analysis.undertone, analysis.chroma].join(' / ')));
    } else {
      const list = element('ul');
      for (const [name, done] of [
        ['Take and prepare a suitable photo', analysis?.hasPhoto],
        ['Determine depth', analysis?.depth], ['Analyze undertone', analysis?.undertone],
        ['Define chroma', analysis?.chroma], ['Generate preliminary color type', analysis?.code]
      ]) list.append(element('li', name + (done ? ' (complete)' : ' (not yet complete)')));
      panel.append(list, link('Continue My DIY Analysis', '/pages/diy-color-analysis', true));
    }
  }
  function showForm(data, editing = false) {
    analysisPanel({ ...data.analysis, hasPhoto: Boolean(data.photos?.length) });
    const form = element('form');
    const photos = element('section');
    photos.append(element('h2', editing ? 'Add or Replace Photos' : 'Select Your Photos'));
    if (data.photos?.length) photos.append(photosGrid(data.photos, 'candidate', true, 'Prepared photo', editing));
    photos.append(link('Manage My Photos', '/pages/diy-photo-prep?mode=diy'));
    if (editing && data.record.photos?.length) {
      const current = photosGrid(data.record.photos, 'photo', true, 'Submitted photo');
      current.querySelectorAll('input').forEach(input => { input.checked = true; });
      photos.prepend(element('h2', 'Currently Submitted Photos'), current);
    }
    const notes = element('label', "Anything else you'd like us to know? (optional)");
    notes.append(element('textarea', '', { name: 'notes', maxlength: '4000', placeholder: "I wasn't sure whether my undertone was warm or olive..." }));
    const permission = element('label');
    permission.append(element('input', '', { type: 'checkbox', name: 'consent', required: '' }), ' ' + consent);
    const submit = element('button', editing ? 'Save Submission' : 'Submit My Professional Review', { class: 'ycs-management-button', type: 'submit' });
    const ready = () => {
      submit.disabled = !data.analysis?.complete || !form.elements.consent.checked || !form.querySelector('[name=photo]:checked');
    };
    form.append(photos);
    if (data.status === 'purchased' || editing) {
      const appearance = element('section');
      appearance.append(element('h2', 'Your Eyes and Hair'));
      function field(label, name, required = false) {
        const wrapper = element('label', label);
        wrapper.append(element('input', '', { type: 'text', name, maxlength: '1500', ...(required ? { required: '' } : {}) }));
        appearance.append(wrapper);
        return wrapper;
      }
      field('Describe the color of your eyes.', 'eyes', true);
      const eye = element('label', 'Upload a close-up photo of your eye (optional)');
      eye.append(element('input', '', { type: 'file', name: 'eyePhoto', accept: 'image/jpeg,image/png,image/webp' }));
      appearance.append(eye, element('small', 'JPEG, PNG, or WebP, up to 2 MB.'));
      if (editing && data.record.eyePhoto) {
        const remove = element('label');
        remove.append(element('input', '', { type: 'checkbox', name: 'removeEyePhoto' }), ' Remove the submitted eye photo');
        appearance.append(remove);
      }
      field('Describe your current hair color.', 'hair', true);
      const color = element('label', 'Do you color your hair?');
      const choice = element('select', '', { name: 'colorsHair', required: '' });
      for (const [value, label] of [['', 'Select an answer'], ['yes', 'Yes'], ['no', 'No']]) choice.append(element('option', label, { value }));
      color.append(choice);
      appearance.append(color);
      const followup = field('What would your hair color be if you did not color it?', 'naturalHair');
      followup.hidden = true;
      choice.addEventListener('change', () => {
        followup.hidden = choice.value !== 'yes';
        followup.querySelector('input').required = !followup.hidden;
      });
      field('What was your hair color before going gray? (if applicable)', 'beforeGray');
      form.append(appearance, notes);
      if (editing) {
        const answers = data.record.appearance || {};
        for (const name of ['eyes', 'hair', 'naturalHair', 'beforeGray']) form.elements[name].value = answers[name] || '';
        choice.value = typeof answers.colorsHair === 'boolean' ? (answers.colorsHair ? 'yes' : 'no') : '';
        choice.dispatchEvent(new Event('change'));
        form.elements.notes.value = data.record.notes || '';
      }
    }
    const feedback = element('p', '', { role: 'status' });
    form.append(permission, submit, feedback);
    if (editing) {
      const cancel = element('button', 'Cancel', { type: 'button', class: 'ycs-management-button' });
      cancel.addEventListener('click', () => refresh());
      submit.after(cancel);
    }
    form.addEventListener('change', ready);
    let preparing = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled || preparing || busy) return;
      preparing = true;
      try {
        const fields = form.elements;
        const appearance = fields.eyes ? { eyes: fields.eyes.value, hair: fields.hair.value,
          colorsHair: fields.colorsHair.value === 'yes', naturalHair: fields.naturalHair.value, beforeGray: fields.beforeGray.value } : undefined;
        const eyePhoto = await readEyePhoto(fields.eyePhoto?.files[0]);
        await send({ operation: editing ? 'editSubmission' : 'submit',
          ...(editing ? { reviewId: data.record.id, updatedAt: data.record.updatedAt, removeEyePhoto: fields.removeEyePhoto?.checked } : {}),
          photos: [...form.querySelectorAll('[name=photo]:checked')].map(el => el.value),
          consent: fields.consent.checked, notes: fields.notes?.value, appearance, eyePhoto }, feedback);
      } catch (error) { feedback.textContent = error.message; }
      finally { preparing = false; }
    });
    ready();
    content.append(form);
  }
  function showQueue(rows) {
    const labels = { purchased: 'Awaiting Submission', submitted: 'Ready for Review', inProgress: 'In Progress',
      photosRequested: 'Awaiting Photos', completed: 'Completed', delivering: 'Delivering', resubmitted: 'Photos Resubmitted' };
    const keyOf = row => row.photosReadyAt && row.status === 'inProgress' ? 'resubmitted' : row.status;
    const labelOf = key => labels[key] || String(key || 'Unknown').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
    const groups = ['purchased', 'submitted', 'inProgress', 'photosRequested', 'completed'];
    const keys = [...new Set([...groups, ...rows.map(keyOf)])];
    const count = key => rows.filter(row => keyOf(row) === key || (key === 'inProgress' && ['delivering', 'resubmitted'].includes(keyOf(row)))).length;
    let tab = 'active', sort = '', direction = 1, index = 0;
    const buttons = {};
    const metrics = {};
    const summary = element('div', '', { class: 'ycs-queue-summary' });
    const tabs = element('nav', '', { class: 'ycs-queue-tabs', 'aria-label': 'Review queues' });
    const toolbar = element('div', '', { class: 'ycs-queue-toolbar' });
    const search = element('input', '', { type: 'search', placeholder: 'Search by name or email...', 'aria-label': 'Search by name or email' });
    const select = element('select', '', { 'aria-label': 'Filter by status' });
    select.append(element('option', 'All statuses', { value: '' }));
    for (const key of keys) select.append(element('option', labelOf(key), { value: key }));
    const button = (label, handler) => {
      const control = element('button', label, { type: 'button' });
      control.addEventListener('click', handler);
      return control;
    };
    const clear = button('Clear filters', () => { search.value = select.value = ''; update(); search.focus(); });
    const list = element('div', '', { class: 'ycs-queue-table', tabindex: '0', role: 'region', 'aria-label': 'Professional review results' });
    const table = element('table');
    const head = element('thead');
    const headers = element('tr');
    const sortHeaders = {};
    for (const [label, key] of [['Customer', 'name'], ['Status'], ['Submitted', 'submittedAt'], ['Action']]) {
      const th = element('th', key ? '' : label, { scope: 'col' });
      if (key) {
        const control = button(label, () => {
          direction = sort === key ? -direction : 1;
          sort = key;
          update();
        });
        th.append(control);
        sortHeaders[key] = { th, control, label };
      }
      headers.append(th);
    }
    head.append(headers);
    const body = element('tbody');
    table.append(head, body);
    list.append(table);
    const empty = element('div', '', { class: 'ycs-queue-empty' });
    const footer = element('div', '', { class: 'ycs-queue-footer' });
    const results = element('span', '', { role: 'status' });
    const previous = button('Previous', () => { index--; render(); });
    const next = button('Next', () => { index++; render(); });
    footer.append(results, previous, next);
    const inTab = (row, view) => view === 'all' || (view === 'completed') === (row.status === 'completed');
    const rank = key => ({ submitted: 0, resubmitted: 1, inProgress: 2, delivering: 3, photosRequested: 4, purchased: 5 })[key] ?? 6;
    const date = value => Date.parse(value) || 0;
    const compareDate = (a, b) => !a || !b ? Number(!a) - Number(!b) : (a - b) * (sort ? direction : 1);
    const update = () => { index = 0; render(); };
    const render = () => {
      const term = search.value.trim().toLowerCase();
      const filtered = rows.filter(row => inTab(row, tab) &&
        (!select.value || keyOf(row) === select.value || (select.value === 'inProgress' && ['delivering', 'resubmitted'].includes(keyOf(row)))) &&
        (!term || [row.name, row.email].some(value => String(value || '').toLowerCase().includes(term))));
      const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
      filtered.sort((a, b) => (sort === 'name' ? direction * byName(a, b)
        : sort === 'submittedAt' ? compareDate(date(a.submittedAt), date(b.submittedAt))
        : tab === 'active' ? rank(keyOf(a)) - rank(keyOf(b)) || compareDate(date(a.submittedAt), date(b.submittedAt))
        : 0) || byName(a, b) || String(a.customerId).localeCompare(String(b.customerId)));
      const start = index * 25;
      body.replaceChildren();
      for (const row of filtered.slice(start, start + 25)) {
        const key = keyOf(row);
        const tr = element('tr');
        const cell = element('th', '', { scope: 'row' });
        cell.append(element('strong', row.name || 'Customer'));
        if (row.email) cell.append(element('small', row.email));
        const stateCell = element('td');
        stateCell.append(element('span', labelOf(key), { 'data-review-state': key, class: 'ycs-queue-badge' }));
        const action = element('td');
        action.append(link(['inProgress', 'resubmitted'].includes(key) ? 'Continue Review' : 'View Review',
          page + '&mode=admin&customer=' + encodeURIComponent(row.customerId)));
        tr.append(cell, stateCell, element('td', date(row.submittedAt)
          ? new Date(row.submittedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '\u2014'), action);
        body.append(tr);
      }
      const hasFilters = Boolean(term || select.value);
      clear.hidden = !hasFilters;
      empty.hidden = Boolean(filtered.length);
      empty.replaceChildren(element('h2', hasFilters ? 'No matching reviews.' : tab === 'active' ? "You're all caught up."
        : tab === 'completed' ? 'No completed reviews yet.' : 'No professional reviews yet.'),
      element('p', hasFilters ? 'Try a different customer name, email address or status filter.'
        : tab === 'active' ? 'There are no active professional reviews at this time.'
        : tab === 'completed' ? 'Completed professional reviews will appear here.' : 'Professional reviews will appear here.'));
      list.hidden = !filtered.length;
      results.textContent = filtered.length ? 'Showing ' + (start + 1) + '\u2013' + Math.min(start + 25, filtered.length) + ' of ' + filtered.length + ' reviews' : '0 reviews';
      previous.hidden = next.hidden = filtered.length <= 25;
      previous.disabled = index === 0;
      next.disabled = start + 25 >= filtered.length;
      for (const [key, control] of Object.entries(buttons)) control.setAttribute('aria-pressed', String(tab === key));
      for (const [key, control] of Object.entries(metrics)) control.setAttribute('aria-pressed', String(select.value === key));
      for (const [key, { th, control, label }] of Object.entries(sortHeaders)) {
        if (key === sort) th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
        control.textContent = label + (key === sort ? direction === 1 ? ' \u2191' : ' \u2193' : '');
      }
    };
    for (const key of groups) {
      const control = button('', () => {
        if (select.value === key) select.value = '';
        else { tab = key === 'completed' ? 'completed' : 'active'; select.value = key; }
        update();
      });
      control.append(element('strong', String(count(key))), element('span', labelOf(key)));
      metrics[key] = control;
      summary.append(control);
    }
    for (const [key, label] of [['active', 'Active Reviews'], ['completed', 'Completed'], ['all', 'All Reviews']]) {
      buttons[key] = button(label + ' (' + rows.filter(row => inTab(row, key)).length + ')', () => {
        tab = key;
        if (key !== 'all' && select.value && (key === 'completed') !== (select.value === 'completed')) select.value = '';
        update();
      });
      tabs.append(buttons[key]);
    }
    search.addEventListener('input', update);
    select.addEventListener('change', update);
    toolbar.append(search, select, clear);
    content.append(summary, tabs, toolbar, list, empty, footer);
    render();
  }
  let draftDirty = false;
  window.addEventListener('beforeunload', (event) => {
    if (!draftDirty) return;
    event.preventDefault();
    event.returnValue = '';
  });
  function showAdmin(data) {
    const { record, customer: person, status: reviewStatus } = data;
    const name = person?.name || 'Customer';
    const submitted = record?.submittedAt;
    const date = (value) => new Date(value).toLocaleString();
    const readyToResume = reviewStatus === 'inProgress' && record?.photosReadyAt;
    const header = element('header', '', { class: 'ycs-review-admin-header' });
    const back = link('Back to Professional Reviews', page + '&mode=admin');
    header.append(back, element('h2', name));
    if (person?.email) header.append(link(person.email, 'mailto:' + person.email));
    const meta = element('div', '', { class: 'ycs-review-admin-meta' });
    meta.append(element('strong', readyToResume ? 'Photos Resubmitted' : states[reviewStatus][0], { class: 'ycs-review-status-badge' }));
    if (submitted) meta.append(element('span', 'Submitted ' + date(submitted)));
    const entitlement = record?.entitlement;
    if (entitlement?.type === 'complimentaryTest') meta.append(element('span', 'Complimentary test review'));
    else if (entitlement?.orderName) meta.append(element('span', entitlement.orderName));
    header.append(meta);
    content.append(header);
    if (!record) return;

    const action = (label, onClick, primary = false) => {
      const control = element('button', label, { type: 'button', class: 'ycs-management-button' + (primary ? '' : ' ycs-management-button--secondary') });
      control.addEventListener('click', onClick);
      return control;
    };
    function ask(title, build, label, callback) {
      const dialog = element('dialog', '', { class: 'ycs-review-dialog', 'aria-labelledby': 'review-dialog-title' });
      const form = element('form');
      form.append(element('h2', title, { id: 'review-dialog-title' }));
      build(form);
      const row = element('div', '', { class: 'ycs-review-actions' });
      if (label !== 'Close') row.append(action('Cancel', () => dialog.close()));
      row.append(element('button', label, { class: 'ycs-management-button', type: 'submit' }));
      form.append(row);
      form.addEventListener('submit', (event) => { event.preventDefault(); dialog.close(); callback(); });
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      dialog.append(form);
      content.append(dialog);
      dialog.showModal();
    }
    const pairs = (parent, fields) => {
      const list = element('dl', '', { class: 'ycs-review-facts' });
      for (const [key, value] of fields) if (value) list.append(element('dt', key), element('dd', value));
      if (list.children.length) parent.append(list);
    };
    if (reviewStatus === 'submitted') {
      header.append(element('p', 'The customer can still edit their submission. Starting the review will lock their submitted information and photos.'),
        action('Start Review', () => send({ operation: 'start' }), true));
    } else {
      const locked = element('p', '', { class: 'ycs-review-lock' });
      const icon = element('span', '', { 'aria-hidden': 'true' });
      icon.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4"/></svg>';
      locked.append(icon, 'Customer submission is locked.');
      header.append(locked);
      if (record.startedAt) header.append(element('p', 'Review started ' + date(record.startedAt)));
      if (readyToResume) header.append(action('Resume Review', () => send({ operation: 'resume' }), true));
      if (reviewStatus === 'photosRequested') header.append(element('p', 'Additional photos have been requested.'));
    }

    const columns = element('div', '', { class: 'ycs-review-admin-columns' });
    const photos = element('section');
    const info = element('div', '', { class: 'ycs-review-admin-info' });
    photos.append(element('h2', 'Submitted Photos'));
    columns.append(photos, info);
    content.append(columns);
    function photoGroup(title, entries, tools = false) {
      if (!entries.length) return;
      photos.append(element('h3', title));
      const grid = element('div', '', { class: 'ycs-review-photos ycs-review-admin-photos' });
      entries.forEach(({ id }, index) => {
        const tile = element('figure');
        const caption = title + ' ' + (index + 1);
        const src = url + '&photo=' + encodeURIComponent(id);
        const image = element('img', '', { src, alt: caption, loading: 'lazy' });
        const zoom = action('', () => ask(caption, form => form.append(element('img', '', { src, alt: caption, class: 'ycs-review-enlarged' })), 'Close', () => {}));
        zoom.className = 'ycs-review-photo-zoom';
        zoom.setAttribute('aria-label', 'Enlarge ' + caption);
        zoom.append(image);
        tile.append(zoom);
        if (tools) {
          const search = new URLSearchParams({ reviewCustomer: customer, reviewPhoto: id });
          const toolLinks = element('figcaption', '', { class: 'ycs-review-actions' });
          for (const [label, path] of [['Open Structured Analysis', '/pages/tools-structured'], ['Open Lip & Draping Studio', '/pages/tools-lip-draping']]) {
            const tool = link(label, path + '?' + search);
            tool.target = '_blank';
            tool.rel = 'noopener';
            toolLinks.append(tool);
          }
          tile.append(toolLinks);
        }
        grid.append(tile);
      });
      photos.append(grid);
    }
    const additional = new Set(record.additionalPhotoIds || (record.photoRequests?.length
      ? (record.consents || []).filter(({ at }) => at >= record.photoRequests[0].at).flatMap(({ photoIds }) => photoIds || []) : []));
    const submittedPhotos = record.photos || [];
    photoGroup('Analysis Photos', submittedPhotos.filter(({ id }) => !additional.has(id)), true);
    if (record.eyePhoto) photoGroup('Eye Close-up', [record.eyePhoto]);
    photoGroup('Additional Photos', submittedPhotos.filter(({ id }) => additional.has(id)), true);
    const infoSection = (title) => {
      const block = element('section');
      block.append(element('h2', title));
      info.append(block);
      return block;
    };
    const answers = record.appearance;
    if (answers) pairs(infoSection('Customer Details'), [['Eye color', answers.eyes], ['Current hair color', answers.hair],
      ['Colors their hair', typeof answers.colorsHair === 'boolean' ? (answers.colorsHair ? 'Yes' : 'No') : ''],
      ['Natural hair color', answers.colorsHair && answers.naturalHair], ['Hair color before going gray', answers.beforeGray]]);
    if (record.notes) infoSection('Customer Notes').append(element('p', record.notes, { class: 'ycs-review-explanation' }));
    if (record.analysis) pairs(infoSection("Customer's DIY Results"), [['Preliminary color type', record.analysis.name || record.analysis.code],
      ['Depth', record.analysis.depth], ['Undertone', record.analysis.undertone], ['Chroma', record.analysis.chroma]]);
    if (reviewStatus === 'photosRequested' && record.photoRequests?.length) {
      infoSection('Instructions Sent to Customer').append(element('p', record.photoRequests.at(-1).instructions, { class: 'ycs-review-explanation' }));
    }
    if (reviewStatus === 'completed' && record.findings) {
      const result = section('Professional Results');
      pairs(result, [['Final color type', record.findings.name], ['Assigned digital palette', record.findings.code],
        ['Completed', record.completedAt && date(record.completedAt)], ['Analyst ID', record.assignedAnalyst]]);
      renderProfessionalFindings(result, record.findings);
    } else if (['inProgress', 'photosRequested', 'delivering'].includes(reviewStatus)) {
      const panel = section('Professional Evaluation');
      const palette = element('label', 'Final Color Type and Digital Palette');
      const select = element('select');
      select.append(element('option', 'Select a palette', { value: '' }));
      for (const code of paletteCodes) select.append(element('option', paletteName(code), { value: code }));
      select.value = record.draft?.code || '';
      palette.append(select);
      panel.append(palette);
      const editable = reviewStatus === 'inProgress' && !readyToResume;
      select.disabled = !editable;
      const initial = normalizeEvaluation(record.draft?.evaluation);
      const context = { firstName: person?.firstName, diyName: record.analysis?.name || paletteName(record.analysis?.code || '') };
      let templates = evaluationTemplates(select.value, initial.variant, context);
      const legacy = record.draft?.explanation;
      if (legacy) {
        const prior = element('details');
        prior.append(element('summary', 'Original free-form draft'), element('p', legacy, { class: 'ycs-review-explanation' }));
        panel.append(prior);
      }
      const intro = element('fieldset', '', { class: 'ycs-review-eval-choices' });
      intro.append(element('legend', 'Review Introduction'));
      for (const [value, label] of Object.entries(introductionChoices)) {
        const choice = element('label');
        const radio = element('input', '', { type: 'radio', name: 'intro-variant', value });
        radio.checked = initial.variant === value;
        radio.disabled = !editable;
        choice.append(radio, ' ' + label);
        intro.append(choice);
      }
      panel.append(intro);
      const variantError = element('small', '', { id: 'review-error-variant', class: 'ycs-review-field-error' });
      intro.setAttribute('aria-describedby', variantError.id);
      intro.append(variantError);
      const fields = {};
      const labels = { introduction: 'Introduction', depth: 'Depth', undertone: 'Undertone', chroma: 'Chroma', notes: 'Additional Notes' };
      const hints = {
        depth: "Optional: Add observations about the customer's natural depth.",
        undertone: "Optional: Describe what made this undertone the best fit.",
        chroma: 'Optional: Describe what you observed when comparing colors.',
        notes: 'Address any specific questions or concerns the customer shared, or include additional observations relevant to their professional color analysis.'
      };
      const introWarning = element('p', '', { role: 'status' });
      let checkIntro = false;
      for (const key of evaluationFields) {
        const field = element('div', '', { class: 'ycs-review-eval-field' });
        const label = element('label', labels[key], { for: 'review-eval-' + key });
        const body = element('textarea', '', { id: 'review-eval-' + key, rows: key === 'introduction' ? '7' : '4', maxlength: '4000' });
        const problem = element('small', '', { id: 'review-error-' + key, class: 'ycs-review-field-error' });
        body.setAttribute('aria-describedby', (hints[key] ? 'review-hint-' + key + ' ' : '') + problem.id);
        body.value = initial[key] || (editable ? templates[key] || '' : '');
        body.readOnly = !editable;
        field.append(label);
        if (hints[key]) field.append(element('small', hints[key], { id: 'review-hint-' + key }));
        if (key === 'notes') body.placeholder = "Include any additional observations about the customer's coloring, gray hair, colored hair, olive undertones, or questions they raised in their submission.";
        field.append(body, problem);
        if (editable && key !== 'notes') field.append(action('Reset to template', () => {
          if (body.value.trim() && body.value !== templates[key] && !window.confirm('Replace your edited copy with the current template?')) return;
          body.value = templates[key] || '';
          if (key === 'introduction') checkIntro = false;
          update();
        }));
        if (key === 'introduction') field.append(introWarning);
        panel.append(field);
        fields[key] = { body, label, problem };
      }
      const getVariant = () => intro.querySelector('input:checked')?.value || '';
      const payload = () => ({ code: select.value, evaluation: normalizeEvaluation({
        variant: getVariant(), ...Object.fromEntries(evaluationFields.map((key) => [key, fields[key].body.value]))
      }) });
      function updateTemplates(variant, previous) {
        const updated = evaluationTemplates(select.value, variant, context);
        for (const key of ['introduction', 'depth', 'undertone', 'chroma']) {
          const body = fields[key].body;
          if (!body.value.trim() || body.value === previous[key]) body.value = updated[key] || '';
          else if (key === 'introduction' && previous[key] !== updated[key]) checkIntro = true;
        }
        templates = updated;
      }
      let complete, preview;
      function update() {
        const { code, evaluation } = payload();
        const traits = professionalTraits(code);
        for (const key of ['depth', 'undertone', 'chroma']) fields[key].label.textContent = labels[key] + (traits ? ': ' + traits[key] : ' Explanation');
        const mismatch = evaluation.variant === 'confirm' && record.analysis?.code && code && record.analysis.code !== code;
        introWarning.textContent = mismatch ? 'The professional color type differs from the DIY result. Check the introduction variation.'
          : checkIntro ? 'The final palette changed. Check your personalized introduction before delivering.' : '';
        const errors = editable && code ? evaluationErrors(code, evaluation) : {};
        variantError.textContent = errors.variant || '';
        for (const key of evaluationFields) {
          fields[key].problem.textContent = errors[key] || '';
          fields[key].body.setAttribute('aria-invalid', Boolean(errors[key]));
        }
        if (editable) draftDirty = code !== (record.draft?.code || '') || JSON.stringify(evaluation) !== JSON.stringify(initial);
        if (complete) complete.disabled = !code || (editable && (Boolean(Object.keys(errors).length) || Boolean(mismatch)));
        if (preview) preview.disabled = !code;
      }
      select.addEventListener('change', () => { updateTemplates(getVariant(), templates); update(); });
      for (const field of Object.values(fields)) field.body.addEventListener('input', update);
      let variant = initial.variant;
      intro.addEventListener('change', () => {
        const next = getVariant();
        const body = fields.introduction.body;
        if (body.value.trim() && body.value !== templates.introduction &&
            !window.confirm('Replace your edited introduction with this variation?')) {
          intro.querySelectorAll('input').forEach((radio) => { radio.checked = radio.value === variant; });
          return;
        }
        body.value = '';
        variant = next;
        checkIntro = false;
        updateTemplates(next, templates);
        update();
      });
      if (editable || reviewStatus === 'delivering') {
        const row = element('div', '', { class: 'ycs-review-actions' });
        complete = action(reviewStatus === 'delivering' ? 'Retry Delivery' : 'Complete & Deliver Review', () => {
          ask('Complete and Deliver Review?', form => {
            pairs(form, [['Customer', name], ['Final color type', paletteName(select.value)], ['Digital palette', select.value]]);
            form.append(element('p', "This will complete the professional color analysis review and deliver the selected digital color palette to the customer's My YCS account. The customer can view their results in My YCS."));
          }, 'Complete & Deliver Review', () => send({ operation: 'complete', ...payload() }));
        }, true);
        if (editable) {
          const draft = action('Save Draft', () => send({ operation: 'draft', ...payload() }));
          const request = action('Request Additional Photos', () => {
            let instructions;
            ask('Request Additional Photos', form => {
              const label = element('label', 'Instructions for the customer');
              instructions = element('textarea', '', { required: '', maxlength: '4000', rows: '5',
                placeholder: 'Explain which additional photos are needed and provide any specific lighting, positioning, or other instructions.' });
              instructions.addEventListener('input', () => instructions.setCustomValidity(instructions.value.trim() ? '' : 'Add instructions for the customer.'));
              label.append(instructions);
              form.append(label);
            }, 'Send Request', () => send({ operation: 'requestPhotos', ...payload(), instructions: instructions.value }));
          });
          preview = action('Preview Review', () => {
            const { code, evaluation } = payload();
            ask('Administrative Preview', form => {
              form.append(element('h3', 'Your Professional Color Analysis Review'));
              renderProfessionalFindings(form, { code, name: paletteName(code), ...professionalTraits(code), evaluation,
                analystName: data.analystName }, { preview: true });
            }, 'Close', () => {});
          });
          row.append(draft, request, preview);
        }
        row.append(complete);
        panel.append(row);
      }
      update();
    }
    if (data.canResetTestReview) {
      section('Administrative Testing').append(action('Reset Test Review', () => {
        if (window.confirm('Permanently clear this test review? DIY progress, original photos, and access will stay unchanged.')) {
          send({ operation: 'resetTestReview', reviewId: record.id });
        }
      }));
    }
  }
  async function refresh(editing = false) {
    status.textContent = 'Loading professional review...';
    try {
      const data = await load(url + (editing ? '&edit=1' : ''));
      const record = data.record;
      content.replaceChildren();
      status.textContent = '';
      if (data.rows) { showQueue(data.rows); return; }
      if (admin) { showAdmin(data); return; }
      const state = states[data.status];
      content.append(element('h2', state[0]), element('p', state[1]));
      if (editing) { showForm(data, true); return; }
      if (!admin && data.status === 'submitted') {
        const edit = element('button', 'Edit Submission', { type: 'button', class: 'ycs-management-button' });
        edit.addEventListener('click', () => refresh(true));
        content.append(edit);
      }
      if (!admin && ['inProgress', 'photosRequested', 'delivering'].includes(data.status)) {
        const correction = element('p', 'Need to correct your submission? Email ');
        correction.append(link('support@yourcolorstyle.com', 'mailto:support@yourcolorstyle.com'), '.');
        content.append(correction);
      }
      if (record?.submittedAt) content.append(element('p', 'Submitted ' + new Date(record.submittedAt).toLocaleDateString()));
      if (record?.findings) {
        const results = section(record.findings.evaluation ? 'Your Professional Color Analysis Review' : 'Your professional results');
        if (!record.findings.evaluation) results.append(element('p', record.findings.name || record.findings.code),
          element('p', [record.findings.depth, record.findings.undertone, record.findings.chroma].filter(Boolean).join(' / ')));
        renderProfessionalFindings(results, record.findings, { linkToPalette: true });
        if (!record.findings.evaluation) results.append(link('Open My Digital Palette', '/pages/my-colors?view=my-colors-personal&colorTab=palette&palette=' + encodeURIComponent(record.findings.code), true));
      }
      if (record?.photoRequests?.length && data.status === 'photosRequested') {
        section('Instructions from your analyst').append(element('p', record.photoRequests.at(-1).instructions, { class: 'ycs-review-explanation' }));
      }
    if (record?.photos?.length) {
      const submitted = section('Submitted photos');
      const grid = photosGrid(record.photos, 'photo', false);
      submitted.append(grid);
    }
      if (record?.appearance || record?.eyePhoto) {
        const details = section('Submitted eye and hair details');
        const answers = record.appearance;
        if (answers) {
          const list = element('dl');
          for (const [label, value] of [['Eye color', answers.eyes], ['Current hair color', answers.hair],
            ['Colors hair', answers.colorsHair ? 'Yes' : 'No'], ['Hair color without coloring', answers.naturalHair],
            ['Hair color before going gray', answers.beforeGray]]) {
            if (value) list.append(element('dt', label), element('dd', value));
          }
          details.append(list);
        }
        if (record.eyePhoto) {
          details.append(element('h3', 'Eye close-up'), photosGrid([record.eyePhoto], 'photo', false, 'Eye close-up'));
        }
      }
      if (record?.notes) section('Anything else you shared').append(element('p', record.notes, { class: 'ycs-review-explanation' }));
      if (!admin && ['purchased', 'photosRequested'].includes(data.status)) showForm(data);
      else if (record?.analysis) analysisPanel(record.analysis);
    } catch (error) {
      status.textContent = queue ? 'Professional reviews could not be loaded.' : error.message;
      if (queue) {
        const retry = element('button', 'Retry', { type: 'button', class: 'ycs-management-button' });
        retry.addEventListener('click', () => { retry.remove(); refresh(); });
        content.replaceChildren(retry);
      }
    }
  }
  await refresh();
}
