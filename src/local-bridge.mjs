import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, open, rename, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import {
  detectScreenPromptInjection,
  parseInstantCommand,
} from './qbai-app-intelligence.mjs';
import {
  parseVisualPointingTags,
  renderHandDrawnInkSvg,
} from './qbai-ink-briefing.mjs';
import {
  buildWave2PresenceSnapshot,
  resolveCircleSelectSnap,
} from './qbai-presence-notch.mjs';
import {
  exportSharedToolRailSchemas,
} from './qbai-shared-rail-grader.mjs';
import {
  RetiredWillowTargetError,
  assertSupportedWillowTarget,
  exportWillowStylePack,
  formatWithWillowStyle,
  resolveWillowStyle,
} from './willow-styles.mjs';

export const LOCAL_BRIDGE_HOST = '127.0.0.1';
export const LOCAL_BRIDGE_DEFAULT_PORT = 9783;
export const LOCAL_BRIDGE_MAX_BODY_BYTES = 65_536;

async function writeTokenAtomically(directory, token) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const tokenPath = path.join(directory, 'bridge-token');
  const tmpPath = path.join(directory, `.bridge-token.${randomUUID()}.tmp`);
  let handle = null;
  try {
    handle = await open(tmpPath, 'wx', 0o600);
    await handle.writeFile(token, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(tmpPath, tokenPath);
    await chmod(tokenPath, 0o600);
    return tokenPath;
  } finally {
    await handle?.close().catch(() => {});
    await unlink(tmpPath).catch(() => {});
  }
}

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

async function readBoundedBody(req, maxBytes = LOCAL_BRIDGE_MAX_BODY_BYTES) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) {
    const err = new Error(`Request body exceeds ${maxBytes}-byte limit.`);
    err.code = 'PAYLOAD_TOO_LARGE';
    throw err;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      const err = new Error(`Request body exceeds ${maxBytes}-byte limit.`);
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function validateDispatchPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const err = new Error('Dispatch payload must be a JSON object.');
    err.code = 'INVALID_DISPATCH_PAYLOAD';
    throw err;
  }

  const {
    botName,
    conversationId,
    prompt,
    source,
    willowStyleId,
    willowTargetId,
    willowKind,
    selectedText,
  } = raw;

  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32_768) {
    const err = new Error('Dispatch requires a non-empty prompt string.');
    err.code = 'INVALID_DISPATCH_PAYLOAD';
    throw err;
  }

  if (typeof source !== 'string' || !source.trim() || source.length > 120) {
    const err = new Error('Dispatch requires a non-empty source identifier under 120 characters.');
    err.code = 'INVALID_DISPATCH_PAYLOAD';
    throw err;
  }

  let cleanBotName;
  if (botName !== undefined && botName !== null) {
    if (typeof botName !== 'string' || !botName.trim() || botName.length > 255) {
      const err = new Error('botName must be a non-empty string under 255 characters.');
      err.code = 'INVALID_DISPATCH_PAYLOAD';
      throw err;
    }
    cleanBotName = botName.trim();
  }

  let cleanConversationId;
  if (conversationId !== undefined && conversationId !== null) {
    if (typeof conversationId !== 'string' || !conversationId.trim() || conversationId.length > 255) {
      const err = new Error('conversationId must be a non-empty string under 255 characters.');
      err.code = 'INVALID_DISPATCH_PAYLOAD';
      throw err;
    }
    cleanConversationId = conversationId.trim();
  }

  if (!cleanBotName && !cleanConversationId) {
    const err = new Error('Dispatch requires at least botName or conversationId.');
    err.code = 'INVALID_DISPATCH_PAYLOAD';
    throw err;
  }

  let cleanWillowStyleId;
  if (willowStyleId !== undefined && willowStyleId !== null && String(willowStyleId).trim()) {
    cleanWillowStyleId = String(willowStyleId).trim();
    assertSupportedWillowTarget(cleanWillowStyleId);
    resolveWillowStyle({ styleId: cleanWillowStyleId });
  }

  let cleanWillowTargetId;
  if (willowTargetId !== undefined && willowTargetId !== null && String(willowTargetId).trim()) {
    cleanWillowTargetId = String(willowTargetId).trim();
    assertSupportedWillowTarget(cleanWillowTargetId);
    resolveWillowStyle({ targetId: cleanWillowTargetId });
  }

  let cleanWillowKind;
  if (willowKind !== undefined && willowKind !== null && String(willowKind).trim()) {
    cleanWillowKind = String(willowKind).trim().toLowerCase();
    if (!['auto', 'prompt', 'edit'].includes(cleanWillowKind)) {
      const err = new Error('willowKind must be "auto", "prompt", or "edit".');
      err.code = 'INVALID_DISPATCH_PAYLOAD';
      throw err;
    }
  }

  let cleanSelectedText;
  if (selectedText !== undefined && selectedText !== null) {
    if (typeof selectedText !== 'string' || selectedText.length > 32_768) {
      const err = new Error('selectedText must be a string under 32,768 characters.');
      err.code = 'INVALID_DISPATCH_PAYLOAD';
      throw err;
    }
    cleanSelectedText = selectedText;
  }

  return {
    ...(cleanBotName ? { botName: cleanBotName } : {}),
    ...(cleanConversationId ? { conversationId: cleanConversationId } : {}),
    prompt: prompt.trim(),
    source: source.trim(),
    ...(cleanWillowStyleId ? { willowStyleId: cleanWillowStyleId } : {}),
    ...(cleanWillowTargetId ? { willowTargetId: cleanWillowTargetId } : {}),
    ...(cleanWillowKind ? { willowKind: cleanWillowKind } : {}),
    ...(cleanSelectedText !== undefined ? { selectedText: cleanSelectedText } : {}),
  };
}

export async function startLocalBridge({
  directory,
  host = LOCAL_BRIDGE_HOST,
  port = LOCAL_BRIDGE_DEFAULT_PORT,
  getHealth = async () => ({}),
  onDispatch,
} = {}) {
  if (host !== LOCAL_BRIDGE_HOST) {
    const err = new Error(
      `Local bridge refuses non-loopback bind host "${String(host)}". Strictly 127.0.0.1 is required.`,
    );
    err.code = 'BRIDGE_NON_LOOPBACK_HOST';
    throw err;
  }

  if (typeof directory !== 'string' || !directory.trim()) {
    const err = new Error('startLocalBridge requires a data directory for bridge-token.');
    err.code = 'BRIDGE_DIRECTORY_REQUIRED';
    throw err;
  }

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    const err = new Error('Invalid local bridge port.');
    err.code = 'INVALID_BRIDGE_PORT';
    throw err;
  }

  const token = randomBytes(32).toString('hex');
  const expectedAuthHeader = Buffer.from(`Bearer ${token}`, 'utf8');
  const tokenPath = await writeTokenAtomically(directory, token);

  const server = createServer(async (req, res) => {
    // 1. Browser CSRF block: reject any request carrying an Origin header
    if (req.headers.origin !== undefined) {
      sendJson(res, 403, {
        ok: false,
        code: 'ORIGIN_FORBIDDEN',
        error: 'Browser Origin requests are rejected by the loopback bridge.',
      });
      return;
    }

    // 2. Constant-time Bearer token authentication
    const suppliedAuthHeader = Buffer.from(String(req.headers.authorization || ''), 'utf8');
    if (
      suppliedAuthHeader.length !== expectedAuthHeader.length
      || !timingSafeEqual(suppliedAuthHeader, expectedAuthHeader)
    ) {
      sendJson(res, 401, {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Missing or invalid Bearer token.',
      });
      return;
    }

    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', `http://${LOCAL_BRIDGE_HOST}`).pathname;
    } catch {
      sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Malformed request URL.' });
      return;
    }

    if (pathname === '/v1/health') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use GET /v1/health.' });
        return;
      }
      try {
        const snapshot = (typeof getHealth === 'function' ? await getHealth() : {}) || {};
        const address = server.address();
        sendJson(res, 200, {
          ok: true,
          service: 'qbai-local-bridge',
          consolePartner: 'http://127.0.0.1:9782',
          host: LOCAL_BRIDGE_HOST,
          port: typeof address === 'object' && address ? address.port : port,
          timestamp: new Date().toISOString(),
          ...snapshot,
        });
      } catch (error) {
        sendJson(res, 500, {
          ok: false,
          code: 'HEALTH_ERROR',
          error: String(error?.message || error).slice(0, 300),
        });
      }
      return;
    }

    if (pathname === '/v1/willow-styles') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use GET /v1/willow-styles.' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        willowStyles: exportWillowStylePack(),
      });
      return;
    }

    if (pathname === '/v1/presence') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use GET /v1/presence.' });
        return;
      }
      const health = (typeof getHealth === 'function' ? await getHealth() : {}) || {};
      sendJson(res, 200, {
        ok: true,
        presence: buildWave2PresenceSnapshot({
          streaming: Number(health.activeTasks || 0) > 0,
          pendingL3Approvals: Number(health.pendingL3Approvals || 0),
        }),
      });
      return;
    }

    if (pathname === '/v1/circle-select-snap') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST /v1/circle-select-snap.' });
        return;
      }
      let rawBody;
      try {
        rawBody = await readBoundedBody(req, LOCAL_BRIDGE_MAX_BODY_BYTES);
      } catch (error) {
        if (error?.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: error.message });
          req.destroy();
          return;
        }
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Failed to read request body.' });
        return;
      }
      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' });
        return;
      }
      const snap = resolveCircleSelectSnap({
        pathPoints: Array.isArray(body?.pathPoints) ? body.pathPoints : [],
        candidates: Array.isArray(body?.candidates) ? body.candidates : [],
        speechText: typeof body?.speechText === 'string' ? body.speechText : '',
        screenBounds: body?.screenBounds || null,
      });
      sendJson(res, 200, { ok: true, snap });
      return;
    }

    if (pathname === '/v1/shared-tool-rail') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use GET /v1/shared-tool-rail.' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        sharedToolRail: exportSharedToolRailSchemas(),
      });
      return;
    }

    if (pathname === '/v1/instant-command') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST /v1/instant-command.' });
        return;
      }
      let rawBody;
      try {
        rawBody = await readBoundedBody(req, LOCAL_BRIDGE_MAX_BODY_BYTES);
      } catch (error) {
        if (error?.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: error.message });
          req.destroy();
          return;
        }
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Failed to read request body.' });
        return;
      }
      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' });
        return;
      }
      const utterance = typeof body?.utterance === 'string' ? body.utterance : '';
      const injection = detectScreenPromptInjection(utterance);
      if (injection.blocked) {
        sendJson(res, 403, {
          ok: false,
          code: 'PROMPT_INJECTION_BLOCKED',
          injection,
        });
        return;
      }
      try {
        const command = parseInstantCommand(utterance, {
          platform: body?.platform || process.platform,
          isBrowser: Boolean(body?.isBrowser),
          frameHeight: Number(body?.frameHeight) || 900,
          lastScroll: body?.lastScroll || null,
        });
        sendJson(res, 200, { ok: true, command, injection });
      } catch (error) {
        sendJson(res, 403, {
          ok: false,
          code: error?.code || 'INSTANT_TARGET_BLOCKED',
          error: String(error?.message || error),
        });
      }
      return;
    }

    if (pathname === '/v1/visual-tags/parse') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST /v1/visual-tags/parse.' });
        return;
      }
      let rawBody;
      try {
        rawBody = await readBoundedBody(req, LOCAL_BRIDGE_MAX_BODY_BYTES);
      } catch (error) {
        if (error?.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: error.message });
          req.destroy();
          return;
        }
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Failed to read request body.' });
        return;
      }
      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' });
        return;
      }
      const parsed = parseVisualPointingTags(String(body?.responseText || ''), {
        desktopBounds: body?.desktopBounds || null,
      });
      const inkSvg =
        parsed.tagKind === 'scribble' && parsed.visualOverlay?.points?.length >= 2
          ? renderHandDrawnInkSvg({
              strokes: [{ points: parsed.visualOverlay.points, tone: 'teal' }],
              bounds: body?.desktopBounds || { x: 0, y: 0, width: 1280, height: 800 },
              caption: parsed.elementLabel || '',
            })
          : null;
      sendJson(res, 200, { ok: true, parsed, inkSvg });
      return;
    }

    if (pathname === '/v1/dispatch') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST /v1/dispatch.' });
        return;
      }
      if (typeof onDispatch !== 'function') {
        sendJson(res, 503, { ok: false, code: 'DISPATCH_UNAVAILABLE', error: 'Dispatch handler is not configured.' });
        return;
      }

      let rawBody;
      try {
        rawBody = await readBoundedBody(req, LOCAL_BRIDGE_MAX_BODY_BYTES);
      } catch (error) {
        if (error?.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: error.message });
          req.destroy();
          return;
        }
        sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Failed to read request body.' });
        return;
      }

      let parsedJson;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' });
        return;
      }

      let validated;
      try {
        validated = validateDispatchPayload(parsedJson);
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          code: error instanceof RetiredWillowTargetError ? error.code : (error?.code || 'INVALID_DISPATCH_PAYLOAD'),
          error: error.message,
        });
        return;
      }

      try {
        let dispatchPayload = validated;
        let appliedWillowStyle = null;
        if (
          validated.willowStyleId
          || validated.willowTargetId
          || validated.willowKind
          || validated.selectedText !== undefined
        ) {
          const styled = await formatWithWillowStyle(validated.prompt, {
            styleId: validated.willowStyleId || '',
            targetId: validated.willowTargetId || 'auto',
            kind: validated.willowKind || 'auto',
            selectedText: validated.selectedText || '',
          });
          appliedWillowStyle = {
            styleId: styled.styleId,
            styleName: styled.styleName,
            targetId: styled.targetId,
            targetName: styled.targetName,
            kind: styled.kind,
            replaceSelection: styled.replaceSelection,
          };
          dispatchPayload = {
            ...validated,
            rawPrompt: validated.prompt,
            prompt: styled.text,
            willowStyle: appliedWillowStyle,
          };
        }

        const result = await onDispatch(dispatchPayload);
        sendJson(res, 200, {
          ok: true,
          dispatched: true,
          target: {
            ...(validated.botName ? { botName: validated.botName } : {}),
            ...(validated.conversationId ? { conversationId: validated.conversationId } : {}),
            source: validated.source,
          },
          ...(appliedWillowStyle ? { willowStyle: appliedWillowStyle, styledPrompt: dispatchPayload.prompt } : {}),
          result: result ?? null,
        });
      } catch (error) {
        const blocked =
          error?.code === 'PRIVACY_FENCE_BLOCKED'
          || error?.code === 'DEPRECATED_SURFACE'
          || error?.code === 'ENTITY_TREE_MIX_FORBIDDEN';
        sendJson(res, blocked ? 403 : 500, {
          ok: false,
          code: error?.code || 'DISPATCH_FAILED',
          error: String(error?.message || error).slice(0, 500),
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Unknown bridge endpoint.' });
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, LOCAL_BRIDGE_HOST, resolve);
    });
  } catch (error) {
    await unlink(tokenPath).catch(() => {});
    throw error;
  }

  const bound = server.address();
  const actualPort = typeof bound === 'object' && bound ? bound.port : port;
  let closed = false;

  return {
    host: LOCAL_BRIDGE_HOST,
    port: actualPort,
    url: `http://${LOCAL_BRIDGE_HOST}:${actualPort}`,
    token,
    tokenPath,
    close: async () => {
      if (closed) return;
      closed = true;
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(() => resolve()));
      await unlink(tokenPath).catch(() => {});
    },
  };
}
