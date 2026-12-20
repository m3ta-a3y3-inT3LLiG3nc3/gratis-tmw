import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

import { agentRuntime } from '../src/agent-tools.mjs';
import { localReply, resolveBotSettings, streamReply } from '../src/backend.mjs';
import { ChatService } from '../src/chat-service.mjs';
import { McpBroker } from '../src/mcp-broker.mjs';
import { QbasBridge } from '../src/qbas-bridge.mjs';
import { WorkspaceFiles } from '../src/workspace-files.mjs';
import { runShadowProofs } from '../scripts/run-shadow-proofs.mjs';

test('Phase 0 to 3 end-to-end M3ta-OS Gratis Command Center shadow proofs pass 100%', async t => {
  const isolatedDir = await mkdtemp(join(tmpdir(), 'gratis-phase0-3-shadow-'));
  t.after(() => rm(isolatedDir, { recursive: true, force: true }));

  const report = await runShadowProofs({
    dataDir: isolatedDir,
    writeReport: false,
    bridgePort: 0,
  });

  assert.equal(report.status, 'PASS');
  assert.equal(report.phases.phase0.botCount, 11);
  assert.equal(report.phases.phase0.missionRooms.length, 4);
  assert.equal(report.phases.phase1.workspaceDefaultProviderKeptAs, 'demo');
  assert.ok(report.phases.phase1.omlxHttpTurns >= 4);
  assert.equal(report.phases.phase2.qbasProof.audit.valid, true);
  assert.equal(report.phases.phase3.t3WorktreeReviewLoop.forgeToSentinelReviewVerified, true);
  assert.equal(report.phases.phase3.hoverAndLocalBridge.reflexdeskState, 'idle');
  assert.equal(report.phases.phase3.hermesOfflineDryRun.rawSecretsCopied, 0);
});

test('localReply supports JSON tool_calls, custom timeoutMs, and per-bot resolveBotSettings fallback', async t => {
  let calls = 0;
  const server = createServer(async (req, res) => {
    calls += 1;
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (calls === 1) {
      assert.equal(body.model, 'qwen4-abliterated');
      assert.equal(body.tools[0].function.name, 'sum_numbers');
      res.end(JSON.stringify({
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'call_json_1',
              type: 'function',
              function: { name: 'sum_numbers', arguments: '{"a":19,"b":23}' },
            }],
          },
        }],
      }));
      return;
    }
    const toolMsg = body.messages.find(m => m.role === 'tool');
    assert.equal(toolMsg.tool_call_id, 'call_json_1');
    assert.equal(toolMsg.content, '42');
    res.end(JSON.stringify({
      choices: [{ message: { content: 'Computed sum is 42.' } }],
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const resolved = resolveBotSettings(
    { provider: 'demo', baseUrl: `http://127.0.0.1:${server.address().port}`, model: '' },
    { name: 'Ledger', provider: 'local', localModel: 'qwen4-abliterated' },
  );
  assert.equal(resolved.provider, 'local');
  assert.equal(resolved.model, 'qwen4-abliterated');

  let out = '';
  for await (const chunk of streamReply({
    settings: { provider: 'demo', baseUrl: `http://127.0.0.1:${server.address().port}`, model: '' },
    bot: { name: 'Ledger', instructions: 'Compute accurately.', provider: 'local', localModel: 'qwen4-abliterated' },
    messages: [{ role: 'user', content: 'Add 19 and 23' }],
    timeoutMs: 120_000,
    runtime: {
      definitions: [{
        name: 'sum_numbers',
        description: 'Add two numbers',
        schema: z.object({ a: z.number(), b: z.number() }),
        handler: async ({ a, b }) => ({ content: [{ type: 'text', text: String(a + b) }] }),
      }],
    },
    signal: new AbortController().signal,
  })) {
    out += chunk;
  }
  assert.equal(out, 'Computed sum is 42.');
  assert.equal(calls, 2);

  // Explicit short timeoutMs produces clear timeout error
  const slowServer = createServer((_req, _res) => {});
  await new Promise(resolve => slowServer.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    slowServer.closeAllConnections();
    return new Promise(resolve => slowServer.close(resolve));
  });
  await assert.rejects(
    async () => {
      for await (const _c of localReply({
        settings: { provider: 'local', baseUrl: `http://127.0.0.1:${slowServer.address().port}`, model: 'qwen4' },
        bot: { name: 'Ledger', instructions: '' },
        messages: [{ role: 'user', content: 'Ping' }],
        timeoutMs: 60,
        signal: new AbortController().signal,
      })) {
        // wait for timeout
      }
    },
    /timed out/,
  );
});

test('agentRuntime wires QbasBridge + ChatService.respondApproval overrideHolds for mutating local MCP calls', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'gratis-qbas-runtime-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const files = new WorkspaceFiles(dataDir);
  const qbas = new QbasBridge({ directory: dataDir, mode: 'shadow' });
  const mcpBroker = await new McpBroker({
    directory: dataDir,
    encrypt: s => Buffer.from(s),
    decrypt: b => b.toString(),
  }).init();
  t.after(() => mcpBroker.close());

  mcpBroker.setMockHandler('notion', {
    publish_post: async input => ({ publishedDraft: input.title }),
  });

  const service = new ChatService({
    dataDir,
    workspaceFiles: files,
    runtimeFactory: args => agentRuntime({
      ...args,
      files,
      cloud: null,
      connections: { status: () => ({ cloud: false, composio: false }) },
      mcpBroker,
      qbas,
    }),
    backend: async function* ({ runtime }) {
      const callMcp = runtime.definitions.find(d => d.name === 'call_local_mcp');
      const res = await callMcp.handler({
        serverKey: 'notion',
        toolName: 'publish_post',
        input: { title: 'Held post draft' },
      });
      yield res.isError ? `ERR:${res.content[0].text}` : `OK:${res.content[0].text}`;
    },
  });
  await service.init();
  t.after(() => service.close());

  const botId = service.state.activeBotId;
  await service.updateBot({
    id: botId,
    name: 'Prism',
    instructions: 'Prepare drafts under QBAS posting hold.',
    provider: 'claude',
    model: 'sonnet',
    allowedMcps: ['notion'],
  });
  const convoId = service.state.activeConversationId;
  const waitForApproval = async () => {
    const deadline = Date.now() + 5000;
    while (service.approvals.size === 0) {
      if (Date.now() > deadline) throw new Error('Timed out waiting for QBAS approval activity');
      await new Promise(r => setTimeout(r, 5));
    }
    return [...service.approvals.keys()][0];
  };

  // Attempt 1: Plain approve without overrideHolds fails closed with HOLD_ACTIVE
  await service.send({ conversationId: convoId, text: 'Publish held post' });
  const approvalId1 = await waitForApproval();
  await service.respondApproval({ id: approvalId1, allow: true });
  await service.whenIdle();
  assert.match(service._conversation(convoId).messages.at(-1).content, /ERR:.*hold/i);

  // Attempt 2: Approve WITH overrideHolds + reason (and visual tap in Gratis UI) succeeds and passes verifyAudit()
  await service.send({ conversationId: convoId, text: 'Publish held post with override' });
  const approvalId2 = await waitForApproval();
  await service.respondApproval({
    id: approvalId2,
    allow: true,
    overrideHolds: true,
    reason: 'C0ACH M3TA explicit override in test',
  });
  await service.whenIdle();
  assert.match(service._conversation(convoId).messages.at(-1).content, /OK:.*publishedDraft/);
  const approvedReqs = await qbas.listRequests({ status: 'approved' });
  assert.equal(approvedReqs.length, 1);
  assert.equal(approvedReqs[0].riskLevel, 'L3');
  assert.equal(approvedReqs[0].visualTapConfirmed, true);
  const openfuseItems = await qbas.listOpenFuseInbox({ status: 'approved' });
  assert.equal(openfuseItems.length, 1);
  assert.equal((await qbas.verifyAudit()).valid, true);
});
