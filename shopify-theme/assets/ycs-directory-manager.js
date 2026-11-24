(function () {
  'use strict';

  var root = document.querySelector('[data-directory-manager]');
  if (!root) return;

  var form = root.querySelector('[data-form]');
  var globalStatus = root.querySelector('[data-msg]');
  var formStatus = root.querySelector('[data-form-status]');
  var preview = root.querySelector('[data-preview]');
  var previewCard = root.querySelector('[data-preview-card]');
  var loading = root.querySelector('[data-load]');
  var imagePreview = root.querySelector('[data-image]');
  var actorCustomerId = String(root.dataset.customerId || '');
  var isAdmin = root.dataset.directoryAdmin === 'true';
  var requestedCustomerId = new URLSearchParams(window.location.search).get('consultantId') || '';
  var managedCustomerId = isAdmin && /^\d+$/.test(requestedCustomerId) ? requestedCustomerId : actorCustomerId;
  var isManagingConsultant = managedCustomerId !== actorCustomerId;
  var endpoint = root.dataset.url + '?action=colorAnalystDirectory' + (isManagingConsultant ? '&targetCustomerId=' + encodeURIComponent(managedCustomerId) : '');
  var draftKey = 'ycs-directory-draft-' + managedCustomerId;
  var listingCacheKey = 'ycs-directory-listing-' + managedCustomerId;
  var listing = null;
  var image = { imageUrl: '', imagePublicId: '' };
  var saveTimer = null;
  var requiredFieldLabels = {
    name: 'your name',
    city: 'city',
    stateProvince: 'state / province',
    country: 'country',
    services: 'services offered',
    contactEmail: 'contact email',
    bio: 'short bio'
  };

  function setManagedCustomer(customerId) {
    var id = String(customerId || '').trim();
    if (!/^\d+$/.test(id)) {
      var status = root.querySelector('[data-admin-status]');
      if (status) {
        status.hidden = false;
        status.textContent = 'Enter a valid Shopify customer ID.';
      }
      return;
    }
    var url = new URL(window.location.href);
    if (id === actorCustomerId) url.searchParams.delete('consultantId');
    else url.searchParams.set('consultantId', id);
    window.location.assign(url.toString());
  }

  function setManagedHeading(label) {
    if (!isManagingConsultant) return;
    var heading = root.querySelector('[data-directory-heading]');
    var intro = root.querySelector('[data-directory-intro]');
    if (heading) heading.textContent = label ? label + ' Directory Listing' : 'Consultant Directory Listing';
    if (intro) intro.textContent = 'Create and manage this consultant\'s listing in the Your Color Style Color Analyst Directory.';
  }

  function initializeAdminManager() {
    if (!isAdmin) return;
    var select = root.querySelector('[data-admin-consultant]');
    var idInput = root.querySelector('[data-admin-customer-id]');
    var loadButton = root.querySelector('[data-admin-load]');
    var status = root.querySelector('[data-admin-status]');
    if (idInput) idInput.value = managedCustomerId;
    if (loadButton) loadButton.addEventListener('click', function () { setManagedCustomer(idInput.value); });
    if (idInput) idInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); setManagedCustomer(idInput.value); }
    });
    if (select) select.addEventListener('change', function () { setManagedCustomer(this.value); });
    fetch(root.dataset.url + '?action=colorAnalystDirectory&admin=consultants').then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) throw new Error(data.error || 'Unable to load consultants');
        return data;
      });
    }).then(function (data) {
      var selectedLabel = '';
      (data.consultants || []).forEach(function (consultant) {
        if (consultant.customerId === actorCustomerId) return;
        var option = document.createElement('option');
        option.value = consultant.customerId;
        var identity = consultant.name || consultant.email || ('Customer ' + consultant.customerId);
        var state = consultant.listingStatus === 'published' ? 'Published' : (consultant.listingStatus === 'draft' ? 'Draft' : 'No listing');
        option.textContent = identity + ' — ' + state;
        option.selected = consultant.customerId === managedCustomerId;
        if (option.selected) selectedLabel = identity;
        select.appendChild(option);
      });
      if (isManagingConsultant && !selectedLabel) {
        var option = document.createElement('option');
        option.value = managedCustomerId;
        option.textContent = 'Customer ' + managedCustomerId;
        option.selected = true;
        select.appendChild(option);
      }
      setManagedHeading(selectedLabel);
    }).catch(function (error) {
      status.hidden = false;
      status.textContent = error.message;
      setManagedHeading('');
    });
  }

  function request(body) {
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) {
          var error = new Error(data.error || 'Something went wrong.');
          error.errors = data.errors;
          throw error;
        }
        return data;
      });
    });
  }

  function showMessage(message, isError) {
    globalStatus.hidden = !message;
    globalStatus.textContent = message || '';
    globalStatus.className = isError ? 'error' : '';
    if (message && isError) globalStatus.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function showFormStatus(message) {
    formStatus.hidden = !message;
    formStatus.textContent = message || '';
  }

  function value(name) {
    return form.elements[name].value.trim();
  }

  function formData() {
    return {
      name: value('name'),
      businessName: value('businessName'),
      city: value('city'),
      stateProvince: value('stateProvince'),
      country: value('country'),
      services: value('services'),
      websiteUrl: value('websiteUrl'),
      contactEmail: value('contactEmail'),
      socialUrl: value('socialUrl'),
      bio: value('bio'),
      imageUrl: image.imageUrl,
      imagePublicId: image.imagePublicId,
      status: listing ? listing.status : 'draft'
    };
  }

  function fill(data) {
    Object.keys(data || {}).forEach(function (key) {
      if (form.elements[key] && key !== 'image') form.elements[key].value = data[key] || '';
    });
    image = { imageUrl: data.imageUrl || '', imagePublicId: data.imagePublicId || '' };
    imagePreview.hidden = !image.imageUrl;
    imagePreview.src = image.imageUrl;
    root.querySelector('[data-count]').textContent = form.elements.bio.value.length;
  }

  function savedDraft() {
    try { return JSON.parse(localStorage.getItem(draftKey) || 'null'); }
    catch (error) { return null; }
  }

  function cachedListing() {
    try { return JSON.parse(localStorage.getItem(listingCacheKey) || 'null'); }
    catch (error) { return null; }
  }

  function cacheListing(data) {
    try {
      if (data) localStorage.setItem(listingCacheKey, JSON.stringify(data));
      else localStorage.removeItem(listingCacheKey);
    } catch (error) {
      // Storage can be unavailable in private browsing; the server remains authoritative.
    }
  }

  function persistDraft() {
    localStorage.setItem(draftKey, JSON.stringify(formData()));
    showFormStatus('Draft saved automatically.');
  }

  function scheduleDraftSave() {
    showFormStatus('Saving draft...');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistDraft, 500);
  }

  function formatsFor(data) {
    if (data.services === 'Both') return ['ONLINE', 'IN PERSON'];
    if (data.services === 'Virtual') return ['ONLINE'];
    if (data.services === 'In-Person') return ['IN PERSON'];
    return [];
  }

  function displayLocation(data) {
    var country = String(data.country || '').trim();
    var isUS = /^(us|usa|u\.s\.|u\.s\.a\.|united states|united states of america)$/i.test(country);
    return [data.city, data.stateProvince, isUS ? '' : country].filter(Boolean).join(', ');
  }

  function safeUrl(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch (error) { return null; }
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function renderCard(data) {
    var card = node('article', 'analyst-card');
    var media = node('div', 'analyst-card__media');
    if (data.imageUrl) {
      var photo = node('img', 'analyst-card__image');
      photo.src = data.imageUrl;
      photo.alt = data.businessName || data.name || 'Directory listing photo';
      photo.width = 320;
      photo.height = 400;
      media.appendChild(photo);
    }
    var badges = node('div', 'analyst-card__badges');
    formatsFor(data).forEach(function (format) {
      badges.appendChild(node('span', 'analyst-card__badge' + (format === 'ONLINE' ? ' analyst-card__badge--online' : ''), format));
    });
    media.appendChild(badges);
    card.appendChild(media);

    var content = node('div', 'analyst-card__content');
    content.appendChild(node('h2', '', data.businessName || data.name || 'Your Directory Listing'));
    if (data.businessName && data.name) content.appendChild(node('p', 'analyst-card__name', data.name));
    content.appendChild(node('div', 'analyst-card__location', displayLocation(data)));
    content.appendChild(node('p', 'analyst-card__bio', data.bio || 'Your short bio will appear here.'));
    var links = node('div', 'analyst-card__links');
    var website = safeUrl(data.websiteUrl);
    if (website) {
      var websiteLink = node('a', 'preview-button', 'Visit Website');
      websiteLink.href = website;
      websiteLink.target = '_blank';
      websiteLink.rel = 'noopener noreferrer';
      links.appendChild(websiteLink);
    }
    if (data.contactEmail) {
      var firstName = String(data.name || '').trim().split(/\s+/)[0];
      var emailLink = node('a', 'analyst-card__email', (firstName ? 'Email ' + firstName : 'Email Analyst') + ' →');
      emailLink.href = 'mailto:' + data.contactEmail;
      links.appendChild(emailLink);
    }
    content.appendChild(links);
    card.appendChild(content);
    previewCard.replaceChildren(card);
  }

  function comparable(data) {
    var fields = ['name', 'businessName', 'city', 'stateProvince', 'country', 'services', 'websiteUrl', 'contactEmail', 'socialUrl', 'bio', 'imageUrl', 'imagePublicId'];
    return JSON.stringify(fields.map(function (field) { return String((data && data[field]) || '').trim(); }));
  }

  function updateActionLabels(previewData) {
    var published = listing && listing.status === 'published';
    var changed = published && comparable(previewData || savedDraft() || listing) !== comparable(listing);
    root.querySelectorAll('[data-publish]').forEach(function (button) {
      button.textContent = published ? 'Update Listing' : 'Publish Listing';
    });
    root.querySelectorAll('[data-update]').forEach(function (button) {
      button.hidden = !changed;
    });
    root.querySelectorAll('[data-status-action]').forEach(function (button) {
      button.textContent = published ? 'Unpublish' : 'Publish Listing';
      button.classList.toggle('btn', !published);
      button.classList.toggle('link', published);
    });
  }

  function showPreview(data) {
    clearTimeout(saveTimer);
    if (!form.hidden) persistDraft();
    renderCard(data || formData());
    form.hidden = true;
    preview.hidden = false;
    updateActionLabels(data || formData());
    showFormStatus('');
  }

  function showForm() {
    var draft = savedDraft();
    fill(draft || listing || {});
    preview.hidden = true;
    form.hidden = false;
    form.querySelectorAll('[data-cancel]').forEach(function (button) { button.hidden = !listing; });
    updateActionLabels(draft || listing || {});
    showMessage('');
  }

  function publish() {
    var data = form.hidden ? (savedDraft() || listing) : formData();
    var missingFields = Object.keys(requiredFieldLabels).filter(function (field) {
      return !String((data && data[field]) || '').trim();
    });
    if (!data || !data.imageUrl) missingFields.push('image');
    if (missingFields.length) {
      if (form.hidden) showForm();
      var firstMissing = missingFields[0];
      var firstInput = firstMissing === 'image' ? form.elements.image : form.elements[firstMissing];
      var labels = missingFields.map(function (field) {
        return field === 'image' ? 'profile photo or business logo' : requiredFieldLabels[field];
      });
      showMessage('Please complete: ' + labels.join(', ') + '.', true);
      if (firstInput) {
        firstInput.setAttribute('aria-invalid', 'true');
        firstInput.focus({ preventScroll: true });
      }
      return;
    }
    showMessage('Publishing listing...');
    root.querySelectorAll('[data-publish], [data-update], [data-status-action]').forEach(function (button) { button.disabled = true; });
    request({ operation: 'publish', listing: data }).then(function (response) {
      listing = response.listing;
      cacheListing(listing);
      localStorage.removeItem(draftKey);
      fill(listing);
      form.hidden = true;
      showPreview(listing);
      showMessage(isManagingConsultant ? 'The consultant listing is published.' : 'Your listing is published.');
    }).catch(function (error) {
      var errorFields = error.errors ? Object.keys(error.errors) : [];
      var errorLabels = errorFields.map(function (field) {
        return field === 'imageUrl' ? 'profile photo or business logo' : (requiredFieldLabels[field] || field);
      });
      showMessage(error.message + (errorLabels.length ? ': ' + errorLabels.join(', ') + '.' : ''), true);
    }).finally(function () {
      root.querySelectorAll('[data-publish], [data-update], [data-status-action]').forEach(function (button) { button.disabled = false; });
    });
  }

  function unpublish() {
    showMessage('Unpublishing listing...');
    root.querySelectorAll('[data-status-action]').forEach(function (button) { button.disabled = true; });
    request({ operation: 'unpublish' }).then(function (response) {
      listing = response.listing;
      cacheListing(listing);
      updateActionLabels(listing);
      showMessage(isManagingConsultant ? 'The consultant listing has been unpublished.' : 'Your listing has been unpublished.');
    }).catch(function (error) {
      showMessage(error.message, true);
    }).finally(function () {
      root.querySelectorAll('[data-status-action]').forEach(function (button) { button.disabled = false; });
    });
  }

  root.querySelectorAll('[data-edit]').forEach(function (button) { button.addEventListener('click', showForm); });
  root.querySelectorAll('[data-preview-button]').forEach(function (button) { button.addEventListener('click', function () { showPreview(formData()); }); });
  root.querySelectorAll('[data-publish]').forEach(function (button) { button.addEventListener('click', publish); });
  root.querySelectorAll('[data-update]').forEach(function (button) { button.addEventListener('click', publish); });
  root.querySelectorAll('[data-status-action]').forEach(function (button) {
    button.addEventListener('click', function () { listing && listing.status === 'published' ? unpublish() : publish(); });
  });
  root.querySelectorAll('[data-cancel]').forEach(function (button) { button.addEventListener('click', function () { showPreview(listing); }); });
  form.addEventListener('input', scheduleDraftSave);
  form.addEventListener('change', scheduleDraftSave);
  form.addEventListener('input', function (event) { event.target.removeAttribute('aria-invalid'); });
  form.elements.bio.addEventListener('input', function () { root.querySelector('[data-count]').textContent = this.value.length; });

  form.elements.image.onchange = function () {
    var file = this.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return showMessage('Choose an image up to 5 MB.', true);
    var reader = new FileReader();
    reader.onload = function () {
      showMessage('Uploading image...');
      request({ operation: 'uploadImage', imageBase64: reader.result }).then(function (response) {
        image = { imageUrl: response.imageUrl, imagePublicId: response.imagePublicId };
        imagePreview.src = image.imageUrl;
        imagePreview.hidden = false;
        persistDraft();
        showMessage('Image uploaded.');
      }).catch(function (error) { showMessage(error.message, true); });
    };
    reader.readAsDataURL(file);
  };

  var initialListing = cachedListing();
  initializeAdminManager();
  if (initialListing) {
    listing = initialListing;
    loading.hidden = true;
    fill(listing);
    showPreview(savedDraft() || listing);
  }

  fetch(endpoint).then(function (response) {
    return response.json().then(function (data) {
      if (!response.ok) throw new Error(data.error || 'Unable to load your listing');
      return data;
    });
  }).then(function (data) {
    listing = data.listing;
    cacheListing(listing);
    loading.hidden = true;
    if (listing) {
      fill(listing);
      showPreview(savedDraft() || listing);
    } else {
      fill(savedDraft() || {});
      showForm();
    }
  }).catch(function (error) {
    loading.hidden = true;
    showMessage(error.message, true);
  });
})();
