// Storage keys
const STORAGE_KEY = 'tabvault_collections';

// Helpers
const byCreatedAtDesc = (a, b) => b.createdAt - a.createdAt;

async function getCollections() {
  const data = await chrome.storage.local.get([STORAGE_KEY]);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function setCollections(collections) {
  await chrome.storage.local.set({ [STORAGE_KEY]: collections });
}

function sanitizeName(name) {
  const trimmed = (name || '').trim();
  if (trimmed) return trimmed;
  const date = new Date();
  const dateLabel = date.toLocaleString();
  return `Collection ${dateLabel}`;
}

async function saveTabs({ onlyCurrent = false }) {
  const [tabs, currentTab] = await Promise.all([
    chrome.tabs.query({ currentWindow: true }),
    chrome.tabs.getCurrent().catch(() => null)
  ]);

  const active = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeTab = active && active.length ? active[0] : null;

  const selectedTabs = onlyCurrent && activeTab ? [activeTab] : tabs;
  const filtered = selectedTabs
    .filter(t => !!t.url)
    .map(t => ({ url: t.url, title: t.title || t.url }));

  if (filtered.length === 0) return;

  const nameInput = document.getElementById('collectionName');
  const name = sanitizeName(nameInput?.value);

  const collections = await getCollections();
  const newCollection = {
    id: crypto.randomUUID(),
    name,
    tabs: filtered,
    createdAt: Date.now()
  };

  collections.push(newCollection);
  await setCollections(collections);
  nameInput && (nameInput.value = '');
  await render();
}

async function restoreCollection(collectionId) {
  const collections = await getCollections();
  const collection = collections.find(c => c.id === collectionId);
  if (!collection) return;
  for (const t of collection.tabs) {
    await chrome.tabs.create({ url: t.url, active: false });
  }
}

async function deleteCollection(collectionId) {
  const collections = await getCollections();
  const next = collections.filter(c => c.id !== collectionId);
  await setCollections(next);
  await render();
}

async function clearAll() {
  await setCollections([]);
  await render();
}

function collectionItemTemplate(collection) {
  const count = collection.tabs.length;
  return `
    <li class="item" data-id="${collection.id}">
      <div class="meta">
        <span class="name">${escapeHtml(collection.name)}</span>
        <span class="count">${count} ${count === 1 ? 'tab' : 'tabs'}</span>
      </div>
      <div class="actions">
        <button class="btn" data-action="restore">Restore</button>
        <button class="btn danger" data-action="delete">Delete</button>
      </div>
    </li>`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function render() {
  const list = document.getElementById('collectionsList');
  if (!list) return;
  const collections = (await getCollections()).slice().sort(byCreatedAtDesc);
  list.innerHTML = collections.map(collectionItemTemplate).join('');
}

function initEvents() {
  const saveAllBtn = document.getElementById('saveAll');
  const saveCurrentBtn = document.getElementById('saveCurrent');
  const clearAllBtn = document.getElementById('clearAll');
  const exportBtn = document.getElementById('exportData');
  const importBtn = document.getElementById('importData');
  const importFile = document.getElementById('importFile');

  saveAllBtn?.addEventListener('click', () => saveTabs({ onlyCurrent: false }));
  saveCurrentBtn?.addEventListener('click', () => saveTabs({ onlyCurrent: true }));
  clearAllBtn?.addEventListener('click', clearAll);

  exportBtn?.addEventListener('click', async () => {
    const data = await getCollections();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tabvault_export.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  importBtn?.addEventListener('click', () => importFile?.click());
  importFile?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        await setCollections(parsed);
        await render();
      }
    } catch {}
    importFile.value = '';
  });

  const list = document.getElementById('collectionsList');
  list?.addEventListener('click', async (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const action = target.getAttribute('data-action');
    if (!action) return;
    const item = target.closest('.item');
    const id = item?.getAttribute('data-id');
    if (!id) return;
    if (action === 'restore') await restoreCollection(id);
    if (action === 'delete') await deleteCollection(id);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  initEvents();
  await render();
});


