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

  const steps = [...form.querySelectorAll('.form-step')];
  const progress = document.getElementById('form-progress');
  const stepLabel = document.getElementById('step-label');
  progress.max = steps.length;
  const lastStep = steps.length - 1;
  const controls = form.querySelector('fieldset');
  const back = document.getElementById('back');
  const next = document.getElementById('next');
  const submit = document.getElementById('submitButton');
  const submitLabel = submit.firstChild.textContent;
  const note = document.getElementById('submit-note');
  const review = document.getElementById('review');
  const error = document.getElementById('form-error');
  const messages = {
    role: 'Choose your professional position.',
    recent_example: 'Describe a recent example.',
    reasoning: 'Describe what made your response seem reasonable or necessary.',
    first_name: 'Enter your first name.',
    email: 'Enter a valid email address.'
  };
  const names = Object.keys(messages);
  let currentStep = 0;
  let editing = false;

  // Separate storage keeps earlier application formats intact.
  const draftKey = 'ntp_leadership_v1';
  let savedDraft = null;
  try {
    const stored = localStorage.getItem(draftKey);
    const draft = JSON.parse(stored);
    if (draft && names.every(name => typeof draft.answers?.[name] === 'string')) {
      for (const name of names) form.elements.namedItem(name).value = draft.answers[name];
      if (Number.isInteger(draft.step) && steps[draft.step]) currentStep = draft.step;
      savedDraft = stored;
    }
  } catch {
    // An unavailable or unreadable draft does not block a new request.
  }

  function saveDraft() {
    try {
      // Protect unrecognized data and changes made in another tab.
      if (localStorage.getItem(draftKey) !== savedDraft) return;
      const answers = Object.fromEntries(names.map(name => [name, form.elements.namedItem(name).value]));
      const draft = JSON.stringify({ step: currentStep, answers });
      localStorage.setItem(draftKey, draft);
      savedDraft = draft;
    } catch {
      // Navigation and submission work without browser storage.
    }
  }

  function showReview() {
    review.replaceChildren();
    // Name and email are already editable on this step.
    for (const [index, step] of steps.slice(0, lastStep).entries()) {
      const title = step.querySelector('h3').textContent;
      const name = step.querySelector('[name]').name;
      const term = document.createElement('dt');
      term.textContent = title;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'form-link';
      edit.textContent = 'Edit';
      edit.setAttribute('aria-label', 'Edit ' + title);
      edit.addEventListener('click', () => {
        editing = true;
        showStep(index);
      });
      term.append(edit);
      const answer = document.createElement('dd');
      answer.textContent = form.elements.namedItem(name).value;
      review.append(term, answer);
    }
    review.hidden = false;
  }

  function showStep(index, focus = true) {
    currentStep = index;
    progress.value = index + 1;
    stepLabel.textContent = 'Step ' + (index + 1) + ' of ' + steps.length;
    stepLabel.hidden = false;
    progress.setAttribute('aria-valuetext', stepLabel.textContent);
    progress.hidden = false;
    const final = index === lastStep;
    steps.forEach((step, i) => { step.hidden = i !== index; });
    back.hidden = index === 0;
    next.hidden = final;
    next.textContent = editing ? 'Back to review' : (index === lastStep - 1 ? 'Review answers' : 'Next');
    submit.hidden = !final;
    submit.disabled = !final;
    note.hidden = !final;
    error.hidden = true;
    if (final) showReview();
    if (focus) {
      saveDraft();
      const heading = steps[index].querySelector('h3');
      heading.focus({preventScroll: true});
      stepLabel.scrollIntoView({ block: 'start' });
    }
  }

  function setError(input, message) {
    const hint = document.getElementById(input.name + '-error');
    hint.textContent = message;
    hint.hidden = !message;
    for (const field of form.querySelectorAll('[name="' + input.name + '"]')) {
      if (message) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
  }

  function validate(index) {
    for (const input of steps[index].querySelectorAll('[required]')) {
      if (input.value.trim() && input.validity.valid) continue;
      if (index !== currentStep) showStep(index);
      setError(input, messages[input.name]);
      input.focus();
      return false;
    }
    return true;
  }

  form.addEventListener('input', event => {
    setError(event.target, '');
    error.hidden = true;
    saveDraft();
  });

  back.addEventListener('click', () => {
    editing = false;
    showStep(currentStep - 1);
  });

  next.addEventListener('click', () => {
    if (!validate(currentStep)) return;
    showStep(editing ? lastStep : currentStep + 1);
    editing = false;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (currentStep !== lastStep || form.hidden || controls.disabled) return;
    for (let index = 0; index <= lastStep; index++) {
      if (!validate(index)) return;
    }

    const data = new FormData(form);
    for (const name of names) data.set(name, data.get(name).trim());
    const sourceLabel = source.source || (source.referrer || '').replace(/^https?:\/\//, '').split('/')[0] || 'direct';
    const payload = {
      ...Object.fromEntries(data),
      subject: data.get('subject') + ' [' + sourceLabel + ']',
      replyto: data.get('email'),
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
    submit.firstChild.textContent = 'Sending…';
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
      submit.firstChild.textContent = submitLabel;
      submit.focus();
      return;
    } finally {
      form.removeAttribute('aria-busy');
    }

    form.reset();
    review.replaceChildren();
    try {
      if (localStorage.getItem(draftKey) === savedDraft) localStorage.removeItem(draftKey);
    } catch { /* Storage is optional. */ }
    form.hidden = true;
    document.getElementById('form-success').hidden = false;
    document.getElementById('success-title').focus();
    if (typeof window.rdt === 'function') window.rdt('track', 'Lead');
  });

  // Without script, the same fields form one native, validated POST.
  form.noValidate = true;
  showStep(currentStep, false);
})();

(function () {
  const compact = window.matchMedia('(max-width: 59rem)');

  // The short reading uses excerpts from each stage of the same analysis.
  const caseToggle = document.querySelector('.case-toggle');
  if (caseToggle) {
    const analysis = document.getElementById('analysis');
    function showAnalysis(full) {
      analysis.classList.toggle('abridged', !full);
      caseToggle.setAttribute('aria-expanded', String(full));
      caseToggle.textContent = full ? 'Show shorter version' : 'Read the full analysis';
    }
    showAnalysis(false);
    caseToggle.hidden = false;
    caseToggle.addEventListener('click', () => {
      showAnalysis(analysis.classList.contains('abridged'));
      // Keep the switch in reach and bring the first added questions into view.
      if (compact.matches) caseToggle.scrollIntoView({block: 'start'});
      else analysis.scrollIntoView({block: 'start'});
    });
  }

  // Native disclosures stay usable if script is blocked.
  for (const button of document.querySelectorAll('.expand-all')) {
    const group = document.getElementById(button.getAttribute('aria-controls'));
    const items = [...group.querySelectorAll('details')];
    const label = button.textContent;
    const allOpen = () => items.every(item => item.open);
    function updateLabel() {
      button.textContent = allOpen() ? 'Collapse all' : label;
    }

    button.addEventListener('click', () => {
      const expand = !allOpen();
      const returnToGroup = !expand && group.getBoundingClientRect().top < 0;
      for (const item of items) item.open = expand;
      if (returnToGroup) group.scrollIntoView();
    });
    group.addEventListener('toggle', updateLabel, true);
    updateLabel();
    button.hidden = false;
  }

  // Keep the same links and keyboard order when the navigation folds.
  const menu = document.querySelector('.menu-button');
  if (!menu) return;
  const contents = document.getElementById('contents');

  // Text enlargement can make the sticky header wrap to a second line.
  if ('ResizeObserver' in window) {
    const header = menu.closest('header');
    new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize ?? header.offsetHeight;
      document.documentElement.style.setProperty('--head', height + 'px');
    }).observe(header);
  }

  function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    contents.hidden = compact.matches && !open;
  }

  function placeMenu() {
    menu.hidden = !compact.matches;
    setMenu(false);
  }

  menu.addEventListener('click', () => setMenu(contents.hidden));
  document.addEventListener('click', event => {
    if (!menu.contains(event.target) && compact.matches) setMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (compact.matches && event.target !== menu && !contents.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && compact.matches && !contents.hidden) {
      setMenu(false);
      menu.focus();
    }
  });
  compact.addEventListener('change', placeMenu);
  placeMenu();
})();
