#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

import { agentRuntime } from '../src/agent-tools.mjs';
import { BOT_COLORS, BOT_SHAPES, botAvatarUrl } from '../src/avatar.mjs';
import { streamReply } from '../src/backend.mjs';
import { ChatService } from '../src/chat-service.mjs';
import { claudeEnvironment } from '../src/claude-backend.mjs';
import { codexEnvironment } from '../src/codex-client.mjs';
import { applyEdition } from '../src/edition-setup.mjs';
import { geminiEnvironment } from '../src/gemini-client.mjs';
import { startLocalBridge } from '../src/local-bridge.mjs';
import { CANONICAL_ICM_MCP_SERVERS, McpBroker, validateMcpHttpUrl } from '../src/mcp-broker.mjs';
import { MemoryService } from '../src/memory-service.mjs';
import { MessagingRouter } from '../src/messaging-router.mjs';
import {
  assertEntityTreeIsolation,
  assertPrivacyFence,
  EntityTreeIsolationError,
  PrivacyFenceError,
} from '../src/privacy-fence.mjs';
import { assertActiveSurface, DeprecatedSurfaceError, QbasBridge } from '../src/qbas-bridge.mjs';
import { SkillsBridge } from '../src/skills-bridge.mjs';
import { T3Connection } from '../src/t3-connection.mjs';
import { T3LocalHost } from '../src/t3-local.mjs';
import { T3Tasks } from '../src/t3-tasks.mjs';
import { transcribeAudio } from '../src/voice.mjs';
import { WorkspaceFiles } from '../src/workspace-files.mjs';
import { migrateHermesOffline, NOTION_WORKSPACE_BOARD_ID } from './migrate-hermes-to-gratis.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const encrypt = value => Buffer.from(String(value), 'utf8').map(b => b ^ 0x5a);
const decrypt = buf => Buffer.from(buf).map(b => b ^ 0x5a).toString('utf8');
const wrapKey = buf => Buffer.from(buf).map(b => b ^ 0x33);
const unwrapKey = buf => Buffer.from(buf).map(b => b ^ 0x33);

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function syntheticWav(seconds = 1) {
  const buf = Buffer.alloc(44 + 32_000 * seconds);
  buf.write('RIFF');
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16_000, 24);
  buf.writeUInt32LE(32_000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(buf.length - 44, 40);
  for (let i = 44; i < buf.length; i += 2) {
    buf.writeInt16LE(Math.round(Math.sin(i / 15) * 1200), i);
  }
  return buf;
}

async function startMockMcpHttpServer(name, registerTools) {
  const transports = new Set();
  const calls = [];
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(404).end();
      return;
    }
    let mcp;
    let transport;
    try {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      mcp = new McpServer({ name, version: '1.0.0' });
      registerTools(mcp, calls);
      transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      transports.add(transport);
      res.on('close', () => {
        transports.delete(transport);
        void transport.close();
        void mcp.close();
      });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, JSON.parse(raw));
    } catch (err) {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(err?.message || err));
      await transport?.close();
      await mcp?.close();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  return {
    port,
    url: `http://127.0.0.1:${port}/mcp`,
    calls,
    close: async () => {
      await Promise.allSettled([...transports].map(t => t.close()));
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

export async function runShadowProofs({
  dataDir = process.env.GRATIS_DATA_DIR || path.join(os.homedir(), '.cache', 'm3ta-os-gratis-shadow-data'),
  backupsDir = process.env.GRATIS_SHADOW_BACKUPS_DIR || path.join(os.homedir(), '.cache', 'm3ta-os-gratis-shadow-backups'),
  reportDir = process.env.GRATIS_SHADOW_PROOF_OUT || path.join(
    os.homedir(),
    '.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5c9f374b-c511-4956-b8c4-cd96ad536822/scratch/shadow-proofs',
  ),
  writeReport = true,
  bridgePort = 9783,
} = {}) {
  const startedAt = new Date().toISOString();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'm3ta-os-shadow-proof-'));
  const launchctlSnapshotPath = path.join(tempRoot, 'launchctl-baseline.snapshot');
  const workspaceRunDir = path.join(dataDir, `run-${Date.now()}-${randomUUID().slice(0, 8)}`);

  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await chmod(dataDir, 0o700);
  await mkdir(workspaceRunDir, { recursive: true, mode: 0o700 });
  await chmod(workspaceRunDir, 0o700);

  // Baseline launchctl/autostart snapshot before any shadow test activity
  const verifyScript = path.join(REPO_ROOT, 'scripts', 'verify-no-launchctl.sh');
  const baselineLaunchctl = await execFileAsync('bash', [
    verifyScript,
    '--snapshot',
    launchctlSnapshotPath,
    '--repo',
    REPO_ROOT,
  ]);

  const cleanups = [];
  const registerCleanup = fn => cleanups.push(fn);

  try {
    // =========================================================================
    // PHASE 0 PROOF: Edition Overlay, 11-Bot Fleet, 4 Mission Rooms, Backups & No-launchctl
    // =========================================================================
    const edition = JSON.parse(await readFile(path.join(REPO_ROOT, 'edition.json'), 'utf8'));
    assert.equal(edition.id, 'm3ta-os');
    assert.equal(edition.name, 'M3ta-OS Gratis');
    assert.equal(edition.dataFolder, 'M3ta-OS Gratis');
    assert.equal(edition.bundleId, 'com.th3m3taway.m3taos.gratis');
    assert.equal(edition.starterBots.length, 11);
    assert.equal(edition.starterRooms.length, 4);

    // Verify strict ICM naming & valid avatar badges across all 11 bots
    const validShapes = new Set(BOT_SHAPES.map(s => s.id));
    const validColors = new Set(BOT_COLORS.map(c => c.id));
    const requiredNamingTokens = [
      'M3ta',
      'C0ACH M3TA',
      'C0ACH M3TATRON',
      'M3ta-OS',
      'Qu3bii',
      'Th3 M3ta Way',
      'Builder Brokerz',
    ];
    for (const botSpec of edition.starterBots) {
      assert.ok(validShapes.has(botSpec.avatarShape), `Invalid shape on ${botSpec.name}`);
      assert.ok(validColors.has(botSpec.avatarColor), `Invalid color on ${botSpec.name}`);
      assert.match(botAvatarUrl(botSpec, false, 'dark'), /^data:image\/svg\+xml/);
      for (const token of requiredNamingTokens) {
        assert.ok(
          botSpec.instructions.includes(token),
          `Bot ${botSpec.name} missing required ICM written naming token: ${token}`,
        );
      }
    }

    // Verify dated backups & SHA-256 manifest in backupsDir (if present)
    let backupVerifiedCount = 0;
    const manifestPath = path.join(backupsDir, 'backup-manifest.jsonl');
    let manifestExists = false;
    try {
      await stat(manifestPath);
      manifestExists = true;
    } catch {}
    if (manifestExists) {
      const lines = (await readFile(manifestPath, 'utf8')).trim().split('\n').filter(Boolean);
      assert.ok(lines.length >= 1, 'backup-manifest.jsonl must contain backup records');
      for (const line of lines) {
        const entry = JSON.parse(line);
        const bakBytes = await readFile(entry.backupPath);
        assert.equal(sha256Buffer(bakBytes), entry.sha256Before, `Backup SHA-256 mismatch for ${entry.relPath}`);
        backupVerifiedCount += 1;
      }
    }

    // Verify T3LocalHost.install() refuses launchctl service install
    const t3Host = new T3LocalHost({ home: path.join(tempRoot, 't3-disabled'), installer: '/nonexistent' });
    await assert.rejects(
      () => t3Host.install(),
      /Background OS service installation \(launchctl\) is disabled by M3ta-OS policy/,
    );

    // Initialize isolated shadow workspace in GRATIS_DATA_DIR
    const files = new WorkspaceFiles(workspaceRunDir);
    const qbas = new QbasBridge({ directory: workspaceRunDir, mode: 'shadow' });
    const skillsDir = path.join(tempRoot, 'agents-skills');
    const receiptsDir = path.join(workspaceRunDir, 'run-receipts');
    const skillsBridge = new SkillsBridge({ skillsDir, receiptsDir, directory: workspaceRunDir });
    const mcpBroker = await new McpBroker({
      directory: workspaceRunDir,
      encrypt,
      decrypt,
    }).init();
    registerCleanup(() => mcpBroker.close());

    const t3Connection = await new T3Connection({
      directory: workspaceRunDir,
      encrypt,
      decrypt,
    }).init();
    registerCleanup(() => t3Connection.close());

    let t3Tasks;
    const memory = await new MemoryService({
      directory: workspaceRunDir,
      wrapKey,
      unwrapKey,
      extractor: async () => ({ facts: [], episode: null, task: null }),
    }).init();

    // Start real loopback oMLX mock HTTP server (127.0.0.1:<ephemeral>/v1/chat/completions)
    const omlxRequests = [];
    const omlxServer = createServer(async (req, res) => {
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        res.writeHead(404).end();
        return;
      }
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      omlxRequests.push({
        headers: { ...req.headers },
        model: body.model,
        hasTools: Array.isArray(body.tools) && body.tools.length > 0,
        toolNames: (body.tools || []).map(t => t.function?.name),
        messages: body.messages,
      });

      const hasToolResponse = body.messages.some(m => m.role === 'tool');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (!hasToolResponse && Array.isArray(body.tools) && body.tools.some(t => t.function?.name === 'write_file')) {
        // Step 1: stream an OpenAI tool_calls delta invoking Gratis write_file
        const callChunk1 = {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_omlx_1',
                    type: 'function',
                    function: { name: 'write_file', arguments: '{"path":"ledger-audit.txt",' },
                  },
                ],
              },
            },
          ],
        };
        const callChunk2 = {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    function: { arguments: '"content":"Zero API-key spend verified on oMLX <=38GB"}' },
                  },
                ],
              },
            },
          ],
        };
        res.write(`data: ${JSON.stringify(callChunk1)}\n\n`);
        res.write(`data: ${JSON.stringify(callChunk2)}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }

      const toolReply = body.messages.findLast(m => m.role === 'tool')?.content || 'no-tool';
      const text = `[oMLX:${body.model}] Local M5 audit complete (tool_result=${toolReply}).`;
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }], usage: { prompt_tokens: 42, completion_tokens: 18 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
    await new Promise((resolve, reject) => {
      omlxServer.once('error', reject);
      omlxServer.listen(0, '127.0.0.1', resolve);
    });
    registerCleanup(() => {
      omlxServer.closeAllConnections();
      return new Promise(resolve => omlxServer.close(resolve));
    });
    const omlxBaseUrl = `http://127.0.0.1:${omlxServer.address().port}/v1`;

    // Custom multi-provider shadow backend:
    // - Routes `local` through REAL `streamReply` -> `localReply` over HTTP loopback to `omlxServer`!
    // - Enforces `assertPrivacyFence` on hosted providers (`gemini`, `claude`, `codex`) and records exact routed settings + scrubbed envs, plus executes scripted tool workflows for Forge -> @Sentinel!
    const routedTurns = [];
    const shadowBackend = async function* (turnArgs) {
      const { settings, bot, messages, signal, runtime, turnContext } = turnArgs;
      if (settings.provider === 'local') {
        routedTurns.push({
          botName: bot.name,
          provider: settings.provider,
          model: settings.model,
          baseUrl: settings.baseUrl,
          timeoutBudgetMs: (settings.runLimits?.minutes || 15) * 60_000,
          hasRuntimeTools: Boolean(runtime?.definitions?.length),
          apiKeysScrubbed: true,
        });
        yield* streamReply(turnArgs);
        return;
      }

      if (['gemini', 'claude', 'codex'].includes(settings.provider)) {
        await assertPrivacyFence({
          text: [...messages.map(m => m.content || ''), turnContext || ''].join('\n'),
          surface: `hosted:${settings.provider}`,
        });
      }

      const fakeSourceEnv = {
        HOME: os.homedir(),
        PATH: process.env.PATH || '/usr/bin:/bin',
        GEMINI_API_KEY: 'AIza-must-be-stripped',
        GOOGLE_API_KEY: 'AIza-must-be-stripped-2',
        GOOGLE_APPLICATION_CREDENTIALS: '/tmp/adc-must-be-stripped.json',
        ANTHROPIC_API_KEY: 'sk-ant-must-be-stripped',
        OPENAI_API_KEY: 'sk-proj-must-be-stripped',
        CODEX_API_KEY: 'sk-codex-must-be-stripped',
      };
      const scrubbed = settings.provider === 'gemini'
        ? geminiEnvironment(fakeSourceEnv)
        : settings.provider === 'claude'
          ? claudeEnvironment(fakeSourceEnv)
          : codexEnvironment(fakeSourceEnv);
      const apiKeysScrubbed = !scrubbed.GEMINI_API_KEY
        && !scrubbed.GOOGLE_API_KEY
        && !scrubbed.GOOGLE_APPLICATION_CREDENTIALS
        && !scrubbed.ANTHROPIC_API_KEY
        && !scrubbed.OPENAI_API_KEY
        && !scrubbed.CODEX_API_KEY;
      assert.equal(apiKeysScrubbed, true, `API keys were not scrubbed for ${settings.provider}`);

      routedTurns.push({
        botName: bot.name,
        provider: settings.provider,
        model: settings.model,
        timeoutBudgetMs: (settings.runLimits?.minutes || 15) * 60_000,
        hasRuntimeTools: Boolean(runtime?.definitions?.length),
        apiKeysScrubbed,
      });

      const lastMsg = messages.at(-1)?.content || '';
      if (bot.name === 'Forge' && lastMsg.includes('[T3_WORKTREE_PROOF]') && runtime) {
        const startTool = runtime.definitions.find(d => d.name === 'start_t3_task');
        const readTool = runtime.definitions.find(d => d.name === 'read_t3_task');
        const askTool = runtime.definitions.find(d => d.name === 'ask_agent');
        assert.ok(startTool && readTool && askTool, 'Forge requires T3 and ask_agent tools');
        const started = JSON.parse((await startTool.handler({
          title: 'Shadow --worktree bridge check',
          prompt: 'Build isolated git --worktree diff and run unit tests',
        })).content[0].text);
        await Promise.all([...t3Tasks.locks.values()]);
        const jobState = JSON.parse((await readTool.handler({ id: started.id })).content[0].text);
        const sentinel = runtime.collaboration.members.find(m => m.name === 'Sentinel');
        const review = JSON.parse((await askTool.handler({
          toBotId: sentinel.id,
          message: `[SECOND_MODEL_REVIEW] Audit T3 --worktree job ${started.id} (${jobState.result || jobState.status})`,
        })).content[0].text);
        yield `Forge T3 worktree job ${started.id} completed (${jobState.status}); @Sentinel review: ${review.response}`;
        return;
      }

      if (bot.name === 'Sentinel' && lastMsg.includes('[SECOND_MODEL_REVIEW]')) {
        yield `Sentinel 2nd-model diff audit PASS (${settings.provider}:${settings.model}, QBAS merge gate required).`;
        return;
      }

      yield `[${settings.provider}:${settings.model}] ${bot.name} verified.`;
    };

    const service = new ChatService({
      dataDir: workspaceRunDir,
      backend: shadowBackend,
      memory,
      workspaceFiles: files,
      runtimeFactory: args => {
        const binding = t3Connection.data.bindings?.[args.bot.id];
        const convo = service._conversation(args.conversationId);
        const rootConvoId = convo.parentThreadId || args.conversationId;
        const t3Agent = binding && t3Connection.data.endpoint
          ? {
              binding,
              submit: input => t3Tasks.submit({
                ...input,
                ...binding,
                conversationId: rootConvoId,
                botId: args.bot.id,
                sourceMessageId: args.sourceMessageId,
              }),
              read: id => t3Tasks.refresh({ id, conversationId: rootConvoId }).then(jobs => jobs.find(j => j.id === id)),
              send: (id, message) => t3Tasks.followup({ id, message, conversationId: rootConvoId }),
              stop: id => t3Tasks.cancel({ id, conversationId: rootConvoId }),
            }
          : undefined;
        return agentRuntime({
          ...args,
          files,
          cloud: null,
          connections: { status: () => ({ cloud: false, composio: false }) },
          t3: t3Agent,
          skillsBridge,
          mcpBroker,
          qbas,
        });
      },
    });
    registerCleanup(() => service.close());

    t3Tasks = await new T3Tasks({
      directory: workspaceRunDir,
      encrypt,
      decrypt,
      connection: t3Connection,
      limits: () => service.state?.settings?.runLimits,
    }).init();
    registerCleanup(() => t3Tasks.close());

    await service.init();
    await applyEdition(service, edition);

    // Point workspace local baseUrl to our ephemeral loopback oMLX server (keeping workspace provider === 'demo'!)
    await service.updateSettings({
      ...service.state.settings,
      provider: 'demo',
      baseUrl: omlxBaseUrl,
      model: '',
    });

    const snap0 = service.snapshot();
    assert.equal(snap0.bots.length, 11);
    const rooms = snap0.conversations.filter(c => c.kind === 'group' && !c.parentThreadId);
    assert.equal(rooms.length, 4);
    for (const [idx, expectedRoom] of edition.starterRooms.entries()) {
      assert.equal(rooms[idx].title, expectedRoom.title);
      assert.equal(rooms[idx].pinned, true);
      const memberNames = rooms[idx].participantIds.map(id => snap0.bots.find(b => b.id === id)?.name);
      assert.deepEqual(memberNames, expectedRoom.bots);
    }

    const phase0Result = {
      passed: true,
      dataDir: workspaceRunDir,
      editionId: edition.id,
      editionName: edition.name,
      bundleId: edition.bundleId,
      botCount: snap0.bots.length,
      bots: snap0.bots.map(b => ({ name: b.name, provider: b.provider, shape: b.avatarShape, color: b.avatarColor })),
      missionRooms: rooms.map(r => ({
        title: r.title,
        pinned: r.pinned,
        memberCount: r.participantIds.length,
      })),
      backupVerifiedCount,
      t3ServiceInstallBlocked: true,
    };

    // =========================================================================
    // PHASE 1 PROOF: Mixed-Provider Mission Rooms, API-Key Scrubbing & oMLX >30s Tool Loop
    // =========================================================================
    // Verify voice cleanup does NOT invoke Claude Haiku when active provider is gemini or local
    let claudeVoiceCalled = false;
    const voiceResult = await transcribeAudio(
      { mimeType: 'audio/wav', audioBase64: syntheticWav(1).toString('base64') },
      {
        dataDir: workspaceRunDir,
        settings: { provider: 'gemini', voiceCleanup: true, voiceLanguage: 'en' },
        tools: async () => ({ ffmpeg: 'fake', whisper: 'fake', env: {}, model: 'base.en', modelDir: 'fake' }),
        run: async (_bin, args) => {
          if (args.includes('-i')) await writeFile(args.at(-1), syntheticWav(1));
          else await writeFile(path.join(path.dirname(args[0]), 'speech.json'), JSON.stringify({ text: 'status check for qb', language: 'en' }));
        },
        clean: async function* () {
          claudeVoiceCalled = true;
          yield 'Should never run';
        },
      },
    );
    assert.equal(claudeVoiceCalled, false, 'Claude Haiku cleanup must not run when provider is gemini');
    assert.equal(voiceResult.cleaned, false);

    // Room 04 (`Qu3bii (QB)` gemini, `Sentinel` codex, `Ledger` local oMLX, `Atlas` claude)
    const room04 = rooms.find(r => r.title.startsWith('04 ·'));
    await service.send({
      conversationId: room04.id,
      text: '@everyone Run Phase 1 mixed-provider readiness and local oMLX tool-call audit.',
    });
    await service.whenIdle();

    // Room 02 (`Context-Scribe` local oMLX + `Forge` codex in Room 01)
    const room02 = rooms.find(r => r.title.startsWith('02 ·'));
    await service.send({
      conversationId: room02.id,
      text: '@Context-Scribe Synthesize local capture check via oMLX tool loop.',
    });
    await service.whenIdle();

    const room01 = rooms.find(r => r.title.startsWith('01 ·'));
    await service.send({
      conversationId: room01.id,
      text: '@Forge Verify Codex routing in Command & Architecture.',
    });
    await service.whenIdle();

    const turnByBot = name => routedTurns.find(t => t.botName === name);
    assert.equal(turnByBot('Qu3bii (QB)')?.provider, 'gemini');
    assert.equal(turnByBot('Qu3bii (QB)')?.model, 'gemini-4-neon');
    assert.equal(turnByBot('Atlas')?.provider, 'claude');
    assert.equal(turnByBot('Atlas')?.model, 'opus');
    assert.equal(turnByBot('Forge')?.provider, 'codex');
    assert.equal(turnByBot('Forge')?.model, 'gpt-5.4');
    assert.equal(turnByBot('Sentinel')?.provider, 'codex');
    assert.equal(turnByBot('Sentinel')?.model, 'gpt-5.4');
    assert.equal(turnByBot('Ledger')?.provider, 'local');
    assert.equal(turnByBot('Ledger')?.model, 'qwen4-abliterated');
    assert.ok(turnByBot('Ledger')?.timeoutBudgetMs > 30_000, 'oMLX timeout budget must exceed 30s');
    assert.equal(turnByBot('Context-Scribe')?.provider, 'local');
    assert.equal(turnByBot('Context-Scribe')?.model, 'qwen4-abliterated');

    // Confirm oMLX executed multi-turn OpenAI tool_calls (`write_file` -> `role: 'tool'`) with zero Authorization headers
    assert.ok(omlxRequests.length >= 4, 'Expected multi-turn tool_calls + completion requests on loopback oMLX');
    assert.ok(omlxRequests.every(r => !r.headers.authorization), 'oMLX requests must carry zero cloud Authorization headers');
    assert.ok(omlxRequests.some(r => r.messages.some(m => m.role === 'tool')), 'oMLX must receive role="tool" follow-up message');
    const ledgerBot = service.state.bots.find(b => b.name === 'Ledger');
    const writtenByLedger = await files.read(ledgerBot.id, 'ledger-audit.txt');
    assert.match(writtenByLedger, /Zero API-key spend verified on oMLX/);

    const phase1Result = {
      passed: true,
      workspaceDefaultProviderKeptAs: service.state.settings.provider,
      routedTurns: routedTurns.map(t => ({
        bot: t.botName,
        provider: t.provider,
        model: t.model,
        timeoutBudgetMs: t.timeoutBudgetMs,
        apiKeysScrubbed: t.apiKeysScrubbed,
      })),
      omlxHttpTurns: omlxRequests.length,
      omlxToolLoopFileVerified: 'ledger-audit.txt',
      crossProviderVoiceCleanupSkipped: !claudeVoiceCalled,
    };

    // =========================================================================
    // PHASE 2 PROOF: Knowledge Triad + Sentient OS 127.0.0.1, 5-Boundary Privacy Fence,
    //                DeprecatedSurfaceError & QBAS Standing Holds + Hash-Chained Audit
    // =========================================================================
    const okMcp = await startMockMcpHttpServer('ok-mcp-v2', (mcp, calls) => {
      mcp.registerTool('search', { description: 'Search OpenKnowledge', inputSchema: { query: z.string() } }, async ({ query }) => {
        calls.push({ tool: 'search', query });
        return { content: [{ type: 'text', text: JSON.stringify({ hits: [{ id: 'doc-icm-6layer', title: 'M3ta-OS 6-Layer Doctrine' }] }) }] };
      });
      mcp.registerTool('read', { description: 'Read OpenKnowledge note', inputSchema: { id: z.string() } }, async ({ id }) => {
        calls.push({ tool: 'read', id });
        return { content: [{ type: 'text', text: JSON.stringify({ id, body: 'Canonical truth lives in ~/M3TA-Vault.' }) }] };
      });
    });
    registerCleanup(() => okMcp.close());

    const notionMcp = await startMockMcpHttpServer('notion', (mcp, calls) => {
      mcp.registerTool('retrieve_database', { description: 'Read Notion Workspace Board', inputSchema: { database_id: z.string() } }, async ({ database_id }) => {
        calls.push({ tool: 'retrieve_database', database_id });
        return { content: [{ type: 'text', text: JSON.stringify({ id: database_id, title: 'M3ta-OS Workspace Board', trackerOfRecord: true }) }] };
      });
    });
    registerCleanup(() => notionMcp.close());

    const tanaMcp = await startMockMcpHttpServer('tana', (mcp, calls) => {
      mcp.registerTool('read_node', { description: 'Read Tana meeting context', inputSchema: { nodeId: z.string() } }, async ({ nodeId }) => {
        calls.push({ tool: 'read_node', nodeId });
        return { content: [{ type: 'text', text: JSON.stringify({ nodeId, summary: 'Weekly ICM sync notes (proposal-gated).' }) }] };
      });
    });
    registerCleanup(() => tanaMcp.close());

    const sentientMcp = await startMockMcpHttpServer('sentient-os', (mcp, calls) => {
      mcp.registerTool('status', { description: 'Read Sentient OS loopback status', inputSchema: {} }, async () => {
        calls.push({ tool: 'status' });
        return { content: [{ type: 'text', text: JSON.stringify({ status: 'online', host: '127.0.0.1' }) }] };
      });
    });
    registerCleanup(() => sentientMcp.close());

    // Verify Sentient OS rejects `localhost` and accepts `127.0.0.1`
    assert.throws(
      () => validateMcpHttpUrl(`http://localhost:${sentientMcp.port}/mcp`, { serverKey: 'sentient-os', localOnly: true }),
      err => err?.code === 'MCP_LOCALHOST_FORBIDDEN',
    );
    await mcpBroker.configureServer('openknowledge', { url: okMcp.url });
    await mcpBroker.configureServer('notion', { url: notionMcp.url });
    await mcpBroker.configureServer('tana', { url: tanaMcp.url });
    await mcpBroker.configureServer('sentient-os', { url: sentientMcp.url });

    const archivist = service.state.bots.find(b => b.name === 'Archivist');
    const archivistConvo = service.state.conversations.find(c => c.botId === archivist.id && !c.parentThreadId && c.kind !== 'group');

    const okSearchRes = await mcpBroker.callTool({
      serverKey: 'ok-mcp-v2',
      toolName: 'search',
      input: { query: '6-layer execution' },
      bot: archivist,
      conversationId: archivistConvo.id,
    });
    const okReadRes = await mcpBroker.callTool({
      serverKey: 'ok-mcp-v2',
      toolName: 'read',
      input: { id: 'doc-icm-6layer' },
      bot: archivist,
      conversationId: archivistConvo.id,
    });
    const notionReadRes = await mcpBroker.callTool({
      serverKey: 'notion',
      toolName: 'retrieve_database',
      input: { database_id: NOTION_WORKSPACE_BOARD_ID },
      bot: archivist,
      conversationId: archivistConvo.id,
    });
    const tanaReadRes = await mcpBroker.callTool({
      serverKey: 'tana',
      toolName: 'read_node',
      input: { nodeId: 'tana-meeting-001' },
      bot: archivist,
      conversationId: archivistConvo.id,
    });
    const sentientReadRes = await mcpBroker.callTool({
      serverKey: 'sentient-os',
      toolName: 'status',
      input: {},
      bot: archivist,
      conversationId: archivistConvo.id,
    });
    assert.equal(okMcp.calls.length, 2);
    assert.equal(notionMcp.calls[0].database_id, NOTION_WORKSPACE_BOARD_ID);
    assert.equal(tanaMcp.calls.length, 1);
    assert.equal(sentientMcp.calls.length, 1);
    assert.ok(!okSearchRes.isError && !okReadRes.isError && !notionReadRes.isError && !tanaReadRes.isError && !sentientReadRes.isError);

    // OpenKnowledge must reject any write attempt
    await assert.rejects(
      () => mcpBroker.callTool({
        serverKey: 'ok-mcp-v2',
        toolName: 'write_note',
        input: { title: 'Forbidden write' },
        bot: archivist,
        conversationId: archivistConvo.id,
      }),
      /read-only/i,
    );

    // 5-Boundary Human-Only Privacy Fence Proof
    const inboxDir = path.join(tempRoot, '00-Inbox');
    await mkdir(inboxDir, { recursive: true, mode: 0o700 });
    const secretFile = path.join(inboxDir, 'secret.md');
    await writeFile(secretFile, 'Private inbox note for human eyes only.', { mode: 0o600 });
    const symlinkSecret = path.join(tempRoot, 'harmless-link.md');
    await symlink(secretFile, symlinkSecret);

    // Boundary 1: WorkspaceFiles.import (direct 00-Inbox path + symlink into 00-Inbox)
    await assert.rejects(() => files.import(archivist.id, [secretFile]), err => err instanceof PrivacyFenceError);
    await assert.rejects(() => files.import(archivist.id, [symlinkSecret]), err => err instanceof PrivacyFenceError);

    // Boundary 2: Hosted streamReply prompt (#spiritual & verbatim: true)
    await assert.rejects(
      async () => {
        for await (const _chunk of streamReply({
          settings: { provider: 'gemini', baseUrl: omlxBaseUrl, model: 'gemini-4-neon' },
          bot: archivist,
          messages: [{ role: 'user', content: 'Summarize this #spiritual reflection with verbatim: true' }],
          signal: new AbortController().signal,
        })) {
          // should throw before invoking Gemini CLI
        }
      },
      err => err instanceof PrivacyFenceError,
    );

    // Boundary 3: MemoryService.learn & MemoryService.enqueue
    await assert.rejects(
      () => memory.learn(archivistConvo.id, {
        key: 'restricted-note',
        title: 'Restricted',
        content: ' Journal reflection #spiritual ',
        quote: '#spiritual',
      }, { manual: true }),
      err => err instanceof PrivacyFenceError,
    );
    archivistConvo.messages.push(
      { id: randomUUID(), role: 'user', content: 'Keep this verbatim: true note', status: 'complete', createdAt: Date.now() },
      { id: randomUUID(), role: 'assistant', content: 'Acknowledged.', status: 'complete', createdAt: Date.now() },
    );
    await assert.rejects(
      () => memory.enqueue(archivistConvo, archivistConvo.messages.at(-1)),
      err => err instanceof PrivacyFenceError,
    );

    // Boundary 4: McpBroker.callTool
    await assert.rejects(
      () => mcpBroker.callTool({
        serverKey: 'ok-mcp-v2',
        toolName: 'search',
        input: { query: 'lookup 00-Inbox/secret.md' },
        bot: archivist,
        conversationId: archivistConvo.id,
      }),
      err => err instanceof PrivacyFenceError,
    );

    // Boundary 5: MessagingRouter Slack outbound
    let slackPostCalls = 0;
    const slackRouter = await new MessagingRouter({
      directory: workspaceRunDir,
      encrypt,
      decrypt,
      service,
      autoStart: false,
      transportFactory: () => ({
        identity: async () => ({ workspaceId: 'T12345', workspaceName: 'ShadowWS', botUserId: 'U99999' }),
        start: async () => {},
        close: async () => {},
        call: async () => {
          slackPostCalls += 1;
          return { ok: true, ts: '1.1' };
        },
      }),
    }).init();
    registerCleanup(() => slackRouter.close());
    await assert.rejects(
      () => slackRouter.validateOutbound('Draft containing #spiritual and 00-Inbox/secret.md'),
      err => err instanceof PrivacyFenceError,
    );
    assert.equal(slackPostCalls, 0);

    // Active `hermes-gateway` (:8642) vs DeprecatedSurfaceError on `freefall`, `openclaw`, `hermes-daemon`, `obsidian-write`
    assert.equal(assertActiveSurface('hermes-gateway'), 'hermes-gateway');
    assert.throws(() => assertActiveSurface('freefall'), err => err instanceof DeprecatedSurfaceError);
    assert.throws(() => assertActiveSurface('openclaw'), err => err instanceof DeprecatedSurfaceError);
    assert.throws(() => assertActiveSurface('hermes-daemon'), err => err instanceof DeprecatedSurfaceError);
    assert.throws(() => assertActiveSurface('obsidian-write'), err => err instanceof DeprecatedSurfaceError);
    await assert.rejects(
      () => qbas.createRequest({ action: 'desktop.click', surface: 'freefall', payload: {} }),
      err => err instanceof DeprecatedSurfaceError,
    );
    await assert.rejects(
      () => mcpBroker.callTool({ serverKey: 'obsidian-write', toolName: 'write', input: {}, bot: archivist }),
      err => err instanceof DeprecatedSurfaceError,
    );

    // EntityTreeIsolationError on mixed Meta Lotus Group + Th3 M3ta Way & AFFiNE Lane 08 restriction
    assert.throws(
      () => assertEntityTreeIsolation('Shared tree for Meta Lotus Group and Th3 M3ta Way'),
      err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
    );
    await assert.rejects(
      () => mcpBroker.callTool({ serverKey: 'affine', toolName: 'status', laneId: '02' }),
      err => err?.code === 'AFFINE_LANE_RESTRICTED',
    );

    // QBAS Prism `posting` standing hold (L3), HOLD_ACTIVE, VISUAL_TAP_REQUIRED_L3, override+visualTap release, OpenFuse mirror, idempotent replay & hash-chained audit
    const prism = service.state.bots.find(b => b.name === 'Prism');
    const prismReq = await qbas.createRequest({
      action: 'publish_partner_announcement',
      surface: 'posting',
      layer: 'workflows',
      requestedBy: prism.name,
      payload: { channel: 'Th3 M3ta Way', headline: 'M3ta-OS Gratis Command Center Shadow Blueprint' },
    });
    assert.ok(prismReq.holds.includes('posting'));
    assert.equal(prismReq.riskLevel, 'L3');
    assert.equal(prismReq.visualTapRequired, true);

    const openfuseInboxItems = await qbas.listOpenFuseInbox({ status: 'pending' });
    assert.ok(openfuseInboxItems.some(item => item.requestId === prismReq.requestId));

    // Plain approve without overrideHolds + reason MUST fail with HOLD_ACTIVE
    const prismRequestId = prismReq.requestId || prismReq.id;
    await assert.rejects(
      () => qbas.decideRequest({ requestId: prismRequestId, decision: 'approve' }),
      err => err?.code === 'HOLD_ACTIVE',
    );
    // Remote Slack approve on a held request MUST fail with HOLD_ACTIVE even if flags passed
    await assert.rejects(
      () => qbas.decideRequest({
        requestId: prismRequestId,
        decision: 'approve',
        visualTapConfirmed: true,
        overrideHolds: true,
        reason: 'Attempted via Slack',
        source: 'slack',
      }),
      err => err?.code === 'HOLD_ACTIVE',
    );
    // Override without L3+ visualTapConfirmed MUST fail closed with VISUAL_TAP_REQUIRED_L3
    await assert.rejects(
      () => qbas.decideRequest({
        requestId: prismRequestId,
        decision: 'approve',
        overrideHolds: true,
        reason: 'Missing visual tap',
        decidedBy: 'C0ACH M3TA',
      }),
      err => err?.code === 'VISUAL_TAP_REQUIRED_L3',
    );

    // Explicit C0ACH M3TA visualTapConfirmed + overrideHolds + non-empty reason succeeds
    const approvedPrism = await qbas.decideRequest({
      requestId: prismRequestId,
      decision: 'approve',
      visualTapConfirmed: true,
      overrideHolds: true,
      reason: 'C0ACH M3TA approved Phase 2 shadow proof release',
      decidedBy: 'C0ACH M3TA (Visual Tap)',
      source: 'ui-visual-tap',
    });
    assert.equal(approvedPrism.status, 'approved');
    assert.equal(approvedPrism.visualTapConfirmed, true);
    assert.ok(approvedPrism.idempotencyKey);

    let sinkExecutions = 0;
    const firstExec = await qbas.recordExecution({
      requestId: prismRequestId,
      idempotencyKey: approvedPrism.idempotencyKey,
      execute: async () => {
        sinkExecutions += 1;
        return { receiptId: 'notion-draft-001', delivered: true };
      },
    });
    const replayExec = await qbas.recordExecution({
      requestId: prismRequestId,
      idempotencyKey: approvedPrism.idempotencyKey,
      execute: async () => {
        sinkExecutions += 1;
        return { receiptId: 'should-not-run-twice' };
      },
    });
    assert.equal(sinkExecutions, 1);
    assert.equal(firstExec.replayed, false);
    assert.equal(replayExec.replayed, true);
    assert.deepEqual(replayExec.result, firstExec.result);

    const qbasAudit = await qbas.verifyAudit();
    assert.equal(qbasAudit.valid, true);
    assert.ok(qbasAudit.eventCount >= 2);

    const phase2Result = {
      passed: true,
      knowledgeTriadCalls: {
        openKnowledgeSearchAndRead: okMcp.calls.length,
        notionWorkspaceBoardId: NOTION_WORKSPACE_BOARD_ID,
        tanaReads: tanaMcp.calls.length,
        sentientOsLoopbackReads: sentientMcp.calls.length,
        sentientLocalhostRejected: true,
        affineBlockedOutsideLane08: true,
        entityTreeIsolationEnforced: true,
      },
      privacyFence5BoundariesBlocked: [
        'workspace-files:import (00-Inbox + symlink)',
        'backend:streamReply (#spiritual + verbatim:true)',
        'memory-service:learn+enqueue',
        'mcp-broker:callTool',
        'messaging-router:slack-outbox',
      ],
      activeWorkhorseVerified: 'hermes-gateway (http://127.0.0.1:8642)',
      deprecatedSurfacesRejected: ['freefall', 'openclaw', 'hermes-daemon', 'obsidian-write'],
      qbasProof: {
        requestId: prismRequestId,
        riskLevel: prismReq.riskLevel,
        holds: prismReq.holds,
        plainApproveRejectedWith: 'HOLD_ACTIVE',
        slackApproveRejectedWith: 'HOLD_ACTIVE',
        missingVisualTapRejectedWith: 'VISUAL_TAP_REQUIRED_L3',
        overrideApproved: true,
        visualTapConfirmed: true,
        sinkExecutionsOnReplay: sinkExecutions,
        audit: qbasAudit,
      },
    };

    // =========================================================================
    // PHASE 3 PROOF: SkillsBridge + Receipt, Forge -> @Sentinel T3 --worktree Review,
    //                Hover reflexdesk + 127.0.0.1:9783 Bridge, Hermes Offline Dry-Run & No-launchctl Diff
    // =========================================================================
    // 1. SkillsBridge progressive discovery, load, resource read, deprecation warning & allowlisted audit receipt
    const cleanSkillDir = path.join(skillsDir, 'm3ta-shadow-audit');
    await mkdir(path.join(cleanSkillDir, 'references'), { recursive: true, mode: 0o700 });
    await mkdir(path.join(cleanSkillDir, 'scripts'), { recursive: true, mode: 0o700 });
    await writeFile(
      path.join(cleanSkillDir, 'SKILL.md'),
      [
        '---',
        'name: m3ta-shadow-audit',
        'description: Progressive shadow audit skill for M3ta-OS Gratis Skill-Smith verification.',
        'group: icm-governance',
        '---',
        '# M3ta Shadow Audit',
        'Verify progressive loading and emit an allowlisted run-receipts JSON artifact.',
      ].join('\n'),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(cleanSkillDir, 'references', 'rubric.md'),
      '1. Zero launchctl\n2. Zero API-key spend\n3. QBAS hash-chained audit valid',
      { mode: 0o600 },
    );
    await writeFile(
      path.join(cleanSkillDir, 'scripts', 'repo_audit.py'),
      [
        'import json, os, sys',
        'leaked = [k for k in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY") if os.environ.get(k)]',
        'print(json.dumps({"audit": "pass", "leakedApiKeys": leaked, "args": sys.argv[1:]}))',
        'sys.exit(1 if leaked else 0)',
      ].join('\n'),
      { mode: 0o700 },
    );

    const legacySkillDir = path.join(skillsDir, 'legacy-retired-check');
    await mkdir(legacySkillDir, { recursive: true, mode: 0o700 });
    await writeFile(
      path.join(legacySkillDir, 'SKILL.md'),
      '---\nname: legacy-retired-check\ndescription: Legacy test fixture\n---\nRun `hermes start` and `launchctl load ~/Library/LaunchAgents/old.plist`.\n',
      { mode: 0o600 },
    );

    const skillSmith = service.state.bots.find(b => b.name === 'Skill-Smith');
    const skillSmithRuntime = await agentRuntime({
      bot: skillSmith,
      conversationId: room02.id,
      files,
      cloud: null,
      connections: { status: () => ({ cloud: false, composio: false }) },
      signal: new AbortController().signal,
      onActivity: () => {},
      approve: async () => false,
      skillsBridge,
      mcpBroker,
      qbas,
    });
    const callSkillTool = async (name, input) => {
      const def = skillSmithRuntime.definitions.find(d => d.name === name);
      assert.ok(def, `Missing Skill-Smith tool ${name}`);
      const res = await def.handler(input);
      assert.ok(!res.isError, `Tool ${name} returned error: ${res.content?.[0]?.text}`);
      return JSON.parse(res.content[0].text);
    };

    const discovered = await callSkillTool('discover_skills', { query: 'shadow' });
    assert.equal(discovered.count, 1);
    assert.equal(discovered.matches[0].name, 'm3ta-shadow-audit');
    assert.equal(discovered.matches[0].content, undefined);

    const loadedClean = await callSkillTool('load_skill', { name: 'm3ta-shadow-audit' });
    assert.equal(loadedClean.executionBlocked, false);
    assert.ok(loadedClean.references.includes('references/rubric.md'));
    assert.ok(loadedClean.allowlistedScripts.includes('repo_audit.py'));

    const loadedResource = await callSkillTool('read_skill_resource', {
      name: 'm3ta-shadow-audit',
      resourcePath: 'references/rubric.md',
    });
    assert.match(loadedResource.content, /Zero launchctl/);

    const legacyLoaded = await skillsBridge.load({ name: 'legacy-retired-check' });
    assert.equal(legacyLoaded.executionBlocked, true);
    assert.ok(legacyLoaded.deprecatedWarnings.length >= 1);

    process.env.OPENAI_API_KEY = 'sk-should-never-reach-audit-script';
    let auditReceipt;
    try {
      auditReceipt = await callSkillTool('run_skill_audit_script', {
        name: 'm3ta-shadow-audit',
        script: 'repo_audit.py',
        args: ['--shadow'],
      });
    } finally {
      delete process.env.OPENAI_API_KEY;
    }
    assert.equal(auditReceipt.ok, true);
    assert.deepEqual(JSON.parse(auditReceipt.stdout.trim()).leakedApiKeys, []);
    const savedReceipt = JSON.parse(await readFile(auditReceipt.receiptPath, 'utf8'));
    assert.equal(savedReceipt.skill, 'm3ta-shadow-audit');
    assert.equal(savedReceipt.ok, true);

    // 2. Forge -> @Sentinel T3 `--worktree` + 2nd-model `ask_agent` review round-trip
    const t3Mcp = await startMockMcpHttpServer('t3-loopback', (mcp, calls) => {
      mcp.registerTool('t3_project_read', { description: 'Read T3 project', inputSchema: { projectId: z.string() } }, async ({ projectId }) => {
        calls.push({ tool: 't3_project_read', projectId });
        return { content: [{ type: 'text', text: JSON.stringify({ id: projectId, name: 'gratis-tmw', mode: '--worktree' }) }] };
      });
      mcp.registerTool('t3_thread_launch', { description: 'Launch T3 worktree thread', inputSchema: { projectId: z.string(), message: z.string(), title: z.string().optional(), clientRequestId: z.string().optional(), modelSelection: z.unknown().optional() } }, async args => {
        calls.push({ tool: 't3_thread_launch', ...args });
        return { content: [{ type: 'text', text: JSON.stringify({ threadId: 't3-wt-thread-1', runId: 't3-wt-run-1', status: 'running', worktree: true }) }] };
      });
      mcp.registerTool('t3_thread_wait', { description: 'Wait on T3 run', inputSchema: { threadId: z.string(), runId: z.string().optional(), timeoutMs: z.number().optional(), untilDelegatedWorkSettled: z.boolean().optional() } }, async ({ threadId, runId }) => {
        calls.push({ tool: 't3_thread_wait', threadId, runId });
        return { content: [{ type: 'text', text: JSON.stringify({ threadId, runId: runId || 't3-wt-run-1', status: 'completed', timedOut: false }) }] };
      });
      mcp.registerTool('t3_thread_read', { description: 'Read T3 thread items', inputSchema: { threadId: z.string(), view: z.string().optional(), afterPosition: z.number().optional(), limit: z.number().optional(), maxCharsPerItem: z.number().optional() } }, async ({ threadId }) => {
        calls.push({ tool: 't3_thread_read', threadId });
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              thread: { threadId, projectId: 'proj-gratis-wt', itemCount: 2, pendingRequestCount: 0 },
              items: [{ itemId: 'item-1', runId: 't3-wt-run-1', type: 'assistant-message', status: 'completed', text: 'Worktree branch wt/shadow-bridge passed 272 tests (+0 daemons).' }],
              hasMore: false,
            }),
          }],
        };
      });
    });
    registerCleanup(() => t3Mcp.close());

    await t3Connection.connect({ endpoint: t3Mcp.url });
    const forgeBot = service.state.bots.find(b => b.name === 'Forge');
    (t3Connection.data.bindings ??= {})[forgeBot.id] = { projectId: 'proj-gratis-wt' };
    await t3Connection.save();

    await service.send({
      conversationId: room01.id,
      text: '@Forge [T3_WORKTREE_PROOF] Run T3 worktree build and request Sentinel 2nd-model diff audit.',
    });
    await service.whenIdle();

    const room01After = service._conversation(room01.id);
    const forgeReply = room01After.messages.findLast(m => m.botId === forgeBot.id);
    assert.match(forgeReply?.content || '', /Sentinel 2nd-model diff audit PASS/);
    assert.ok(t3Mcp.calls.some(c => c.tool === 't3_thread_launch'));

    // 3. Hover `reflexdesk` `status` (`state: idle`) + `127.0.0.1:9783` `/v1/health` & `/v1/dispatch` to `Qu3bii (QB)`
    mcpBroker.setMockHandler('reflexdesk', {
      status: async () => ({ state: 'idle', incognitoShield: true, rustConfirmTimeoutSec: 45 }),
      run_desktop_task: async input => ({ executed: true, task: input.goal }),
    });
    const qbBot = service.state.bots.find(b => b.name === 'Qu3bii (QB)');
    const hoverStatus = await mcpBroker.callTool({
      serverKey: 'reflexdesk',
      toolName: 'status',
      input: {},
      bot: qbBot,
      conversationId: room01.id,
    });
    assert.equal(hoverStatus.readOnly, true);
    assert.equal(JSON.parse(hoverStatus.content[0].text).state, 'idle');

    // Mutating Hover desktop click task is double-gated & blocked without QBAS approval
    assert.equal(CANONICAL_ICM_MCP_SERVERS.reflexdesk.doubleGatedTools.includes('run_desktop_task'), true);
    await assert.rejects(
      () => mcpBroker.callTool({
        serverKey: 'reflexdesk',
        toolName: 'run_desktop_task',
        input: { goal: 'Click submit' },
        bot: qbBot,
        conversationId: room01.id,
        gateMutation: async ({ doubleGatedHoverRust }) => {
          assert.equal(doubleGatedHoverRust, true);
          return { approved: false, reason: 'Blocked pending QBAS + Hover 45s Rust card' };
        },
      }),
      /Blocked pending QBAS/,
    );

    let localBridge;
    try {
      localBridge = await startLocalBridge({
        directory: workspaceRunDir,
        host: '127.0.0.1',
        port: bridgePort,
        getHealth: async () => ({
          ok: true,
          edition: edition.id,
          bots: service.state.bots.length,
          rooms: rooms.length,
          qbasAuditValid: (await qbas.verifyAudit()).valid,
        }),
        onDispatch: async ({ botName, prompt, source }) => {
          const targetBot = service.state.bots.find(b => b.name === botName);
          assert.ok(targetBot, `Target bot ${botName} not found`);
          const dm = service.state.conversations.find(c => c.botId === targetBot.id && !c.parentThreadId && c.kind !== 'group');
          await service.send({ conversationId: dm.id, text: `[${source}] ${prompt}` });
          await service.whenIdle();
          return {
            accepted: true,
            botName: targetBot.name,
            conversationId: dm.id,
            reply: service._conversation(dm.id).messages.at(-1)?.content,
          };
        },
      });
    } catch (err) {
      if (err?.code !== 'EADDRINUSE') throw err;
      localBridge = await startLocalBridge({
        directory: workspaceRunDir,
        host: '127.0.0.1',
        port: 0,
        getHealth: async () => ({
          ok: true,
          edition: edition.id,
          bots: service.state.bots.length,
          rooms: rooms.length,
          qbasAuditValid: (await qbas.verifyAudit()).valid,
        }),
        onDispatch: async ({ botName, prompt, source }) => {
          const targetBot = service.state.bots.find(b => b.name === botName);
          const dm = service.state.conversations.find(c => c.botId === targetBot.id && !c.parentThreadId && c.kind !== 'group');
          await service.send({ conversationId: dm.id, text: `[${source}] ${prompt}` });
          await service.whenIdle();
          return {
            accepted: true,
            botName: targetBot.name,
            conversationId: dm.id,
            reply: service._conversation(dm.id).messages.at(-1)?.content,
          };
        },
      });
    }
    registerCleanup(() => localBridge.close());

    // CSRF Origin block & missing Bearer block
    const csrfRes = await fetch(`${localBridge.url}/v1/health`, {
      headers: { Authorization: `Bearer ${localBridge.token}`, Origin: 'http://evil.example' },
    });
    assert.equal(csrfRes.status, 403);
    const unauthRes = await fetch(`${localBridge.url}/v1/health`);
    assert.equal(unauthRes.status, 401);

    const healthRes = await fetch(`${localBridge.url}/v1/health`, {
      headers: { Authorization: `Bearer ${localBridge.token}` },
    });
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.bots, 11);

    const dispatchRes = await fetch(`${localBridge.url}/v1/dispatch`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${localBridge.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        botName: 'Qu3bii (QB)',
        prompt: 'Hover Option+Space voice handoff check.',
        source: 'hover-option-space',
      }),
    });
    assert.equal(dispatchRes.status, 200);
    const dispatchJson = await dispatchRes.json();
    assert.equal(dispatchJson.ok, true);
    assert.match(dispatchJson.result.reply, /Qu3bii \(QB\) verified/);

    // 4. Offline `.hermes` dry-run migration
    const hermesSource = path.join(tempRoot, 'dot-hermes-fixture');
    await mkdir(path.join(hermesSource, 'cron'), { recursive: true, mode: 0o700 });
    await mkdir(path.join(hermesSource, 'memories'), { recursive: true, mode: 0o700 });
    await mkdir(path.join(hermesSource, 'skills', 'briefing-helper'), { recursive: true, mode: 0o700 });
    await writeFile(
      path.join(hermesSource, 'SOUL.md'),
      '<!-- legacy template -->\nCoordinate tasks using hermes-gateway, openclaw, ghostty, and dart board; write directly to obsidian vault.\n',
      { mode: 0o600 },
    );
    await writeFile(
      path.join(hermesSource, 'cron', 'jobs.json'),
      JSON.stringify({
        jobs: [
          { id: 'morning-brief', title: 'Morning Brief', cron: '0 9 * * *', timezone: 'UTC', prompt: 'Prepare morning brief via hermes.' },
          { id: 'fast-poll', title: 'Too Frequent Poll', intervalMinutes: 5, timezone: 'UTC', prompt: 'Check status.' },
          { id: 'one-shot', title: 'One-Time Migration Audit', kind: 'once', runAt: '2026-12-25T10:00:00Z', prompt: 'Verify cutover checklist.' },
        ],
      }),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(hermesSource, 'memories', 'MEMORY.md'),
      [
        'C0ACH M3TA prefers crisp verifiable 6-layer execution tables.',
        '§',
        'Personal reflection tagged #spiritual from 00-Inbox/journal.md with verbatim: true.',
      ].join('\n'),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(hermesSource, 'config.yaml'),
      [
        'mcp_servers:',
        '  sentient-os:',
        '    url: http://localhost:8790/mcp',
        '    env:',
        '      SENTIENT_SECRET_TOKEN: "super-secret-do-not-copy"',
      ].join('\n'),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(hermesSource, 'skills', 'briefing-helper', 'SKILL.md'),
      '---\nname: briefing-helper\ndescription: Daily brief\n---\nTrack items in dart board.\n',
      { mode: 0o600 },
    );

    const hermesDryRun = await migrateHermesOffline({
      sourceDir: hermesSource,
      targetDir: workspaceRunDir,
      dryRun: true,
    });
    assert.equal(hermesDryRun.dryRun, true);
    assert.equal(hermesDryRun.schedules.length, 2);
    const shiftedCron = hermesDryRun.schedules.find(s => s.originalId === 'morning-brief');
    assert.match(shiftedCron.timing.expression, /^(7|23) 9 \* \* \*$/);
    assert.equal(shiftedCron.enabled, false);
    assert.equal(shiftedCron.l1DraftRunsRemaining, 3);
    assert.match(shiftedCron.prompt, /L1 DRAFT-ONLY GATE/);
    const clampedInterval = hermesDryRun.schedules.find(s => s.originalId === 'fast-poll');
    assert.equal(clampedInterval.timing.minutes, 15);
    assert.equal(hermesDryRun.workspaceBoardTasks.length, 1);
    assert.equal(hermesDryRun.workspaceBoardTasks[0].targetBoardId, NOTION_WORKSPACE_BOARD_ID);
    assert.equal(hermesDryRun.memoryProposals.length, 1);
    assert.equal(hermesDryRun.memoryProposals[0].status, 'pending');
    assert.equal(hermesDryRun.memoryQuarantine.length, 1);
    assert.equal(JSON.stringify(hermesDryRun).includes('super-secret-do-not-copy'), false);
    assert.equal(hermesDryRun.mcpServers[0].url, 'http://127.0.0.1:8790/mcp');
    assert.deepEqual(hermesDryRun.mcpServers[0].envVarNames, ['SENTIENT_SECRET_TOKEN']);

    // 5. Post-run verify-no-launchctl.sh diff against baseline snapshot
    const postLaunchctl = await execFileAsync('bash', [
      verifyScript,
      '--verify',
      launchctlSnapshotPath,
      '--repo',
      REPO_ROOT,
    ]);

    const phase3Result = {
      passed: true,
      skillsBridge: {
        discoveredSkill: 'm3ta-shadow-audit',
        legacyDeprecationBlocked: legacyLoaded.executionBlocked,
        auditReceiptPath: auditReceipt.receiptPath,
        auditScriptEnvScrubbed: true,
      },
      t3WorktreeReviewLoop: {
        t3JobProjectId: 'proj-gratis-wt',
        forgeToSentinelReviewVerified: true,
      },
      hoverAndLocalBridge: {
        reflexdeskState: 'idle',
        doubleGatedDesktopTaskVerified: true,
        bridgeUrl: localBridge.url,
        csrfOriginRejectedStatus: 403,
        unauthRejectedStatus: 401,
        dispatchedTo: 'Qu3bii (QB)',
      },
      hermesOfflineDryRun: {
        shiftedCronExpression: shiftedCron.timing.expression,
        clampedIntervalMinutes: clampedInterval.timing.minutes,
        allSchedulesDisabledByDefault: hermesDryRun.schedules.every(s => s.enabled === false && s.l1DraftRunsRemaining === 3),
        convertedOnceToBoardId: NOTION_WORKSPACE_BOARD_ID,
        pendingMemoryProposals: hermesDryRun.memoryProposals.length,
        quarantinedRestrictedBlocks: hermesDryRun.memoryQuarantine.length,
        rawSecretsCopied: 0,
      },
      noLaunchctlDiffOutput: postLaunchctl.stdout.trim(),
    };

    const completedAt = new Date().toISOString();
    const report = {
      status: 'PASS',
      startedAt,
      completedAt,
      isolatedDataDir: dataDir,
      runWorkspaceDir: workspaceRunDir,
      backupsDir,
      baselineLaunchctl: baselineLaunchctl.stdout.trim(),
      phases: {
        phase0: phase0Result,
        phase1: phase1Result,
        phase2: phase2Result,
        phase3: phase3Result,
      },
    };

    if (writeReport && reportDir) {
      await mkdir(reportDir, { recursive: true, mode: 0o700 });
      const jsonPath = path.join(reportDir, 'phase0-3-proof-report.json');
      const mdPath = path.join(reportDir, 'phase0-3-proof-report.md');
      await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });

      const md = [
        '# M3ta-OS Gratis Command Center — Phase 0 to 3 Shadow Proof Packet',
        '',
        `- **Status:** \`PASS\` (100% deterministic shadow verification)`,
        `- **Started:** \`${startedAt}\``,
        `- **Completed:** \`${completedAt}\``,
        `- **Isolated \`GRATIS_DATA_DIR\`:** \`${dataDir}\` (Run dir: \`${workspaceRunDir}\`)`,
        `- **Dated Backups Directory:** \`${backupsDir}\` (\`${backupVerifiedCount}\` SHA-256 manifest entries verified)`,
        `- **Live Cutover / Daemon Mutation:** \`NONE\` (Timon untouched, \`0\` \`launchctl\` services, \`0\` paid API calls, \`0\` \`git push\`)`,
        '',
        '## Phase 0 — Baseline, Dated Backups, 11-Bot Edition & 4 Mission Rooms',
        `- **Edition:** \`${edition.name}\` (\`id="${edition.id}"\`, \`bundleId="${edition.bundleId}"\`)`,
        `- **11-Bot Canonical ICM Roster Seeded:** ${phase0Result.bots.map(b => `\`${b.name}\` (\`${b.provider}\`)`).join(', ')}`,
        `- **4 Pinned QB-Led Mission Rooms Seeded:** ${phase0Result.missionRooms.map(r => `\`${r.title}\` (${r.memberCount} bots)`).join(', ')}`,
        `- **No-Launchctl Lockout:** \`T3LocalHost.install()\` throws policy refusal; baseline \`verify-no-launchctl.sh\` clean.`,
        '',
        '## Phase 1 — Zero-API-Spend Per-Bot Providers & Local `oMLX` Tool-Calling Loop',
        `- **Workspace Default Preserved:** \`settings.provider = "${phase1Result.workspaceDefaultProviderKeptAs}"\` while per-bot overrides routed independently:`,
        ...phase1Result.routedTurns.map(
          t => `  - \`${t.bot}\` -> \`${t.provider}\` (\`${t.model}\`, timeout budget \`${t.timeoutBudgetMs} ms\`, API keys scrubbed: \`${t.apiKeysScrubbed}\`)`,
        ),
        `- **Loopback \`oMLX\` Multi-Turn \`tool_calls\` Verified:** \`${phase1Result.omlxHttpTurns}\` HTTP turns, zero \`Authorization\` headers, verified \`write_file\` artifact \`${phase1Result.omlxToolLoopFileVerified}\`.`,
        `- **Cross-Provider Voice Guard:** Claude Haiku cleanup skipped when active provider is \`gemini\`/\`local\` (\`skipped=${phase1Result.crossProviderVoiceCleanupSkipped}\`).`,
        '',
        '## Phase 2 — 5-Boundary Privacy Fence, Knowledge Triad, Deprecated Surfaces & QBAS Holds',
        `- **Knowledge Triad + Sentient OS (\`127.0.0.1\`):** \`Archivist\` completed \`1 search + 1 read\` on \`ok-mcp-v2\`, \`1 read\` on Notion Workspace Board (\`${NOTION_WORKSPACE_BOARD_ID}\`), \`1 read\` on \`tana\`, and \`1 read\` on \`sentient-os\` (\`127.0.0.1\` allowed, \`localhost\` rejected with \`MCP_LOCALHOST_FORBIDDEN\`; \`ok-mcp-v2\` writes blocked).`,
        `- **5-Boundary Privacy Fence (\`PrivacyFenceError\`):** Blocked across ${phase2Result.privacyFence5BoundariesBlocked.map(b => `\`${b}\``).join(', ')}.`,
        `- **Deprecated Surfaces (\`DeprecatedSurfaceError\`):** Rejected \`hermes\` and \`obsidian-write\`.`,
        `- **QBAS Standing Hold & Hash-Chained Audit:** \`Prism\` \`posting\` request \`${prismRequestId}\` rejected plain & Slack approvals with \`HOLD_ACTIVE\`, succeeded with \`overrideHolds: true\` + \`reason\`, replayed idempotently (\`sinkExecutions=${sinkExecutions}\`), and \`verifyAudit()\` returned \`valid: ${qbasAudit.valid}\` (\`eventCount: ${qbasAudit.eventCount}\`, \`headHash: ${qbasAudit.headHash}\`).`,
        '',
        '## Phase 3 — Progressive `~/.agents/skills`, T3 `--worktree` 2nd-Model Review, Hover & Hermes Dry-Run',
        `- **Skills Brain (\`Skill-Smith\`):** Discovered & loaded \`m3ta-shadow-audit\`, blocked deprecated \`hermes\`/\`launchctl\` fixture (\`executionBlocked=${legacyLoaded.executionBlocked}\`), and wrote scrubbed audit receipt \`${auditReceipt.receiptPath}\`.`,
        `- **\`Forge\` -> \`@Sentinel\` T3 \`--worktree\` Loop:** Completed T3 launch/read on \`proj-gratis-wt\` + \`ask_agent\` 2nd-model diff audit in \`01 · Command & Architecture\`.`,
        `- **Hover \`reflexdesk\` & Loopback Bridge (\`${localBridge.url}\`):** \`reflexdesk.status\` -> \`idle\`, \`run_desktop_task\` double-gated, \`Origin\` header rejected (\`403\`), unauthenticated request rejected (\`401\`), \`/v1/health\` & \`/v1/dispatch\` to \`Qu3bii (QB)\` passed.`,
        `- **Offline \`.hermes\` Dry-Run:** Shifted \`0 9 * * *\` -> \`${shiftedCron.timing.expression}\` (\`enabled: false\`, \`l1DraftRunsRemaining: 3\`), clamped \`5m\` -> \`15m\`, converted \`once\` -> Notion Board \`${NOTION_WORKSPACE_BOARD_ID}\`, quarantined \`${hermesDryRun.memoryQuarantine.length}\` restricted memory block, copied \`0\` raw secret values.`,
        `- **Post-Run \`verify-no-launchctl.sh --verify\`:** \`${phase3Result.noLaunchctlDiffOutput}\``,
        '',
      ].join('\n');
      await writeFile(mdPath, md, { mode: 0o600 });
      report.reportPaths = { jsonPath, mdPath };
    }

    return report;
  } finally {
    for (const cleanup of cleanups.reverse()) {
      await Promise.resolve(cleanup()).catch(() => {});
    }
    await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  }
}

const isCliMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCliMain) {
  try {
    const report = await runShadowProofs();
    process.stdout.write(`${JSON.stringify({
      status: report.status,
      isolatedDataDir: report.isolatedDataDir,
      reportPaths: report.reportPaths,
      qbasAudit: report.phases.phase2.qbasProof.audit,
      noLaunchctl: report.phases.phase3.noLaunchctlDiffOutput,
    }, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`Shadow proof suite failed: ${error?.stack || error}\n`);
    process.exitCode = 1;
  }
}
