// Zero-dependency static Web Catalog Explorer v2 for KronRegistry.
// Security invariant: render all manifest fields exclusively via DOM nodes and textContent.

const state = {
  searchIndex: null,
  blueprints: null,
  compatibility: null,
  graph: null,
  compatibilityLoaded: false,
  graphLoaded: false,
  lastFocusedTrigger: null,
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'selected') node.selected = Boolean(value);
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
  for (const item of facetItems ?? []) {
    selectEl.append(el('option', { value: item.value, text: `${item.value} (${item.count})` }));
  }
}

function expandTermsWithSynonyms(terms, synonymsMap) {
  const expanded = new Set();
  for (const term of terms) {
    expanded.add(term);
    for (const capId of synonymsMap?.[term] ?? []) {
      expanded.add(capId.toLowerCase());
    }
  }
  return [...expanded];
}

function matchesFilter(doc, filters, synonymsMap) {
  if (filters.category && doc.category !== filters.category) return false;
  if (filters.capability && !doc.capabilities.includes(filters.capability)) return false;
  if (filters.lifecycle && doc.lifecycle !== filters.lifecycle) return false;
  if (filters.license && doc.license !== filters.license) return false;
  if (filters.protocol && !doc.protocols.includes(filters.protocol)) return false;
  if (filters.runtime && !doc.runtimes.includes(filters.runtime)) return false;
  if (filters.platform && !doc.platforms.includes(filters.platform)) return false;
  if (filters.installable && !doc.installable) return false;
  if (filters.hasDigest && !doc.hasDigest) return false;

  if (filters.q) {
    const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
    const tokenSet = new Set((doc.tokens ?? []).map((t) => t.toLowerCase()));
    const capSet = new Set((doc.capabilities ?? []).map((c) => c.toLowerCase()));
    const rawHaystack = [doc.id, doc.displayName, doc.summary, ...doc.protocols, ...doc.tags]
      .join(' ')
      .toLowerCase();

    for (const term of terms) {
      const expanded = expandTermsWithSynonyms([term], synonymsMap);
      const matched = expanded.some(
        (candidate) =>
          tokenSet.has(candidate) ||
          capSet.has(candidate) ||
          rawHaystack.includes(candidate),
      );
      if (!matched) return false;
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
    capability: document.getElementById('filter-capability').value,
    lifecycle: document.getElementById('filter-lifecycle').value,
    license: document.getElementById('filter-license').value,
    protocol: document.getElementById('filter-protocol').value,
    runtime: document.getElementById('filter-runtime').value,
    platform: document.getElementById('filter-platform').value,
    installable: document.getElementById('filter-installable').checked,
    hasDigest: document.getElementById('filter-digest').checked,
  };

  const docs = (state.searchIndex?.documents ?? []).filter((doc) =>
    matchesFilter(doc, filters, state.searchIndex?.synonyms ?? {}),
  );
  statusEl.textContent = `Showing ${docs.length} of ${state.searchIndex?.documentCount ?? 0} registered components.`;

  const cards = docs.map((doc) => {
    const versionText = doc.latest ? `v${doc.latest}` : 'unreleased';
    const capItems = doc.capabilities.slice(0, 4).map((cap) => el('li', { className: 'cap-pill', text: cap }));
    if (doc.capabilities.length > 4) {
      capItems.push(el('li', { className: 'cap-pill', text: `+${doc.capabilities.length - 4} more` }));
    }

    const badges = [
      el('span', { className: 'badge', text: versionText }),
      el('span', { className: 'badge', text: doc.installable ? 'installable' : 'not installable' }),
      el('span', { className: 'badge', text: doc.license }),
      el('span', { className: 'badge', text: doc.category }),
    ];
    if (doc.hasDigest) {
      badges.push(el('span', { className: 'badge badge-stable', text: 'SHA pinned' }));
    }
    if (doc.externalAudit) {
      badges.push(el('span', { className: 'badge badge-stable', text: 'audited' }));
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
      el('div', { className: 'badges' }, badges),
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
      el('p', {
        className: 'muted',
        text: 'No components match the active filters. Try clearing one or more filters.',
      }),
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
          text: 'Playground & Lockfile',
          onClick: (event) => openBlueprintDialog(bp, event.currentTarget),
        }),
      ]),
    ]);
  });

  grid.replaceChildren(...cards);
}

async function ensureCompatibilityLoaded() {
  if (state.compatibilityLoaded) return;
  const tbody = document.getElementById('compatibility-tbody');
  tbody.replaceChildren(
    el('tr', {}, [el('td', { colspan: '6', className: 'muted', text: 'Loading compatibility matrix…' })]),
  );
  state.compatibility = await fetchJson('./registry/v1/compatibility.json');
  state.compatibilityLoaded = true;
  renderCompatibility();
}

async function ensureGraphLoaded() {
  if (state.graphLoaded) return state.graph;
  try {
    state.graph = await fetchJson('./registry/v1/graph.json');
    state.graphLoaded = true;
  } catch {
    state.graph = null;
  }
  return state.graph;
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
    { title: 'Static Search Index', path: './registry/v1/search-index.json', desc: 'Normalized search tokens, synonyms, and precomputed multi-facet counts.' },
    { title: 'Compatibility Matrix', path: './registry/v1/compatibility.json', desc: 'Precomputed dependency, integration, incompatibility, and platform matrix.' },
    { title: 'Application Blueprints Index', path: './registry/v1/blueprints.json', desc: 'Reusable capability-slot architecture blueprints.' },
    { title: 'Static Knowledge Graph', path: './registry/v1/graph.json', desc: 'Typed relations across components, capabilities, standards, artifacts, and blueprints.' },
    { title: 'TUF-Lite Integrity Snapshot', path: './registry/v1/snapshot.json', desc: 'Deterministic SHA-256 hashes covering every projection and canonical manifest.' },
    { title: 'Static Revocations Feed', path: './registry/v1/revocations.json', desc: 'Quarantine list for compromised or withdrawn components.' },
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

async function computeSha256Hex(text) {
  if (globalThis.crypto?.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return null;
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
    const [manifest, graph] = await Promise.all([
      fetchJson(`./${doc.manifestPath}`),
      ensureGraphLoaded(),
    ]);
    const substitutes = (graph?.edges ?? [])
      .filter((e) => e.relation === 'CAN_SUBSTITUTE' && e.from === doc.id)
      .map((e) => e.to);

    const sections = [
      el('p', { text: manifest.description }),
      el('div', { className: 'badges' }, [
        el('span', { className: lifecycleBadgeClass(manifest.lifecycle), text: `lifecycle: ${manifest.lifecycle}` }),
        el('span', { className: 'badge', text: `latest: ${manifest.versioning.latest ?? 'unreleased'}` }),
        el('span', { className: 'badge', text: `license: ${manifest.governance.license}` }),
        el('span', {
          className: 'badge',
          text: `validation: ${manifest.governance.validation.status} (${manifest.governance.validation.verifiedAt})`,
        }),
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
            el('p', {
              className: 'mono',
              text: `${pkg.registryType}: ${pkg.identifier} (${pkg.version ?? 'unreleased'})${pkg.digest ? ` [${pkg.digest.slice(0, 19)}…]` : ''}`,
            }),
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

    if (substitutes.length > 0) {
      sections.push(
        el('section', {}, [
          el('h3', { text: 'Inferred Capability Substitutes' }),
          el(
            'ul',
            { className: 'cap-list' },
            substitutes.map((subId) => el('li', { className: 'cap-pill', text: subId })),
          ),
        ]),
      );
    }

    body.replaceChildren(...sections);
  } catch (error) {
    body.replaceChildren(el('p', { text: `Failed to load manifest: ${error.message}` }));
  }
}

function findConformingDocsForSlot(slot) {
  const docs = state.searchIndex?.documents ?? [];
  return docs
    .filter(
      (doc) =>
        doc.installable &&
        slot.requiredCapabilities.every((cap) => doc.capabilities.includes(cap)),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

function intersectPlatforms(docs) {
  const containerLists = docs
    .map((d) => (d.platforms ?? []).filter((p) => p.includes('/')))
    .filter((list) => list.length > 0);
  if (containerLists.length === 0) return [];
  let common = new Set(containerLists[0]);
  for (let i = 1; i < containerLists.length; i += 1) {
    const next = new Set(containerLists[i]);
    common = new Set([...common].filter((p) => next.has(p)));
  }
  return [...common].sort();
}

async function openBlueprintDialog(bpSummary, triggerEl) {
  state.lastFocusedTrigger = triggerEl;
  const dialog = document.getElementById('detail-dialog');
  document.getElementById('dialog-id').textContent = bpSummary.id;
  document.getElementById('dialog-title').textContent = bpSummary.displayName;
  const body = document.getElementById('dialog-body');
  body.replaceChildren(el('p', { className: 'muted', text: 'Loading interactive blueprint playground…' }));
  dialog.showModal();

  try {
    const bp = await fetchJson(`./${bpSummary.blueprintPath}`);
    const docById = new Map((state.searchIndex?.documents ?? []).map((d) => [d.id, d]));
    const selectedBindings = new Map(bp.slots.map((s) => [s.id, s.defaultBinding.componentId]));
    const manifestCache = new Map();

    const summaryContainer = el('div', { className: 'playground-summary' });
    const lockPreview = el('pre', { className: 'code-block' });
    let currentLockJson = '{}';

    async function loadManifestCached(compId) {
      if (manifestCache.has(compId)) return manifestCache.get(compId);
      const doc = docById.get(compId);
      if (!doc) return null;
      const manifest = await fetchJson(`./${doc.manifestPath}`);
      manifestCache.set(compId, manifest);
      return manifest;
    }

    async function refreshPlayground() {
      const chosenDocs = [...selectedBindings.values()].map((id) => docById.get(id)).filter(Boolean);
      const commonPlatforms = intersectPlatforms(chosenDocs);

      const wiringItems = (bp.wiring ?? []).map((edge) => {
        const fromDoc = docById.get(selectedBindings.get(edge.fromSlot));
        const toDoc = docById.get(selectedBindings.get(edge.toSlot));
        const allProtos = new Set([
          ...(fromDoc?.protocols ?? []).map((p) => p.toLowerCase()),
          ...(toDoc?.protocols ?? []).map((p) => p.toLowerCase()),
        ]);
        const edgeTokens = edge.protocol.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
        const protoOk =
          edgeTokens.length === 0 ||
          edgeTokens.some((tok) => [...allProtos].some((p) => p.includes(tok)));
        return el('li', {}, [
          el('span', {
            className: protoOk ? 'badge badge-stable' : 'badge badge-prerelease',
            text: protoOk ? 'wiring ok' : 'verify protocol',
          }),
          ` ${edge.fromSlot} -> ${edge.toSlot} (${edge.protocol})`,
        ]);
      });

      const lockComponents = [];
      for (const slot of bp.slots) {
        const compId = selectedBindings.get(slot.id);
        const manifest = await loadManifestCached(compId);
        if (!manifest) continue;
        const primaryPkg =
          manifest.distribution.packages.find((p) => p.registryType === manifest.distribution.primary) ??
          manifest.distribution.packages[0] ??
          null;
        lockComponents.push({
          slotId: slot.id,
          id: manifest.id,
          version: manifest.versioning.latest,
          lifecycle: manifest.lifecycle,
          license: manifest.governance.license,
          registryType: primaryPkg?.registryType ?? null,
          identifier: primaryPkg?.identifier ?? null,
          digest: primaryPkg?.digest ?? null,
          digestStatus: primaryPkg?.digest ? 'verified' : 'unknown',
          installCommand: primaryPkg?.installCommand ?? null,
          verifiedAt: manifest.governance.validation.verifiedAt,
        });
      }
      lockComponents.sort((a, b) => a.id.localeCompare(b.id));

      const digestHash = await computeSha256Hex(JSON.stringify(lockComponents));
      const lockObj = {
        schemaVersion: '1.0.0',
        lockfileVersion: '1.0.0',
        source: { kind: 'blueprint', blueprintId: bp.id, blueprintVersion: bp.version },
        integrity: digestHash ? `sha256:${digestHash}` : 'sha256:client-subtle-unavailable',
        commonContainerPlatforms: commonPlatforms,
        components: lockComponents,
      };
      currentLockJson = `${JSON.stringify(lockObj, null, 2)}\n`;
      lockPreview.textContent = currentLockJson;

      summaryContainer.replaceChildren(
        el('div', { className: 'badges' }, [
          el('span', {
            className: commonPlatforms.length > 0 ? 'badge badge-stable' : 'badge badge-prerelease',
            text:
              commonPlatforms.length > 0
                ? `Common platforms: ${commonPlatforms.join(', ')}`
                : 'No common container platform',
          }),
          el('span', { className: 'badge', text: `Components: ${lockComponents.length}` }),
        ]),
        ...(wiringItems.length > 0 ? [el('ul', { className: 'wiring-list' }, wiringItems)] : []),
      );
    }

    const slotControls = bp.slots.map((slot) => {
      const candidates = findConformingDocsForSlot(slot);
      const selectId = `playground-slot-${slot.id}`;
      const selectEl = el(
        'select',
        {
          id: selectId,
          onChange: (event) => {
            selectedBindings.set(slot.id, event.target.value);
            refreshPlayground();
          },
        },
        candidates.map((cand) =>
          el('option', {
            value: cand.id,
            selected: cand.id === slot.defaultBinding.componentId,
            text: `${cand.displayName} (${cand.id} @ v${cand.latest ?? 'unreleased'})`,
          }),
        ),
      );

      return el('div', { className: 'playground-slot' }, [
        el('label', { for: selectId, text: `${slot.title} (${slot.id})${slot.required ? '' : ' [optional]'}` }),
        selectEl,
        el('p', { className: 'mono muted', text: `Requires: ${slot.requiredCapabilities.join(', ')}` }),
      ]);
    });

    const downloadBtn = el('button', {
      type: 'button',
      className: 'btn',
      text: 'Download kronregistry-lock.json',
      onClick: () => {
        const blob = new Blob([currentLockJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = el('a', { href: url, download: `${bp.name}.kronregistry-lock.json` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    });

    body.replaceChildren(
      el('p', { text: bp.description }),
      el('section', {}, [
        el('h3', { text: 'Interactive Slot Substitution Playground' }),
        el('div', { className: 'playground-grid' }, slotControls),
      ]),
      el('section', {}, [
        el('h3', { text: 'Live Compatibility & Wiring Check' }),
        summaryContainer,
      ]),
      el('section', {}, [
        el('div', { className: 'playground-actions' }, [
          el('h3', { text: 'Client-Side Lockfile Preview' }),
          downloadBtn,
        ]),
        lockPreview,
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

    await refreshPlayground();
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
    if (tab.id === 'tab-compatibility') {
      ensureCompatibilityLoaded().catch(() => {});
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
    // Lazy loading: fetch only search-index and blueprints on initial load
    const [searchIndex, blueprints] = await Promise.all([
      fetchJson('./registry/v1/search-index.json'),
      fetchJson('./registry/v1/blueprints.json'),
    ]);
    state.searchIndex = searchIndex;
    state.blueprints = blueprints;

    document.getElementById('stat-components').textContent = String(searchIndex.documentCount);
    document.getElementById('stat-installable').textContent = String(
      searchIndex.documents.filter((d) => d.installable).length,
    );
    document.getElementById('stat-blueprints').textContent = String(blueprints.blueprintCount);
    document.getElementById('stat-capabilities').textContent = String(searchIndex.facets.capabilities.length);

    populateSelect(document.getElementById('filter-category'), searchIndex.facets.categories);
    populateSelect(document.getElementById('filter-capability'), searchIndex.facets.capabilities);
    populateSelect(document.getElementById('filter-lifecycle'), searchIndex.facets.lifecycles);
    populateSelect(document.getElementById('filter-license'), searchIndex.facets.licenses);
    populateSelect(document.getElementById('filter-protocol'), searchIndex.facets.protocols);
    populateSelect(document.getElementById('filter-runtime'), searchIndex.facets.runtimes);
    populateSelect(document.getElementById('filter-platform'), searchIndex.facets.platforms);

    const form = document.getElementById('filter-form');
    form.addEventListener('input', renderComponents);
    form.addEventListener('change', renderComponents);
    form.addEventListener('reset', () => setTimeout(renderComponents, 0));

    renderComponents();
    renderBlueprints();
    renderEndpoints();
  } catch (error) {
    document.getElementById('results-status').textContent =
      `Unable to load static catalog JSON (${error.message}). Serve this folder over HTTP (e.g., npm run api).`;
  }
}

init();
