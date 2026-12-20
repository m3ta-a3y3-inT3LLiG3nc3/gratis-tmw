import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import {
  geminiEnvironment,
  inspectGeminiBillingGuard,
  getGeminiStatus,
  getGeminiModels,
  parseAgyModels,
  resolveGeminiModelArgs,
} from '../src/gemini-client.mjs';
import { createGeminiReply, publicGeminiError } from '../src/gemini-backend.mjs';
import { streamReply, validateSettings } from '../src/backend.mjs';
import { agentRuntime } from '../src/agent-tools.mjs';
import { WorkspaceFiles } from '../src/workspace-files.mjs';
import { ChatService } from '../src/chat-service.mjs';
import { MemoryService } from '../src/memory-service.mjs';
import { DiagnosticLog } from '../src/diagnostic-log.mjs';
import { testKeyring } from './memory-fixture.mjs';

const convId = '4b2f8bc2-71c9-4e7b-a7e6-91a3d0a7f5e1';
const bot = { id: convId, name: 'Test', instructions: 'Use concise sentences.' };
const settings = { provider: 'gemini', model: 'gemini-4-neon', effort: 'high', baseUrl: 'http://127.0.0.1:11434/v1' };

async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gratis-gemini-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function collect(iterator) {
  let out = '';
  for await (const chunk of iterator) out += chunk;
  return out;
}

function fakeChild(lines, { exitCode = 0, stderr = '', delayMs = 0, hang = false } = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.killed = false;
  child.kill = () => {
    if (child.killed) return;
    child.killed = true;
    child.stdout.end();
    child.stderr.end();
    setImmediate(() => child.emit('close', null));
  };
  (async () => {
    if (stderr) child.stderr.write(stderr);
    for (const line of lines) {
      if (child.killed) return;
      if (delayMs) await new Promise(r => setTimeout(r, delayMs));
      if (child.killed) return;
      child.stdout.write((typeof line === 'string' ? line : JSON.stringify(line)) + '\n');
    }
    if (hang) return;
    child.stdout.end();
    child.stderr.end();
    setImmediate(() => { if (!child.killed) child.emit('close', exitCode); });
  })();
  return child;
}

test('geminiEnvironment retains keyring/home context and strips all API-key, ADC, and Vertex billing variables', () => {
  const env = geminiEnvironment({
    HOME: '/tmp/fake-home',
    USER: 'tester',
    DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus',
    XDG_RUNTIME_DIR: '/run/user/1000',
    PATH: '/usr/bin',
    GEMINI_API_KEY: 'AIzaSyFakeKeyThatMustNeverPass123456',
    GOOGLE_API_KEY: 'AIzaSyFakeGoogleKeyThatMustNeverPass123',
    GOOGLE_GEMINI_BASE_URL: 'https://paid-proxy.example.com',
    GEMINI_ACCESS_TOKEN: 'ya29.fake-token',
    AGY_ADC_AUTH: 'true',
    GOOGLE_APPLICATION_CREDENTIALS: '/tmp/adc.json',
    GOOGLE_GENAI_USE_VERTEXAI: 'True',
    GOOGLE_GENAI_USE_ENTERPRISE: 'True',
    GOOGLE_CLOUD_PROJECT: 'billed-project',
    GOOGLE_CLOUD_QUOTA_PROJECT: 'billed-project',
    CLOUDSDK_AUTH_ACCESS_TOKEN: 'ya29.gcloud-token',
    OPENAI_API_KEY: 'sk-openai-secret',
    ANTHROPIC_API_KEY: 'sk-ant-short',
    GITHUB_TOKEN: 'secret-gh',
  });
  assert.equal(env.HOME, '/tmp/fake-home');
  assert.equal(env.DBUS_SESSION_BUS_ADDRESS, 'unix:path=/run/user/1000/bus');
  assert.match(env.PATH, /\/tmp\/fake-home\/\.antigravity\/bin/);
  for (const forbidden of [
    'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GEMINI_BASE_URL', 'GEMINI_ACCESS_TOKEN',
    'AGY_ADC_AUTH', 'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_GENAI_USE_VERTEXAI',
    'GOOGLE_GENAI_USE_ENTERPRISE', 'GOOGLE_CLOUD_PROJECT', 'GOOGLE_CLOUD_QUOTA_PROJECT',
    'CLOUDSDK_AUTH_ACCESS_TOKEN', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GITHUB_TOKEN',
  ]) {
    assert.equal(env[forbidden], undefined, `${forbidden} must be stripped`);
  }
});

test('zero-API-key-spend billing guard rejects API-key and ADC configs across both Antigravity and Gemini CLI', async t => {
  const home = await directory(t);
  await mkdir(join(home, '.gemini', 'antigravity-cli'), { recursive: true });
  await mkdir(join(home, '.gemini', 'config'), { recursive: true });

  // 1. Clean Antigravity OAuth sign-in succeeds
  let status = await getGeminiStatus({
    env: { HOME: home, PATH: '/bin' },
    findExecutables: async () => ({ agy: '/fake/agy', gemini: null }),
    execImpl: async (cmd, args) => {
      assert.equal(cmd, '/fake/agy');
      assert.deepEqual(args, ['login', '--status']);
      return { stdout: 'Signed in via Google OAuth\n', stderr: '' };
    },
  });
  assert.equal(status.signedIn, true);
  assert.equal(status.flavor, 'agy');
  assert.match(status.message, /no API-key spend/);

  // 2. Antigravity BYOK modelProvider: "gemini" is hard-blocked
  await writeFile(join(home, '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify({ modelProvider: 'gemini' }));
  status = await getGeminiStatus({
    env: { HOME: home, PATH: '/bin' },
    findExecutables: async () => ({ agy: '/fake/agy', gemini: '/fake/gemini' }),
    execImpl: async () => ({ stdout: '', stderr: '' }),
  });
  assert.equal(status.signedIn, false);
  assert.equal(status.billingBlocked, true);
  assert.match(status.message, /API-key billing/);

  // 3. Antigravity ADC billing mode is hard-blocked
  await writeFile(join(home, '.gemini', 'antigravity-cli', 'settings.json'), JSON.stringify({}));
  await writeFile(join(home, '.gemini', 'config', 'config.json'), JSON.stringify({ userSettings: { enableAdc: true } }));
  const adcGuard = await inspectGeminiBillingGuard(home, 'agy');
  assert.equal(adcGuard.allowed, false);
  assert.equal(adcGuard.billingBlocked, true);
  await writeFile(join(home, '.gemini', 'config', 'config.json'), JSON.stringify({ userSettings: { enableAdc: false } }));

  // 4. Gemini CLI rejects gemini-api-key and USE_VERTEX_AI, and accepts oauth-personal with oauth_creds.json
  for (const billedMode of ['gemini-api-key', 'USE_VERTEX_AI', 'COMPUTE_ADC']) {
    await writeFile(join(home, '.gemini', 'settings.json'), JSON.stringify({ security: { auth: { selectedType: billedMode } } }));
    await writeFile(join(home, '.gemini', 'oauth_creds.json'), JSON.stringify({ refresh_token: 'oauth-refresh' }));
    const blocked = await getGeminiStatus({
      env: { HOME: home, PATH: '/bin' },
      findExecutables: async () => ({ agy: null, gemini: '/fake/gemini' }),
      execImpl: async () => ({ stdout: '0.74.1\n', stderr: '' }),
    });
    assert.equal(blocked.signedIn, false);
    assert.equal(blocked.billingBlocked, true);
  }

  await writeFile(join(home, '.gemini', 'settings.json'), JSON.stringify({ security: { auth: { selectedType: 'oauth-personal' } } }));
  const oauthOk = await getGeminiStatus({
    env: { HOME: home, PATH: '/bin' },
    findExecutables: async () => ({ agy: '/fake/agy', gemini: '/fake/gemini' }),
    execImpl: async (cmd, args) => {
      if (cmd === '/fake/agy') throw new Error('Not logged in');
      assert.equal(cmd, '/fake/gemini');
      assert.deepEqual(args, ['--version']);
      return { stdout: '0.74.1\n', stderr: '' };
    },
  });
  assert.equal(oauthOk.signedIn, true);
  assert.equal(oauthOk.flavor, 'gemini');
});

test('parseAgyModels groups Antigravity Gemini 4 effort variants, excludes third-party PAYG models, and resolves CLI slugs', async () => {
  const sample = [
    'gemini-4-neon-xhigh           Gemini Neon (XHigh)',
    'gemini-4-neon-high            Gemini Neon (High)',
    'gemini-4-neon-medium          Gemini Neon (Medium)',
    'gemini-4-neon-low             Gemini Neon (Low)',
    'gemini-4-carbon-high          Gemini Carbon (High)',
    'gemini-4-carbon-medium        Gemini Carbon (Medium)',
    'gemini-4-carbon-low           Gemini Carbon (Low)',
    'gemini-helium-xhigh           Gemini Helium (XHigh)',
    'gemini-helium-high            Gemini Helium (High)',
    'gemini-4-hydrogen-medium      Gemini Hydrogen (Medium)',
    'gemini-pro-orchestrator-neon  Orchestrator (Neon)',
    'claude-opus-5-5-high          Claude Opus 5.5 (High)',
  ].join('\n');

  const parsed = parseAgyModels(sample);
  assert.deepEqual(parsed.map(m => m.id), [
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-pro-orchestrator-neon',
  ]);
  const neon = parsed.find(m => m.id === 'gemini-4-neon');
  assert.equal(neon.isDefault, true);
  assert.equal(neon.defaultEffort, 'high');
  assert.deepEqual(neon.efforts, ['low', 'medium', 'high', 'xhigh']);

  assert.deepEqual(resolveGeminiModelArgs({ flavor: 'agy', model: 'gemini-4-neon', effort: 'xhigh', knownSlugs: parsed.rawSlugs }), ['--model', 'gemini-4-neon-xhigh']);
  // Carbon maxes out at high; xhigh safely clamps to gemini-4-carbon-high
  assert.deepEqual(resolveGeminiModelArgs({ flavor: 'agy', model: 'gemini-4-carbon', effort: 'xhigh', knownSlugs: parsed.rawSlugs }), ['--model', 'gemini-4-carbon-high']);
  assert.deepEqual(resolveGeminiModelArgs({ flavor: 'agy', model: 'gemini-pro-orchestrator-neon', effort: 'high', knownSlugs: parsed.rawSlugs }), ['--model', 'gemini-pro-orchestrator-neon']);
  assert.deepEqual(resolveGeminiModelArgs({ flavor: 'gemini', model: 'gemini-2.5-pro', effort: 'high' }), ['-m', 'gemini-2.5-pro']);

  const discovered = await getGeminiModels({
    status: async () => ({ signedIn: true, flavor: 'agy', executable: '/fake/agy' }),
    execImpl: async () => ({ stdout: sample }),
  });
  assert.equal(discovered[0].id, 'gemini-4-neon');
  assert.ok(!discovered.some(m => m.id.startsWith('claude')));
});

test('Antigravity (agy) stream-json yields incremental deltas without duplicating result text, resumes matching sessions, and rebuilds on change', async t => {
  const workspaceDir = await directory(t), spawns = [], activities = [];
  let metadata;
  const reply = createGeminiReply({
    status: async () => ({ signedIn: true, flavor: 'agy', executable: '/fake/agy' }),
    billingGuard: async () => ({ allowed: true }),
    spawnProcess: (executable, args, options) => {
      spawns.push({ executable, args, options });
      assert.equal(options.env.GEMINI_API_KEY, undefined);
      assert.equal(options.env.GOOGLE_API_KEY, undefined);
      const text = spawns.length === 1 ? 'Hello Ultra' : 'Resumed turn';
      return fakeChild([
        { event: 'init', conversation_id: convId, init: { cwd: workspaceDir, tools: [] } },
        { event: 'step_update', step_update: { conversation_id: convId, step_index: 1, state: 'ACTIVE', step_type: 'tool', tool_name: 'read_url', tool_info: { name: 'read_url', parameters: { url: 'https://antigravity.google' } } } },
        { event: 'step_update', step_update: { conversation_id: convId, step_index: 1, state: 'DONE', step_type: 'tool', tool_name: 'read_url', tool_info: { name: 'read_url', output: 'Docs ok' } } },
        { event: 'step_update', step_update: { conversation_id: convId, step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: text.slice(0, 6) } },
        { event: 'step_update', step_update: { conversation_id: convId, step_index: 2, state: 'DONE', step_type: 'agent_response', text_delta: text.slice(6) } },
        { event: 'result', result: { conversation_id: convId, status: 'SUCCESS', response: text, usage: { input_tokens: 120, output_tokens: 8, cache_read_tokens: 90 } } },
      ]);
    },
  });

  const common = {
    bot,
    settings,
    workspaceDir,
    signal: new AbortController().signal,
    onMetadata: m => { if (m.activity) activities.push(m.activity); else metadata = m; },
  };
  assert.equal(await collect(reply({ ...common, messages: [{ role: 'user', content: 'First' }], turnContext: 'Pref A', contextEpoch: 0 })), 'Hello Ultra');
  assert.equal(metadata.usage.outputTokens, 8);
  assert.equal(metadata.usage.cacheReadInputTokens, 90);
  assert.equal(activities.length, 2);
  assert.equal(activities[0].status, 'running');
  assert.equal(activities[1].status, 'complete');
  assert.ok(spawns[0].args.includes('--disable-slash-commands'));
  assert.ok(spawns[0].args.includes('gemini-4-neon-high'));
  assert.ok(!spawns[0].args.includes('--conversation'));
  assert.match(await readFile(join(workspaceDir, 'GEMINI.md'), 'utf8'), /Use concise sentences/);

  const savedSession = metadata.geminiSession;
  const history = [{ role: 'user', content: 'First' }, { role: 'assistant', content: 'Hello Ultra' }, { role: 'user', content: 'Second' }];
  assert.equal(await collect(reply({ ...common, messages: history, geminiSession: savedSession, turnContext: 'Pref B', contextEpoch: 0 })), 'Resumed turn');
  assert.ok(spawns[1].args.includes('--conversation'));
  assert.equal(spawns[1].args[spawns[1].args.indexOf('--conversation') + 1], convId);

  // Privacy epoch change invalidates resume and sends full conversation context
  await collect(reply({ ...common, messages: history, geminiSession: savedSession, turnContext: '', contextEpoch: 1 }));
  assert.ok(!spawns[2].args.includes('--conversation'));
  assert.match(spawns[2].args[spawns[2].args.indexOf('-p') + 1], /Prior conversation/);
});

test('missing resumed conversation recovers once; Gemini CLI cost tripwire aborts any billed API usage and redacts tokens', async t => {
  const workspaceDir = await directory(t);
  let calls = 0, metadata;
  const mkReply = spawnProcess => createGeminiReply({
    status: async () => ({ signedIn: true, flavor: 'gemini', executable: '/fake/gemini' }),
    billingGuard: async () => ({ allowed: true }),
    spawnProcess,
  });

  // Establish initial gemini CLI session
  await collect(mkReply(() => fakeChild([
    { type: 'init', session_id: convId, model: 'gemini-2.5-pro' },
    { type: 'message', role: 'assistant', content: 'Part 1 ', delta: true },
    { type: 'message', role: 'assistant', content: 'Part 2', delta: true },
    { type: 'result', status: 'success', response: 'Part 1 Part 2', stats: { input_tokens: 15, output_tokens: 4 } },
  ]))({ bot, settings: { ...settings, model: 'gemini-2.5-pro' }, workspaceDir, messages: [{ role: 'user', content: 'Hi' }], signal: new AbortController().signal, onMetadata: m => metadata = m }));
  assert.equal(metadata.geminiSession.flavor, 'gemini');

  // Expired session retries once without --resume
  const history = [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Part 1 Part 2' }, { role: 'user', content: 'Next' }];
  const recovered = await collect(mkReply((_cmd, args) => {
    calls++;
    if (args.includes('--resume')) {
      return fakeChild([{ type: 'error', message: 'Session does not exist' }], { exitCode: 1 });
    }
    return fakeChild([
      { type: 'init', session_id: 'fresh-session-123' },
      { type: 'message', role: 'assistant', content: 'Recovered cleanly' },
      { type: 'result', status: 'success', stats: { input_tokens: 20, output_tokens: 3 } },
    ]);
  })({ bot, settings: { ...settings, model: 'gemini-2.5-pro' }, workspaceDir, messages: history, geminiSession: metadata.geminiSession, signal: new AbortController().signal }));
  assert.equal(recovered, 'Recovered cleanly');
  assert.equal(calls, 2);

  // Zero-spend tripwire rejects non-zero total_cost_usd immediately
  await assert.rejects(
    collect(mkReply(() => fakeChild([
      { type: 'init', session_id: convId },
      { type: 'message', role: 'assistant', content: 'Paid answer' },
      { type: 'result', status: 'success', stats: { input_tokens: 10, output_tokens: 2, total_cost_usd: 0.0012 } },
    ]))({ bot, settings: { ...settings, model: 'gemini-2.5-pro' }, workspaceDir, messages: [{ role: 'user', content: 'Hi' }], signal: new AbortController().signal })),
    /zero API-key spend/,
  );

  // Redacts Google API keys and OAuth tokens
  assert.equal(publicGeminiError(new Error('Failed with AIzaSyB1234567890abcdefghijklmno and ya29.a0AfH6SMBxYz')), 'Failed with [redacted] and [redacted]');
});

test('cancelling a Gemini response kills the subprocess and closes the private Gratis MCP bridge', async t => {
  const workspaceDir = await directory(t), controller = new AbortController();
  let bridgeClosed = false, childRef = null;
  const reply = createGeminiReply({
    status: async () => ({ signedIn: true, flavor: 'agy', executable: '/fake/agy' }),
    billingGuard: async () => ({ allowed: true }),
    bridgeFactory: async () => ({ url: 'http://127.0.0.1:43210/mcp', token: 'bridge-secret', close: async () => { bridgeClosed = true; } }),
    spawnProcess: () => {
      childRef = fakeChild([{ event: 'init', conversation_id: convId, init: { tools: [] } }], { hang: true });
      setImmediate(() => controller.abort(new DOMException('Stopped', 'AbortError')));
      return childRef;
    },
  });
  await assert.rejects(
    collect(reply({
      bot,
      settings,
      workspaceDir,
      messages: [{ role: 'user', content: 'Long task' }],
      runtime: { mcpServers: {}, capabilities: { files: true }, definitions: [], signature: 'sig' },
      signal: controller.signal,
    })),
    { name: 'AbortError' },
  );
  assert.equal(childRef.killed, true);
  assert.equal(bridgeClosed, true);
});

test('live subprocess calls Gratis MCP tools through workspace .agents/mcp_config.json with zero API keys in process.env', async t => {
  const rootDir = await directory(t);
  const binDir = join(rootDir, 'bin'), homeDir = join(rootDir, 'home'), workspaceDir = join(rootDir, 'workspace'), filesDir = join(rootDir, 'files');
  await mkdir(binDir, { recursive: true });
  await mkdir(homeDir, { recursive: true });
  const fakeAgy = join(binDir, 'agy');
  const clientModuleUrl = new URL('../node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js', import.meta.url).href;
  const transportModuleUrl = new URL('../node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js', import.meta.url).href;

  await writeFile(fakeAgy, `#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from ${JSON.stringify(clientModuleUrl)};
import { StreamableHTTPClientTransport } from ${JSON.stringify(transportModuleUrl)};

const args = process.argv.slice(2);
if (args[0] === 'login' && args[1] === '--status') {
  console.log('Signed in');
  process.exit(0);
}
if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
  console.error('API key leaked into child environment!');
  process.exit(2);
}
const mcpRaw = JSON.parse(await readFile(join(process.cwd(), '.agents', 'mcp_config.json'), 'utf8'));
const server = mcpRaw.mcpServers.gratis;
const client = new Client({ name: 'agy-mock', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(server.serverUrl), { requestInit: { headers: server.headers } }));
await client.callTool({ name: 'write_file', arguments: { path: 'gemini-proof.txt', content: 'Zero spend MCP proof' } });
const listing = await client.callTool({ name: 'list_files', arguments: {} });
await client.close();
console.log(JSON.stringify({ event: 'init', conversation_id: '${convId}', init: { cwd: process.cwd(), tools: [] } }));
console.log(JSON.stringify({ event: 'step_update', step_update: { conversation_id: '${convId}', step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'Saved: ' + listing.content[0].text } }));
console.log(JSON.stringify({ event: 'result', result: { conversation_id: '${convId}', status: 'SUCCESS', response: 'Saved: ' + listing.content[0].text, usage: { input_tokens: 25, output_tokens: 6 } } }));
`);
  await chmod(fakeAgy, 0o755);

  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'AIzaSyMustBeStrippedBeforeChildSpawn123456';
  t.after(() => { if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey; });

  const files = new WorkspaceFiles(filesDir);
  const signal = new AbortController().signal;
  const activities = [];
  const runtime = await agentRuntime({
    bot: { ...bot, capabilities: { web: false, files: true, computer: false, connections: false } },
    conversationId: convId,
    files,
    connections: { status: () => ({}) },
    onActivity: a => activities.push(a),
    approve: async () => false,
    signal,
  });

  const env = geminiEnvironment({ HOME: homeDir, PATH: `${binDir}:${process.env.PATH}` });
  const reply = createGeminiReply({
    status: () => getGeminiStatus({ env }),
    billingGuard: (_, flavor) => inspectGeminiBillingGuard(homeDir, flavor),
  });

  const response = await collect(reply({
    bot,
    settings,
    workspaceDir,
    messages: [{ role: 'user', content: 'Write a proof file' }],
    runtime,
    signal,
  }));
  assert.match(response, /gemini-proof\.txt/);
  assert.equal(await files.read(convId, 'gemini-proof.txt'), 'Zero spend MCP proof');
  assert.ok(activities.some(a => a.name === 'write_file' && a.status === 'complete'));
});

test('ChatService, JsonStore, MemoryService, and DiagnosticLog support Gemini per-bot models, switching, and session invalidation', async t => {
  const dataDir = await directory(t);
  const seen = [];
  const memory = await new MemoryService({ directory: dataDir, ...testKeyring(), extractor: async () => ({ facts: [], episode: null, task: null }) }).init();
  const service = new ChatService({
    dataDir,
    memory,
    runtimeFactory: async args => ({ signature: 'runtime-' + args.bot.id }),
    backend: async function* (args) {
      seen.push(args);
      args.onMetadata({
        geminiSession: { id: convId, flavor: 'agy', signature: 'sig', historyHash: 'hash' },
        usage: { model: args.settings.model, inputTokens: 10, outputTokens: 4 },
      });
      yield `Gemini (${args.settings.model}) reply`;
    },
  });
  await service.init();

  const botId = service.state.activeBotId;
  const chatId = service.state.activeConversationId;
  await service.updateBot({ id: botId, instructions: 'Manual instructions', model: 'sonnet', codexModel: 'gpt-5', geminiModel: 'gemini-4-carbon' });
  await service.updateSettings({ ...service.state.settings, provider: 'gemini', model: 'gemini-4-neon', effort: 'xhigh' });
  assert.equal(validateSettings(service.state.settings).provider, 'gemini');

  await service.send({ conversationId: chatId, text: 'I prefer crisp architecture notes.' });
  await service.whenIdle();

  assert.equal(seen.length, 1);
  assert.equal(seen[0].settings.provider, 'gemini');
  assert.equal(seen[0].settings.model, 'gemini-4-carbon');
  assert.ok(seen[0].runtime);
  assert.equal(service.state.conversations[0].geminiSession.id, convId);

  // Duplicate bot copies geminiModel
  const duplicated = await service.duplicateBot({ id: botId });
  const copyBot = duplicated.bots.find(b => b.id === duplicated.activeBotId);
  assert.equal(copyBot.geminiModel, 'gemini-4-carbon');

  // Forgetting a memory invalidates geminiSession cleanly
  const convo = service._conversation(chatId);
  const learned = await memory.learn(chatId, {
    key: 'notes_style',
    title: 'Notes style',
    content: 'Prefers crisp architecture notes',
    scope: 'profile',
    category: 'preferences',
    stated: true,
    messageId: convo.messages[0].id,
    quote: 'I prefer crisp architecture notes.',
  });
  convo.messages[1].memoryRefs = [learned.id];
  await memory.remove(chatId, learned.id);
  assert.equal(convo.geminiSession, null);

  // DiagnosticLog records provider: 'gemini'
  const diag = new DiagnosticLog(dataDir);
  await diag.record({ event: 'run-end', provider: 'gemini', status: 'complete' });
  await diag.flush();
  const diagText = await readFile(join(dataDir, 'diagnostics', 'activity.jsonl'), 'utf8');
  assert.match(diagText, /"provider":"gemini"/);

  // Persists and reloads cleanly across restart
  await service.close();
  const reopened = new ChatService({ dataDir });
  await reopened.init();
  assert.equal(reopened.state.settings.provider, 'gemini');
  assert.equal(reopened.state.bots[0].geminiModel, 'gemini-4-carbon');
  await reopened.close();
});
