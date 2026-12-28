// Zero-dependency static Web Catalog Explorer for KronRegistry.
// Security invariant: render all manifest fields exclusively via DOM nodes and textContent.

const state = {
  searchIndex: null,
  blueprints: null,
  compatibility: null,
  discovery: null,
  lastFocusedTrigger: null,
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function lifecycleBadgeClass(lifecycle) {
  if (lifecycle === 'stable') return 'badge badge-stable';
  if (lifecycle === 'beta' || lifecycle === 'alpha' || lifecycle === 'experimental') {
    return 'badge badge-prerelease';
  }
  return 'badge badge-dev';
}

async function fetchJson(relativePath) {
  const response = await fetch(relativePath, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading ${relativePath}`);
  return response.json();
}

function populateSelect(selectEl, facetItems) {
  for (const item of facetItems) {
    selectEl.append(el('option', { value: item.value, text: `${item.value} (${item.count})` }));
  }
}

function matchesFilter(doc, filters) {
  if (filters.category && doc.category !== filters.category) return false;
  if (filters.lifecycle && doc.lifecycle !== filters.lifecycle) return false;
  if (filters.license && doc.license !== filters.license) return false;
  if (filters.installable && !doc.installable) return false;

  if (filters.q) {
    const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
    const haystack = [
      doc.id,
      doc.displayName,
      doc.summary,
      doc.category,
      doc.license,
      ...doc.capabilities,
      ...doc.tags,
      ...doc.protocols,
      ...doc.tokens,
    ]
      .join(' ')
      .toLowerCase();
    for (const term of terms) {
      if (!haystack.includes(term)) return false;
    }
  }
  return true;
}

function renderComponents() {
  const grid = document.getElementById('components-grid');
  const statusEl = document.getElementById('results-status');
  const filters = {
    q: document.getElementById('filter-q').value.trim(),
    category: document.getElementById('filter-category').value,
    lifecycle: document.getElementById('filter-lifecycle').value,
    license: document.getElementById('filter-license').value,
    installable: document.getElementById('filter-installable').checked,
  };

  const docs = (state.searchIndex?.documents ?? []).filter((doc) => matchesFilter(doc, filters));
  statusEl.textContent = `Showing ${docs.length} of ${state.searchIndex?.documentCount ?? 0} registered components.`;

  const cards = docs.map((doc) => {
    const versionText = doc.latest ? `v${doc.latest}` : 'unreleased';
    const capItems = doc.capabilities.slice(0, 4).map((cap) => el('li', { className: 'cap-pill', text: cap }));
    if (doc.capabilities.length > 4) {
      capItems.push(el('li', { className: 'cap-pill', text: `+${doc.capabilities.length - 4} more` }));
    }

    return el('article', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('div', {}, [
          el('h3', { text: doc.displayName }),
          el('p', { className: 'mono muted', text: doc.id }),
        ]),
        el('span', { className: lifecycleBadgeClass(doc.lifecycle), text: doc.lifecycle }),
      ]),
      el('p', { text: doc.summary }),
      el('div', { className: 'badges' }, [
        el('span', { className: 'badge', text: versionText }),
        el('span', { className: 'badge', text: doc.installable ? 'installable' : 'not installable' }),
        el('span', { className: 'badge', text: doc.license }),
        el('span', { className: 'badge', text: doc.category }),
      ]),
      el('ul', { className: 'cap-list', 'aria-label': 'Capabilities' }, capItems),
      el('div', { className: 'card-footer' }, [
        el('a', { className: 'mono', href: `./${doc.manifestPath}`, text: 'manifest.json' }),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          text: 'Inspect',
          onClick: (event) => openComponentDialog(doc, event.currentTarget),
        }),
      ]),
    ]);
  });

  if (cards.length === 0) {
    grid.replaceChildren(
      el('p', { className: 'muted', text: 'No components match the active filters. Try clearing one or more filters.' }),
    );
    return;
  }
  grid.replaceChildren(...cards);
}

function renderBlueprints() {
  const grid = document.getElementById('blueprints-grid');
  const blueprints = state.blueprints?.blueprints ?? [];
  const cards = blueprints.map((bp) => {
    const slotList = bp.slots.map((slot) =>
      el('li', {
        className: 'cap-pill',
        text: `${slot.id}: ${slot.defaultComponentId}${slot.required ? '' : ' (optional)'}`,
      }),
    );

    return el('article', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('div', {}, [
          el('h3', { text: bp.displayName }),
          el('p', { className: 'mono muted', text: bp.id }),
        ]),
        el('span', { className: lifecycleBadgeClass(bp.maturity), text: bp.maturity }),
      ]),
      el('p', { text: bp.summary }),
      el('div', { className: 'badges' }, [
        el('span', { className: 'badge', text: `v${bp.version}` }),
        el('span', { className: 'badge', text: bp.architecturePattern }),
      ]),
      el('ul', { className: 'cap-list', 'aria-label': 'Capability slots' }, slotList),
      el('div', { className: 'card-footer' }, [
        el('a', { className: 'mono', href: `./${bp.blueprintPath}`, text: 'blueprint.json' }),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          text: 'Inspect',
          onClick: (event) => openBlueprintDialog(bp, event.currentTarget),
        }),
      ]),
    ]);
  });

  grid.replaceChildren(...cards);
}

function renderCompatibility() {
  const tbody = document.getElementById('compatibility-tbody');
  const rows = (state.compatibility?.components ?? []).map((comp) => {
    const reqText =
      comp.requiredComponents.length > 0
        ? comp.requiredComponents.map((d) => `${d.componentId} (${d.versionRange})`).join(', ')
        : 'None';
    const optParts = [
      ...comp.optionalComponents.map((d) => `${d.componentId} (${d.versionRange})`),
      ...comp.integratesWith
        .filter((i) => !comp.optionalComponents.some((d) => d.componentId === i.componentId))
        .map((i) => `${i.target} [${i.relationship}]`),
    ];
    const svcText =
      comp.runtimeServices.length > 0
        ? comp.runtimeServices.map((s) => `${s.name}${s.required ? ' (required)' : ' (optional)'}`).join(', ')
        : 'None';

    return el('tr', {}, [
      el('td', {}, [
        el('strong', { text: comp.displayName }),
        el('div', { className: 'mono muted', text: comp.id }),
      ]),
      el('td', {}, [el('span', { className: lifecycleBadgeClass(comp.lifecycle), text: comp.lifecycle })]),
      el('td', { className: 'mono', text: comp.platforms.join(', ') }),
      el('td', { className: 'mono', text: reqText }),
      el('td', { text: optParts.length > 0 ? optParts.join('; ') : 'None' }),
      el('td', { text: svcText }),
    ]);
  });

  tbody.replaceChildren(...rows);
}

function renderEndpoints() {
  const container = document.getElementById('endpoints-list');
  const items = [
    { title: 'Well-Known Discovery', path: './.well-known/kronregistry.json', desc: 'RFC 8615 static entry point listing all URLs and JSON Schemas.' },
    { title: 'Agent Root Map (llms.txt)', path: './llms.txt', desc: 'Concise Markdown discovery entry point for LLMs and coding agents.' },
    { title: 'Compact Catalog Index', path: './registry/v1/index.json', desc: 'Abbreviated catalog cards for minimal token consumption.' },
    { title: 'Static Search Index', path: './registry/v1/search-index.json', desc: 'Normalized search tokens and precomputed multi-facet counts.' },
    { title: 'Compatibility Matrix', path: './registry/v1/compatibility.json', desc: 'Precomputed dependency, integration, incompatibility, and platform matrix.' },
    { title: 'Application Blueprints Index', path: './registry/v1/blueprints.json', desc: 'Reusable capability-slot architecture blueprints.' },
    { title: 'OpenAPI 3.1.0 Specification', path: './api/v1/openapi.json', desc: 'Contract for the optional stateless read-only HTTP API server.' },
    { title: 'Controlled Taxonomy', path: './catalog/v1/taxonomy.json', desc: 'Canonical categories and functional capability identifiers.' },
  ];

  container.replaceChildren(
    ...items.map((item) =>
      el('article', { className: 'card' }, [
        el('h3', { text: item.title }),
        el('p', { text: item.desc }),
        el('a', { className: 'mono', href: item.path, text: item.path }),
      ]),
    ),
  );
}

async function openComponentDialog(doc, triggerEl) {
  state.lastFocusedTrigger = triggerEl;
  const dialog = document.getElementById('detail-dialog');
  document.getElementById('dialog-id').textContent = doc.id;
  document.getElementById('dialog-title').textContent = doc.displayName;
  const body = document.getElementById('dialog-body');
  body.replaceChildren(el('p', { className: 'muted', text: 'Loading canonical manifest…' }));
  dialog.showModal();

  try {
    const manifest = await fetchJson(`./${doc.manifestPath}`);
    const sections = [
      el('p', { text: manifest.description }),
      el('div', { className: 'badges' }, [
        el('span', { className: lifecycleBadgeClass(manifest.lifecycle), text: `lifecycle: ${manifest.lifecycle}` }),
        el('span', { className: 'badge', text: `latest: ${manifest.versioning.latest ?? 'unreleased'}` }),
        el('span', { className: 'badge', text: `license: ${manifest.governance.license}` }),
        el('span', { className: 'badge', text: `validation: ${manifest.governance.validation.status} (${manifest.governance.validation.verifiedAt})` }),
      ]),
    ];

    if (!manifest.governance.security.externalAudit || (manifest.governance.security.knownLimitations ?? []).length > 0) {
      sections.push(
        el('section', { className: 'callout-warn' }, [
          el('strong', {
            text: manifest.governance.security.externalAudit
              ? 'Known Limitations'
              : 'Security Notice: No independent external security audit recorded',
          }),
          el(
            'ul',
            {},
            (manifest.governance.security.knownLimitations ?? []).map((lim) => el('li', { text: lim })),
          ),
        ]),
      );
    }

    sections.push(
      el('section', {}, [
        el('h3', { text: 'Distribution & Installation' }),
        ...manifest.distribution.packages.map((pkg) =>
          el('div', {}, [
            el('p', { className: 'mono', text: `${pkg.registryType}: ${pkg.identifier} (${pkg.version ?? 'unreleased'})` }),
            el('pre', { className: 'code-block', text: pkg.installCommand }),
          ]),
        ),
      ]),
      el('section', {}, [
        el('h3', { text: 'Verified Capabilities' }),
        el(
          'ul',
          {},
          manifest.capabilities.map((cap) =>
            el('li', {}, [
              el('strong', { className: 'mono', text: `${cap.id} [${cap.maturity}]` }),
              ` — ${cap.summary}`,
            ]),
          ),
        ),
      ]),
    );

    body.replaceChildren(...sections);
  } catch (error) {
    body.replaceChildren(el('p', { text: `Failed to load manifest: ${error.message}` }));
  }
}

async function openBlueprintDialog(bpSummary, triggerEl) {
  state.lastFocusedTrigger = triggerEl;
  const dialog = document.getElementById('detail-dialog');
  document.getElementById('dialog-id').textContent = bpSummary.id;
  document.getElementById('dialog-title').textContent = bpSummary.displayName;
  const body = document.getElementById('dialog-body');
  body.replaceChildren(el('p', { className: 'muted', text: 'Loading blueprint…' }));
  dialog.showModal();

  try {
    const bp = await fetchJson(`./${bpSummary.blueprintPath}`);
    body.replaceChildren(
      el('p', { text: bp.description }),
      el('section', {}, [
        el('h3', { text: 'Capability Slots' }),
        el(
          'ul',
          {},
          bp.slots.map((slot) =>
            el('li', {}, [
              el('strong', { text: `${slot.title} (${slot.id})` }),
              ` — default: ${slot.defaultBinding.componentId} (${slot.defaultBinding.versionRange}); required capabilities: ${slot.requiredCapabilities.join(', ')}`,
            ]),
          ),
        ),
      ]),
      el('section', { className: 'callout-warn' }, [
        el('strong', { text: 'Security Prerequisites' }),
        el(
          'ul',
          {},
          bp.securityPrerequisites.map((item) => el('li', { text: item })),
        ),
      ]),
    );
  } catch (error) {
    body.replaceChildren(el('p', { text: `Failed to load blueprint: ${error.message}` }));
  }
}

function setupTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function activate(tab) {
    for (const candidate of tabs) {
      const selected = candidate === tab;
      candidate.setAttribute('aria-selected', String(selected));
      candidate.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(candidate.getAttribute('aria-controls'));
      if (panel) panel.hidden = !selected;
    }
  }

  for (let i = 0; i < tabs.length; i += 1) {
    tabs[i].addEventListener('click', () => activate(tabs[i]));
    tabs[i].addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') {
        const next = tabs[(i + 1) % tabs.length];
        activate(next);
        next.focus();
      } else if (event.key === 'ArrowLeft') {
        const prev = tabs[(i - 1 + tabs.length) % tabs.length];
        activate(prev);
        prev.focus();
      }
    });
  }
}

function setupThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  const root = document.documentElement;
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  let dark = prefersDark;

  function apply() {
    root.dataset.theme = dark ? 'dark' : 'light';
    btn.setAttribute('aria-pressed', String(dark));
    btn.textContent = dark ? 'Light mode' : 'Dark mode';
  }

  apply();
  btn.addEventListener('click', () => {
    dark = !dark;
    apply();
  });
}

function setupDialog() {
  const dialog = document.getElementById('detail-dialog');
  document.getElementById('dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (state.lastFocusedTrigger) {
      state.lastFocusedTrigger.focus();
      state.lastFocusedTrigger = null;
    }
  });
}

async function init() {
  setupTabs();
  setupThemeToggle();
  setupDialog();

  try {
    const [searchIndex, blueprints, compatibility, discovery] = await Promise.all([
      fetchJson('./registry/v1/search-index.json'),
      fetchJson('./registry/v1/blueprints.json'),
      fetchJson('./registry/v1/compatibility.json'),
      fetchJson('./.well-known/kronregistry.json'),
    ]);
    state.searchIndex = searchIndex;
    state.blueprints = blueprints;
    state.compatibility = compatibility;
    state.discovery = discovery;

    document.getElementById('stat-components').textContent = String(searchIndex.documentCount);
    document.getElementById('stat-installable').textContent = String(
      searchIndex.documents.filter((d) => d.installable).length,
    );
    document.getElementById('stat-blueprints').textContent = String(blueprints.blueprintCount);
    document.getElementById('stat-capabilities').textContent = String(searchIndex.facets.capabilities.length);

    populateSelect(document.getElementById('filter-category'), searchIndex.facets.categories);
    populateSelect(document.getElementById('filter-lifecycle'), searchIndex.facets.lifecycles);
    populateSelect(document.getElementById('filter-license'), searchIndex.facets.licenses);

    const form = document.getElementById('filter-form');
    form.addEventListener('input', renderComponents);
    form.addEventListener('change', renderComponents);
    form.addEventListener('reset', () => setTimeout(renderComponents, 0));

    renderComponents();
    renderBlueprints();
    renderCompatibility();
    renderEndpoints();
  } catch (error) {
    document.getElementById('results-status').textContent =
      `Unable to load static catalog JSON (${error.message}). Serve this folder over HTTP (e.g., npm run api).`;
  }
}

init();
