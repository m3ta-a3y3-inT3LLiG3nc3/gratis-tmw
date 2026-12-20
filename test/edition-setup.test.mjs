import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChatService } from '../src/chat-service.mjs';
import { applyEdition } from '../src/edition-setup.mjs';
import { defaultCapabilities, normalizeCapabilities, initialState } from '../src/store.mjs';

test('built-in computer capability defaults to false while honoring explicit computer: true opt-in', () => {
  assert.equal(defaultCapabilities.computer, false);
  assert.equal(normalizeCapabilities().computer, false);
  assert.equal(normalizeCapabilities({}).computer, false);
  assert.equal(normalizeCapabilities({ computer: true }).computer, true);
  assert.equal(initialState().bots[0].capabilities.computer, false);
});

test('starter roles apply only once to a new profile, never over an existing chat', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'gratis-edition-'));
  const s = new ChatService({ dataDir });
  try {
    await s.init();
    await applyEdition(s, {
      starterBots: [
        { name: 'Guide', instructions: 'Help explain the app.' },
        { name: 'Reviewer', instructions: 'Review drafts.' },
      ],
    });
    assert.equal(s.state.bots.length, 2);
    assert.equal(s.state.bots[0].name, 'Guide');
    await applyEdition(s, { starterBots: [{ name: 'Replacement', instructions: 'Do not apply.' }] });
    assert.equal(s.state.bots[0].name, 'Guide');
  } finally {
    await s.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('QB.ai edition seeds all 11 ICM bots (computer: false) and 4 pinned QB-led Mission Rooms onto a fresh profile', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'qbai-m3taos-edition-'));
  const edition = JSON.parse(await readFile(new URL('../edition.json', import.meta.url), 'utf8'));
  assert.equal(edition.id, 'qb-ai');
  assert.equal(edition.name, 'QB.ai');
  assert.equal(edition.bundleId, 'com.th3m3taway.qbai');
  const s = new ChatService({ dataDir });
  try {
    await s.init();
    await applyEdition(s, edition);
    assert.equal(s.state.bots.length, 11);
    assert.ok(s.state.bots.every(b => b.capabilities?.computer === false));
    const qb = s.state.bots[0];
    assert.equal(qb.name, 'Qu3bii (QB)');
    assert.equal(qb.provider, 'gemini');
    for (const token of [
      'QB.ai',
      'Willow Styles',
      'QB (:9700)',
      'QBAS (:8765)',
      'OpenFuse Approvals Inbox (:8797)',
      'Hermes (:8642)',
      'Hover',
      'Freefall',
      'Paperclip (:3100)',
      'OpenKnowledge (:62625)',
      'AFFiNE',
      'Lane 08',
      'life-ops',
      '00-Inbox',
      '12-Personal-Command',
      '50-Private',
      '60-Archive',
      'Meta Lotus Group',
      'Th3 M3ta Way',
    ]) {
      assert.ok(qb.instructions.includes(token), `Expected QB instructions to reference ${token}`);
    }
    assert.equal(s.state.settings.baseUrl, 'http://127.0.0.1:8000/v1');
    const rooms = s.state.conversations.filter(c => c.kind === 'group' && !c.parentThreadId);
    assert.equal(rooms.length, 4);
    assert.ok(rooms.every(r => r.pinned === true && r.botId === s.state.bots[0].id));
    assert.deepEqual(rooms.map(r => r.title), edition.starterRooms.map(r => r.title));
  } finally {
    await s.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
