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
  const url = api + (admin ? '&mode=admin' + (customer ? '&customer=' + encodeURIComponent(customer) : '') : '');
  const status = root.querySelector('[data-review-status]');
  const content = root.querySelector('[data-review-body]');
  if (admin) root.querySelector('h1').textContent = 'Professional Reviews';
  let busy = false;
  async function send(payload, feedback = status) {
    if (busy) return;
    busy = true;
    feedback.textContent = 'Saving review...';
    const buttons = [...content.querySelectorAll('button')].filter(button => !button.disabled);
    buttons.forEach(button => { button.disabled = true; });
    try {
      await load(url, payload);
      await refresh();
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
    const panel = section('Review Queue');
    const select = element('select', '', { 'aria-label': 'Filter by status' });
    select.append(element('option', 'All statuses', { value: '' }));
    for (const [key, state] of Object.entries(states)) select.append(element('option', state[0], { value: key }));
    const list = element('div');
    const render = () => {
      list.replaceChildren();
      for (const row of rows.filter(entry => !select.value || entry.status === select.value)) {
        const item = element('section');
        item.append(element('h2', row.name), element('p', row.email || ''),
          element('p', [states[row.status]?.[0], row.code, row.submittedAt?.slice(0, 10)].filter(Boolean).join(' / ')),
          link('Open Review', page + '&mode=admin&customer=' + encodeURIComponent(row.customerId), true));
        list.append(item);
      }
      if (!list.children.length) list.append(element('p', 'No reviews match this status.'));
    };
    select.addEventListener('change', render);
    panel.append(select, list);
    render();
  }
  function showAdmin(data) {
    const record = data.record;
    if (!record) return;
    const panel = section('Professional evaluation');
    const actions = element('div', '', { class: 'ycs-review-actions' });
    const button = (label, args) => {
      const control = element('button', label, { type: 'button', class: 'ycs-management-button' });
      control.addEventListener('click', () => send(args()));
      actions.append(control);
    };
    if (data.status === 'submitted') button('Start Review', () => ({ operation: 'start' }));
    if (['submitted', 'inProgress', 'delivering'].includes(data.status)) {
      const palette = element('label', 'Final color type and digital palette ');
      const select = element('select');
      select.append(element('option', 'Select a palette', { value: '' }));
      for (const code of paletteCodes) select.append(element('option', code, { value: code }));
      select.value = record.draft?.code || '';
      palette.append(select);
      const explanation = element('label', 'Personalized explanation');
      const body = element('textarea', '', { maxlength: '8100' });
      body.value = record.draft?.explanation || '';
      explanation.append(body);
      panel.append(palette, explanation);
      if (data.status !== 'delivering') {
        const request = element('label', 'Instructions for additional photos');
        const instructions = element('textarea', '', { maxlength: '4000' });
        request.append(instructions);
        panel.append(request);
        button('Save Draft', () => ({ operation: 'draft', code: select.value, explanation: body.value }));
        button('Request Additional Photos', () => ({ operation: 'requestPhotos', instructions: instructions.value }));
      } else { select.disabled = true; body.disabled = true; }
      button(data.status === 'delivering' ? 'Retry Delivery' : 'Complete & Deliver Review',
        () => ({ operation: 'complete', code: select.value, explanation: body.value }));
    }
    if (actions.childElementCount) panel.append(actions);
    if (data.canResetTestReview) {
      const reset = element('button', 'Reset Test Review', { type: 'button', class: 'ycs-management-button' });
      reset.addEventListener('click', () => {
        if (window.confirm('Permanently clear this test review? DIY progress, original photos, and access will stay unchanged.')) {
          send({ operation: 'resetTestReview', reviewId: record.id });
        }
      });
      section('Test review').append(reset);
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
      if (admin) content.append(link('Back to Professional Reviews', page + '&mode=admin'));
      if (data.customer) content.append(element('h2', data.customer.name || 'Customer'),
        element('p', data.customer.email || ''), element('p', record?.entitlement?.orderName || ''));
      const state = states[data.status];
      content.append(element('h2', state[0]), element('p', state[1]));
      if (editing) { showForm(data, true); return; }
      if (!admin && data.status === 'submitted') {
        const edit = element('button', 'Edit Submission', { type: 'button', class: 'ycs-management-button' });
        edit.addEventListener('click', () => refresh(true));
        content.append(edit);
      }
      if (!admin && ['inProgress', 'photosRequested', 'delivering', 'completed'].includes(data.status)) {
        const correction = element('p', 'Need to correct your submission? Email ');
        correction.append(link('support@yourcolorstyle.com', 'mailto:support@yourcolorstyle.com'), '.');
        content.append(correction);
      }
      if (record?.submittedAt) content.append(element('p', 'Submitted ' + new Date(record.submittedAt).toLocaleDateString()));
      if (record?.findings) {
        const results = section('Your professional results');
        results.append(element('p', record.findings.name || record.findings.code),
          element('p', [record.findings.depth, record.findings.undertone, record.findings.chroma].filter(Boolean).join(' / ')),
          element('p', record.findings.explanation, { class: 'ycs-review-explanation' }));
        if (!admin) results.append(link('Open My Digital Palette', '/pages/my-colors?view=my-colors-personal&colorTab=palette&palette=' + encodeURIComponent(record.findings.code), true));
      }
      if (record?.photoRequests?.length && data.status === 'photosRequested') {
        section('Instructions from your analyst').append(element('p', record.photoRequests.at(-1).instructions, { class: 'ycs-review-explanation' }));
      }
    if (record?.photos?.length) {
      const submitted = section('Submitted photos');
      const grid = photosGrid(record.photos, 'photo', false);
      if (admin) record.photos.forEach(({ id }, index) => {
        const search = new URLSearchParams({ reviewCustomer: customer, reviewPhoto: id });
        const tools = element('div', '', { class: 'ycs-review-actions' });
        tools.append(link('Structured Analysis', '/pages/tools-structured?' + search),
          link('Lip & Draping Studio', '/pages/tools-lip-draping?' + search));
        grid.children[index].append(tools);
      });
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
      if (admin) showAdmin(data);
      if (!admin && ['purchased', 'photosRequested'].includes(data.status)) showForm(data);
      else if (record?.analysis) analysisPanel(record.analysis);
    } catch (error) { status.textContent = error.message; }
  }
  await refresh();
}
