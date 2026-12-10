(function () {
  // Retain the first link or ad that brought this tab to the site.
  const sourceKey = 'ntp_src';
  const query = new URLSearchParams(location.search);
  let source = {
    source: query.get('utm_source') || '',
    medium: query.get('utm_medium') || '',
    campaign: query.get('utm_campaign') || '',
    content: query.get('utm_content') || '',
    referrer: document.referrer && !document.referrer.includes(location.hostname) ? document.referrer : '',
    landing: location.pathname
  };
  try {
    const saved = sessionStorage.getItem(sourceKey);
    if (saved) {
      source = JSON.parse(saved) || source;
    } else {
      sessionStorage.setItem(sourceKey, JSON.stringify(source));
    }
  } catch {
    // The form still works when browser storage is unavailable.
  }

  const form = document.getElementById('applicationForm');
  if (!form) return;

  const decision = form.elements.decision;
  const figures = form.elements.rough_figures;
  const email = form.elements.email;
  const legacyOptOut = form.elements.keep_case_out_of_ai_tools;
  const requestsNoAI = (value) => /\bno\s+ai\b/i.test(value);
  const controls = form.querySelector('fieldset');
  const button = form.querySelector('[type="submit"]');
  const buttonLabel = button.textContent;
  const error = document.getElementById('form-error');
  const draftKey = 'ntp_draft';

  try {
    const draft = JSON.parse(localStorage.getItem(draftKey)) || {};
    decision.value = draft.decision || '';
    figures.value = draft.rough_figures || '';
    email.value = draft.email || '';
    if (legacyOptOut) {
      legacyOptOut.checked = draft.keep_case_out_of_ai_tools === true;
    } else if (draft.keep_case_out_of_ai_tools === true && !requestsNoAI(decision.value)) {
      // Carry a saved checkbox preference into the message the owner will receive.
      decision.value = ['no AI', decision.value].filter(Boolean).join('\n\n');
    }
  } catch {
    // An unavailable or unreadable draft does not block a new request.
  }

  form.addEventListener('input', () => {
    decision.setCustomValidity('');
    error.hidden = true;
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        decision: decision.value,
        rough_figures: figures.value,
        email: email.value,
        keep_case_out_of_ai_tools: legacyOptOut?.checked === true
      }));
    } catch {
      // The visitor can still send the form without a local draft.
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (controls.disabled) return;
    if (!decision.value.trim()) {
      decision.setCustomValidity("Please describe the situation you’d like me to read.");
      decision.reportValidity();
      return;
    }

    const sourceLabel = source.source || (source.referrer || '').replace(/^https?:\/\//, '').split('/')[0] || 'direct';
    const payload = {
      ...Object.fromEntries(new FormData(form)),
      subject: form.elements.subject.value + ' [' + sourceLabel + ']',
      decision: decision.value.trim(),
      rough_figures: figures.value.trim(),
      email: email.value.trim(),
      replyto: email.value.trim(),
      keep_case_out_of_ai_tools: (legacyOptOut?.checked || requestsNoAI(decision.value) || requestsNoAI(figures.value)) ? 'Yes' : 'No',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      source: source.source || '',
      medium: source.medium || '',
      campaign: source.campaign || '',
      ad: source.content || '',
      referrer: source.referrer || '',
      landing_page: source.landing || ''
    };

    controls.disabled = true;
    error.hidden = true;
    button.textContent = 'Sending…';
    form.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error('Submission failed');
    } catch {
      error.hidden = false;
      controls.disabled = false;
      button.textContent = buttonLabel;
      button.focus();
      return;
    } finally {
      form.removeAttribute('aria-busy');
    }

    form.reset();
    try { localStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
    form.hidden = true;
    document.getElementById('form-success').hidden = false;
    document.getElementById('success-title').focus();
    if (typeof window.rdt === 'function') window.rdt('track', 'Lead');
  });
})();
