import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { listKeyTabs, listLegacySystemTabs, listSettingsTabs, listSettingsSections, normalizeSettingsTab } from '../lib/tabs.js';

const packagesRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

function packageAt(root, name, manifest) {
  const folder = path.join(root, name);
  mkdirSync(folder);
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ name, manifest }));
}

test('settings tabs accept the native protocol and legacy systemTab declarations', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'thinkiac-settings-'));
  try {
    packageAt(root, 'auth', { name: 'Access', settingsTab: { id: 'access', label: 'Access', view: 'Index', order: 10 } });
    packageAt(root, 'providers', { systemTab: { id: 'providers', label: 'Providers', view: 'Index', order: 70 } });
    packageAt(root, 'pexels', { keysTab: { id: 'keys:pexels', label: 'Pexels', view: 'Index', order: 10 } });
    assert.deepEqual(listSettingsTabs({ packagesDir: root }).map((tab) => tab.id), ['access', 'providers']);
    assert.deepEqual(listLegacySystemTabs({ packagesDir: root }).map((tab) => tab.id), ['providers']);
    assert.deepEqual(listKeyTabs({ packagesDir: root }).map((tab) => tab.id), ['keys:pexels']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('settings tabs reject unsafe view and schema declarations', () => {
  assert.equal(normalizeSettingsTab({ id: 'bad', view: '../secrets' }, 'test', 'Test'), null);
  assert.equal(normalizeSettingsTab({ id: 'bad', view: 'Index', renderer: 'schema' }, 'test', 'Test'), null);
});

test('settings sections extend an existing tab without creating another tab', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'thinkiac-settings-'));
  try { packageAt(root, 'privacy', { settingsSection: { id: 'privacy:default', tab: 'sessions', label: 'Privacy', renderer: 'schema', surface: 'privacy' } }); assert.deepEqual(listSettingsSections({ packagesDir: root }).map(item => item.tab), ['sessions']); }
  finally { rmSync(root, { recursive: true, force: true }); }
});

test('Settings renders declarative tabs with the shared UI schema renderer', async () => {
  const view = await readFile(new URL('../views/Index.svelte', import.meta.url), 'utf8');
  assert.match(view, /import SystemSurface from ['"]\.\.\/\.\.\/ui-schema\/views\/SystemSurface\.svelte['"]/);
  assert.match(view, /fetch\(`\/\$\{tab\.packageName\}\/system\/view\?tab=\$\{encodeURIComponent\(tab\.id\)\}`\)/);
  assert.match(view, /current\.renderer === 'schema' && surface/);
  assert.match(view, /<SystemSurface \{surface\} state=\{surfaceState\} actionUrl=\{`\/\$\{current\.packageName\}\/system\/action\?tab=\$\{encodeURIComponent\(current\.id\)\}`\}/);
});

test('integrations form an independent section with expandable panels', async () => {
  const view = await readFile(new URL('../views/Index.svelte', import.meta.url), 'utf8');
  assert.match(view, /<h2 id="integration-keys-title">Integrations<\/h2>/);
  assert.match(view, /let openKeyTab = ''/);
  assert.match(view, /function toggleKeyTab\(id\)/);
  assert.match(view, /openKeyTab = openKeyTab === id \? '' : id/);
  assert.match(view, /aria-expanded=\{openKeyTab === tab\.id\}/);
  assert.match(view, /\{#if openKeyTab === tab\.id\}/);
  assert.match(view, /src=\{keyIframeSrc\(tab\)\}/);
});

test('Auth is settings-only and each administrative tab targets the shared schema surface', async () => {
  const manifest = JSON.parse(await readFile(path.join(packagesRoot, 'auth', 'package.json'), 'utf8')).manifest;
  assert.equal(manifest.launch, false);
  assert.ok(manifest.settingsTab.every((tab) => tab.renderer === 'schema' && tab.surface === 'auth-administration'));
});

test('Especialistas abre uma view própria pelo menu de aplicativos', async () => {
  const manifest = JSON.parse(await readFile(path.join(packagesRoot, 'specialists', 'package.json'), 'utf8')).manifest;
  assert.equal(listSettingsTabs()[0].id, 'specialist-activation');
  assert.equal(manifest.settingsTab.view, 'Activation');
  assert.deepEqual(manifest.menu, {
    id: 'specialists', label: 'Especialistas', target: 'left', view: 'Index', order: 60,
  });
});

test('Cloudflare is available only through the Integrations section', async () => {
  const manifest = JSON.parse(await readFile(path.join(packagesRoot, 'cloudflare', 'package.json'), 'utf8')).manifest;
  assert.equal(manifest.menu, undefined);
  assert.equal(manifest.launch, false);
  assert.deepEqual(manifest.keysTab, {
    id: 'integrations:cloudflare', label: 'Cloudflare', view: 'Index', renderer: 'schema', surface: 'cloudflare-integration', order: 10,
  });
});
