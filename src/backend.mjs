import { validateRunLimits } from './run-limits.mjs';
import { withMemoryContext } from './memory-context.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { claudeSystemPrompt, streamClaudeReply } from './claude-backend.mjs';
import { streamCodexReply } from './codex-backend.mjs';
import { streamGeminiReply } from './gemini-backend.mjs';
import { assertPrivacyFence } from './privacy-fence.mjs';

export function validateSettings(value) {
  if (!value || !['demo', 'local', 'claude', 'codex', 'gemini'].includes(value.provider)) throw new Error('Choose Claude, Codex, Gemini, local AI, or the demo provider.');
  if (value.profileAvatarDataUrl !== undefined && value.profileAvatarDataUrl !== null && (typeof value.profileAvatarDataUrl !== 'string' || value.profileAvatarDataUrl.length > 2_000_000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.profileAvatarDataUrl))) throw new Error('Profile photo must be a PNG image.');
  if (value.displayName !== undefined && (typeof value.displayName !== 'string' || value.displayName.length > 80)) throw new Error('Your name must be text under 80 characters.');
  if (typeof value.baseUrl !== 'string' || typeof value.model !== 'string') throw new Error('Backend URL and model must be text.');
  let url;
  try { url = new URL(value.baseUrl); } catch { throw new Error('Enter a valid local backend URL.'); }
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash) throw new Error('The AI backend must be an HTTP loopback address, without credentials, query, or fragment.');
  if (value.model.length > 200) throw new Error('Model name is too long.');
  if (value.provider === 'local' && !value.model.trim()) throw new Error('Enter a model already installed in your local AI server.');
  if (value.provider === 'claude' && !['sonnet', 'haiku', 'opus'].includes(value.model)) throw new Error('Choose a Claude model: Sonnet, Haiku, or Opus.');
  if (value.provider === 'codex' && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(value.model)) throw new Error('Choose a Codex model from your account.');
  if (value.provider === 'gemini' && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(value.model)) throw new Error('Choose a Gemini model from your account.');
  if (value.effort !== undefined && !['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'].includes(value.effort)) throw new Error('Choose low, medium, or high response effort.');
  if (value.voiceCleanup !== undefined && typeof value.voiceCleanup !== 'boolean') throw new Error('Choose whether to use Haiku transcript cleanup.');
  if (value.voiceLanguage !== undefined && !['en', 'auto'].includes(value.voiceLanguage)) throw new Error('Choose English or automatic language detection.');
  return { runLimits: validateRunLimits(value.runLimits), profileAvatarDataUrl: value.profileAvatarDataUrl ?? null, displayName: value.displayName?.trim() || '', provider: value.provider, baseUrl: url.href.replace(/\/+$/, ''), model: value.model.trim(), effort: value.effort || 'medium', voiceCleanup: value.voiceCleanup !== false, voiceLanguage: value.voiceLanguage || 'en' };
}

export function resolveBotSettings(settings, bot = {}, { providerOverride, localModel } = {}) {
  const base = settings || {};
  const provider = providerOverride || bot?.provider || base.provider;
  const hasOverride = Boolean(providerOverride || bot?.provider || localModel || bot?.localModel || bot?.model || bot?.codexModel || bot?.geminiModel);
  if (!hasOverride) return base;
  let model = base.model || '';
  if (provider === 'demo') {
    model = '';
  } else if (provider === 'claude') {
    if (bot?.model && ['haiku', 'sonnet', 'opus'].includes(bot.model)) model = bot.model;
    else if (base.provider === 'claude' && ['haiku', 'sonnet', 'opus'].includes(base.model)) model = base.model;
    else if (['haiku', 'sonnet', 'opus'].includes(base.providerDefaults?.claude?.model)) model = base.providerDefaults.claude.model;
    else model = 'sonnet';
  } else if (provider === 'codex') {
    if (bot?.codexModel) model = bot.codexModel;
    else if (base.provider === 'codex' && base.model) model = base.model;
    else if (base.providerDefaults?.codex?.model) model = base.providerDefaults.codex.model;
    else model = 'gpt-5.4';
  } else if (provider === 'gemini') {
    if (bot?.geminiModel) model = bot.geminiModel;
    else if (base.provider === 'gemini' && base.model) model = base.model;
    else if (base.providerDefaults?.gemini?.model) model = base.providerDefaults.gemini.model;
    else model = 'gemini-4-neon';
  } else if (provider === 'local') {
    const explicitLocal = (localModel ?? bot?.localModel ?? '').trim();
    if (explicitLocal) model = explicitLocal;
    else if (base.provider === 'local' && base.model?.trim()) model = base.model.trim();
    else if (base.providerDefaults?.local?.model?.trim()) model = base.providerDefaults.local.model.trim();
    else model = 'qwen4-abliterated';
  }
  const effort = provider === base.provider
    ? (base.effort || 'medium')
    : (base.providerDefaults?.[provider]?.effort || base.effort || 'medium');
  return { ...base, provider, model, effort };
}

async function* demoReply({ bot, messages, signal }) {
  const latest = messages.filter(m => m.role === 'user' && !m.internalContinuation).at(-1)?.content ?? '';
  const previous = messages.filter(m => m.role === 'user').length - 1;
  const response = `Local demo response from ${bot.name}.\n\nYou wrote: “${latest}”\n\n${previous ? `This conversation includes ${previous} earlier user ${previous === 1 ? 'message' : 'messages'}. ` : ''}Your bot instructions are saved and will be included with the full conversation when you connect a local AI model.\n\nThis is a scripted response for testing the desktop workflow, not model inference.`;
  for (const part of response.match(/\S+\s*/g) ?? []) { await delay(10, undefined, { signal }); yield part; }
}

function readChoiceFrame(payload, toolCallMap) {
  if (payload.error) throw new Error(typeof payload.error.message === 'string' ? payload.error.message : 'Local backend returned an error.');
  if (!Array.isArray(payload.choices)) throw new Error('Local backend returned an invalid chat response.');
  const choice = payload.choices[0];
  if (!choice) return '';
  const content = choice.delta?.content ?? choice.message?.content;
  if (content !== undefined && content !== null && typeof content !== 'string') throw new Error('Local backend returned non-text content.');
  const calls = choice.delta?.tool_calls ?? choice.message?.tool_calls;
  if (Array.isArray(calls) && toolCallMap) {
    for (const [idx, call] of calls.entries()) {
      const slot = Number.isInteger(call?.index) ? call.index : idx;
      const entry = toolCallMap.get(slot) || { id: '', name: '', arguments: '' };
      if (typeof call?.id === 'string' && call.id) entry.id = call.id;
      if (typeof call?.function?.name === 'string' && call.function.name) entry.name += call.function.name;
      if (typeof call?.function?.arguments === 'string') entry.arguments += call.function.arguments;
      else if (call?.function?.arguments && typeof call.function.arguments === 'object') entry.arguments = JSON.stringify(call.function.arguments);
      toolCallMap.set(slot, entry);
    }
  }
  return content ?? '';
}

function serializeOpenAiTools(toolDefs) {
  return toolDefs.map(def => {
    let raw = def.parameters;
    if (!raw && def.schema) {
      try { raw = z.toJSONSchema(def.schema); } catch { raw = { type: 'object', properties: {} }; }
    }
    const { $schema, ...parameters } = raw || { type: 'object', properties: {} };
    return {
      type: 'function',
      function: {
        name: def.name,
        description: def.description || def.name,
        parameters,
      },
    };
  });
}

function formatToolResult(result) {
  if (typeof result === 'string') return result;
  if (Array.isArray(result?.content)) {
    const parts = result.content
      .map(item => (item?.type === 'text' ? item.text : item?.type === 'image' ? '[image]' : JSON.stringify(item)))
      .filter(Boolean);
    if (parts.length) return parts.join('\n');
  }
  return JSON.stringify(result ?? null);
}

export async function* localReply({ settings, bot, messages, signal, timeoutMs, localModel, runtime, turnContext, onMetadata }) {
  const effectiveModel = (localModel || bot?.localModel || settings.model || '').trim();
  const limitMinutes = settings.runLimits?.minutes ?? settings.runLimits?.maxMinutes ?? 15;
  const effectiveTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : limitMinutes * 60_000;
  const toolDefs = Array.isArray(runtime?.definitions) && runtime.definitions.length
    ? runtime.definitions
    : Array.isArray(runtime?.tools) && runtime.tools.length
      ? runtime.tools
      : [];
  const toolMap = new Map(toolDefs.map(def => [def.name, def]));
  const openAiTools = toolDefs.length ? serializeOpenAiTools(toolDefs) : [];
  const systemPrompt = toolDefs.length && runtime?.capabilities && runtime?.mcpServers ? claudeSystemPrompt(bot, runtime) : (bot.instructions ?? '');
  const conversation = [
    { role: 'system', content: systemPrompt },
    ...messages.map(({ role, content }, i) => ({
      role,
      content: i === messages.length - 1 ? withMemoryContext(content, turnContext) : content,
    })),
  ];

  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, effectiveTimeoutMs);
  timer.unref?.();

  const maxSteps = Math.max(1, (settings.runLimits?.toolCalls || 25) + 1);
  let yieldedAnyText = false;

  try {
    for (let step = 0; step < maxSteps; step++) {
      controller.signal.throwIfAborted();
      const requestBody = {
        model: effectiveModel,
        stream: true,
        messages: conversation,
        ...(openAiTools.length ? { tools: openAiTools } : {}),
      };
      // Zero API-key spend: strictly loopback HTTP without cloud Authorization headers.
      const response = await fetch(`${settings.baseUrl}/chat/completions`, {
        method: 'POST',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
        body: JSON.stringify(requestBody),
      });
      if (!response.ok) throw new Error(`Local backend returned HTTP ${response.status}. Check its model name and server status.`);
      const contentType = response.headers.get('content-type') ?? '';
      const toolCallMap = new Map();
      let stepText = '';

      if (contentType.includes('application/json')) {
        const payload = await response.json();
        if (payload.usage && onMetadata) {
          onMetadata({
            usage: {
              model: effectiveModel,
              inputTokens: payload.usage.prompt_tokens || 0,
              outputTokens: payload.usage.completion_tokens || 0,
            },
          });
        }
        const content = readChoiceFrame(payload, toolCallMap);
        if (content) {
          stepText += content;
          yieldedAnyText = true;
          yield content;
        }
      } else if (contentType.includes('text/event-stream') && response.body) {
        let buffer = '', finished = false;
        const decoder = new TextDecoder();
        const reader = response.body.getReader();
        try {
          while (!finished) {
            const { value, done } = await reader.read();
            buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
            // SSE lines are accumulated before parsing, including frames split across transport chunks.
            buffer = buffer.replace(/\r\n/g, '\n');
            let boundary;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
              if (!data) continue;
              if (data.trim() === '[DONE]') { finished = true; break; }
              let payload;
              try { payload = JSON.parse(data); } catch { throw new Error('Local backend returned malformed streaming JSON.'); }
              if (payload.usage && onMetadata) {
                onMetadata({
                  usage: {
                    model: effectiveModel,
                    inputTokens: payload.usage.prompt_tokens || 0,
                    outputTokens: payload.usage.completion_tokens || 0,
                  },
                });
              }
              const text = readChoiceFrame(payload, toolCallMap);
              if (text) {
                stepText += text;
                yieldedAnyText = true;
                yield text;
              }
            }
            if (done) {
              if (buffer.trim() && !finished) throw new Error('Local backend ended with an incomplete streaming frame.');
              break;
            }
          }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      } else {
        throw new Error('Local backend must return a chat JSON response or an SSE stream.');
      }

      const pendingCalls = [...toolCallMap.entries()]
        .sort(([a], [b]) => a - b)
        .map(([idx, entry]) => ({
          id: entry.id || `call_${step}_${idx}`,
          type: 'function',
          function: { name: entry.name, arguments: entry.arguments || '{}' },
        }))
        .filter(call => call.function.name);

      if (!pendingCalls.length || !toolMap.size) {
        if (!yieldedAnyText) throw new Error('Local backend returned an empty response.');
        return;
      }

      conversation.push({
        role: 'assistant',
        content: stepText || null,
        tool_calls: pendingCalls,
      });

      for (const call of pendingCalls) {
        controller.signal.throwIfAborted();
        const def = toolMap.get(call.function.name);
        let output;
        if (!def) {
          output = JSON.stringify({ error: `Unknown tool: ${call.function.name}` });
        } else {
          try {
            const rawArgs = call.function.arguments ? JSON.parse(call.function.arguments) : {};
            const validated = typeof def.schema?.parse === 'function' ? def.schema.parse(rawArgs) : rawArgs;
            const result = await def.handler(validated);
            output = formatToolResult(result);
          } catch (toolErr) {
            if (controller.signal.aborted) throw controller.signal.reason ?? toolErr;
            output = JSON.stringify({ error: String(toolErr?.message || toolErr) });
          }
        }
        conversation.push({
          role: 'tool',
          tool_call_id: call.id,
          content: output,
        });
      }
    }
    if (!yieldedAnyText) throw new Error('Local backend exceeded tool step budget without returning text.');
  } catch (error) {
    if (timedOut) {
      const secs = Math.round(effectiveTimeoutMs / 1000);
      throw new Error(`Local backend timed out after ${secs} seconds.`);
    }
    if (signal.aborted) throw signal.reason ?? new DOMException('Stopped', 'AbortError');
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function* streamReply({ settings, bot, messages, signal, providerOverride, localModel, timeoutMs, privacyCheck = assertPrivacyFence, ...context }) {
  settings = validateSettings(resolveBotSettings(settings, bot, { providerOverride, localModel }));
  if (settings.provider === 'demo') { yield* demoReply({ bot, messages, signal }); return; }
  if (['claude', 'codex', 'gemini'].includes(settings.provider) && typeof privacyCheck === 'function') {
    await privacyCheck({
      text: [...messages.map(m => m.content || ''), context.turnContext || ''].join('\n'),
      surface: `hosted:${settings.provider}`,
    });
  }
  if (settings.provider === 'claude') { yield* streamClaudeReply({ settings, bot, messages, signal, ...context }); return; }
  if (settings.provider === 'codex') { yield* streamCodexReply({ settings, bot, messages, signal, ...context }); return; }
  if (settings.provider === 'gemini') { yield* streamGeminiReply({ settings, bot, messages, signal, ...context }); return; }
  yield* localReply({ settings, bot, messages, signal, timeoutMs, localModel, ...context });
}
