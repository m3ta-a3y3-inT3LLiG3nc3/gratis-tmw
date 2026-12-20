import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { homedir } from 'node:os';

const exec = promisify(execFile);

export const DEFAULT_GEMINI_MODELS = Object.freeze([
  { id: 'gemini-4-neon', name: 'Gemini 4 Neon · flagship reasoning', isDefault: true, defaultEffort: 'high', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon · deep architecture', isDefault: false, defaultEffort: 'high', efforts: ['low', 'medium', 'high'] },
  { id: 'gemini-helium', name: 'Gemini Helium · fast coding & reasoning', isDefault: false, defaultEffort: 'high', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen · fast everyday', isDefault: false, defaultEffort: 'medium', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gemini-pro-orchestrator-neon', name: 'Orchestrator (Neon)', isDefault: false, defaultEffort: 'high', efforts: ['high'] },
  { id: 'gemini-pro-orchestrator', name: 'Orchestrator (Carbon)', isDefault: false, defaultEffort: 'high', efforts: ['high'] },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', isDefault: false, defaultEffort: 'medium', efforts: ['medium', 'high'] },
  { id: 'gemini-3.1-pro', name: 'Gemini 3.1 Pro', isDefault: false, defaultEffort: 'high', efforts: ['high'] },
]);

export const GEMINI_CLI_MODELS = Object.freeze([
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', isDefault: true, defaultEffort: 'medium', efforts: ['low', 'medium', 'high'] },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', isDefault: false, defaultEffort: 'medium', efforts: ['low', 'medium', 'high'] },
  { id: 'gemini-3-pro-preview', name: 'Gemini 3 Pro Preview', isDefault: false, defaultEffort: 'high', efforts: ['low', 'medium', 'high'] },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', isDefault: false, defaultEffort: 'medium', efforts: ['low', 'medium', 'high'] },
]);

const EFFORT_ORDER = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const AGY_EFFORT_FAMILIES = new Map([
  ['gemini-4-neon', ['low', 'medium', 'high', 'xhigh']],
  ['gemini-4-carbon', ['low', 'medium', 'high']],
  ['gemini-helium', ['low', 'medium', 'high', 'xhigh']],
  ['gemini-4-hydrogen', ['low', 'medium', 'high', 'xhigh']],
  ['gemini-4-argon', ['medium', 'high']],
  ['gemini-3.8-flash', ['medium', 'high']],
  ['gemini-3.7-flash', ['medium', 'high']],
  ['gemini-3.6-flash', ['medium', 'high']],
  ['gemini-3.1-pro', ['high']],
]);

export function geminiEnvironment(source = process.env) {
  const env = {};
  for (const key of [
    'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE',
    'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS',
    'DISPLAY', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS',
  ]) {
    if (source[key]) env[key] = source[key];
  }
  env.HOME ||= homedir();
  env.PATH = [
    join(env.HOME, '.antigravity/bin'),
    join(env.HOME, '.gemini/bin'),
    join(env.HOME, '.local/bin'),
    '/Applications/Antigravity.app/Contents/Resources/app/bin',
    '/opt/homebrew/bin',
    '/usr/local/bin',
    source.PATH,
    '/usr/bin',
    '/bin',
  ].filter(Boolean).join(':');
  // Hard zero-API-key-spend guardrail: GEMINI_API_KEY, GOOGLE_API_KEY,
  // GOOGLE_GEMINI_BASE_URL, GEMINI_ACCESS_TOKEN, AGY_ADC_AUTH, Vertex AI, and
  // Cloud SDK token overrides are deliberately never copied to child processes.
  return env;
}

async function readJsonFile(filePath, label) {
  let raw;
  try { raw = await readFile(filePath, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Could not read ${label}.`);
  }
  try { return JSON.parse(raw); }
  catch { throw new Error(`${label} is invalid JSON. Fix or remove it before connecting Gemini.`); }
}

export async function inspectGeminiBillingGuard(home, flavor) {
  if (!home || !isAbsolute(home)) throw new Error('A valid home directory is required to verify Gemini sign-in.');
  if (flavor === 'agy') {
    const settings = await readJsonFile(join(home, '.gemini', 'antigravity-cli', 'settings.json'), 'Antigravity CLI settings.json');
    if (settings?.modelProvider && String(settings.modelProvider).trim().toLowerCase() === 'gemini') {
      return {
        allowed: false,
        billingBlocked: true,
        message: 'Antigravity CLI is configured for Gemini API-key billing (modelProvider: "gemini"). Remove modelProvider from ~/.gemini/antigravity-cli/settings.json and run “agy login” with your Google AI Ultra / Antigravity account so Gratis never incurs API-key spend.',
      };
    }
    const appConfig = await readJsonFile(join(home, '.gemini', 'config', 'config.json'), 'Antigravity config.json');
    if (appConfig?.userSettings?.enableAdc === true) {
      return {
        allowed: false,
        billingBlocked: true,
        message: 'Antigravity is configured for Google Cloud ADC billing (enableAdc: true). Disable ADC and sign in with your Antigravity / Google AI Ultra account (“agy login”) so Gratis never incurs pay-as-you-go spend.',
      };
    }
    return { allowed: true, billingBlocked: false };
  }
  if (flavor === 'gemini') {
    const settings = await readJsonFile(join(home, '.gemini', 'settings.json'), 'Gemini CLI settings.json');
    const selectedType = settings?.security?.auth?.selectedType ?? settings?.selectedAuthType;
    if (selectedType && selectedType !== 'oauth-personal') {
      return {
        allowed: false,
        billingBlocked: true,
        message: `Gemini CLI is configured for billed authentication (${selectedType}). Switch Gemini CLI to “Sign in with Google” (oauth-personal) or run “agy login” with your Google AI Ultra account so Gratis never incurs API-key spend.`,
      };
    }
    const creds = await readJsonFile(join(home, '.gemini', 'oauth_creds.json'), 'Gemini CLI oauth_creds.json');
    const hasOauth = Boolean(creds && (typeof creds.refresh_token === 'string' && creds.refresh_token.trim() || typeof creds.access_token === 'string' && creds.access_token.trim()));
    if (!hasOauth || creds?.api_key) {
      return {
        allowed: false,
        billingBlocked: Boolean(creds?.api_key),
        message: creds?.api_key
          ? 'Gemini CLI credentials contain an API key. Sign in with Google OAuth instead so Gratis never incurs API-key spend.'
          : 'Sign in to Gemini CLI with your Google account (OAuth), or install Antigravity CLI and run “agy login”, then check again.',
      };
    }
    return { allowed: true, billingBlocked: false };
  }
  throw new Error('Unsupported Gemini client flavor.');
}

export async function findGeminiExecutables(env = geminiEnvironment()) {
  const dirs = [...new Set((env.PATH || '').split(':').filter(isAbsolute))];
  const found = { agy: null, gemini: null };
  for (const name of ['agy', 'gemini']) {
    for (const dir of dirs) {
      const candidate = join(dir, name);
      try { await access(candidate, constants.X_OK); found[name] = candidate; break; } catch {}
    }
  }
  return found;
}

export async function findGeminiExecutable(env = geminiEnvironment()) {
  const found = await findGeminiExecutables(env);
  if (found.agy) return { executable: found.agy, flavor: 'agy' };
  if (found.gemini) return { executable: found.gemini, flavor: 'gemini' };
  throw new Error('Antigravity CLI was not found. Install Antigravity (“agy login”) or Gemini CLI, sign in with your Google AI Ultra account, then check the connection in Settings.');
}

export async function getGeminiStatus({ env = geminiEnvironment(), execImpl = exec, findExecutables = findGeminiExecutables } = {}) {
  let found;
  try { found = await findExecutables(env); }
  catch (error) { return { installed: false, signedIn: false, flavor: null, message: error.message }; }

  if (!found.agy && !found.gemini) {
    return {
      installed: false,
      signedIn: false,
      flavor: null,
      message: 'Antigravity CLI was not found. Install Antigravity (“agy login”) or Gemini CLI, sign in with your Google AI Ultra account, then check the connection in Settings.',
    };
  }

  if (found.agy) {
    try {
      const guard = await inspectGeminiBillingGuard(env.HOME, 'agy');
      if (!guard.allowed) {
        if (guard.billingBlocked || !found.gemini) {
          return { installed: true, signedIn: false, flavor: 'agy', billingBlocked: guard.billingBlocked, message: guard.message };
        }
      } else {
        const { stdout = '', stderr = '' } = await execImpl(found.agy, ['login', '--status'], { env, timeout: 15000, maxBuffer: 64_000 });
        const combined = `${stdout}\n${stderr}`;
        if (/gemini api key/i.test(combined)) {
          return {
            installed: true,
            signedIn: false,
            flavor: 'agy',
            billingBlocked: true,
            message: 'Antigravity CLI reported Gemini API-key mode. Sign in with “agy login” using your Google AI Ultra / Antigravity account so Gratis never incurs API-key spend.',
          };
        }
        return {
          installed: true,
          signedIn: true,
          flavor: 'agy',
          executable: found.agy,
          message: 'Connected to your Antigravity / Google AI Ultra sign-in. Plan quota limits apply (no API-key spend).',
        };
      }
    } catch (error) {
      if (/invalid JSON/i.test(error.message || '')) {
        return { installed: true, signedIn: false, flavor: 'agy', message: error.message };
      }
      if (!found.gemini) {
        return {
          installed: true,
          signedIn: false,
          flavor: 'agy',
          message: 'Run “agy login” in Terminal to sign in with your Antigravity / Google AI Ultra account, then check again.',
        };
      }
    }
  }

  if (found.gemini) {
    try {
      const guard = await inspectGeminiBillingGuard(env.HOME, 'gemini');
      if (!guard.allowed) {
        return {
          installed: true,
          signedIn: false,
          flavor: found.agy && !guard.billingBlocked ? 'agy' : 'gemini',
          ...(guard.billingBlocked ? { billingBlocked: true } : {}),
          message: found.agy && !guard.billingBlocked
            ? 'Run “agy login” in Terminal to sign in with your Antigravity / Google AI Ultra account, then check again.'
            : guard.message,
        };
      }
      await execImpl(found.gemini, ['--version'], { env, timeout: 10000, maxBuffer: 32_000 });
      return {
        installed: true,
        signedIn: true,
        flavor: 'gemini',
        executable: found.gemini,
        message: 'Connected to Gemini CLI via Google OAuth (no API-key spend). Install Antigravity CLI (“agy”) for Gemini 4 Neon.',
      };
    } catch (error) {
      return {
        installed: true,
        signedIn: false,
        flavor: 'gemini',
        message: /invalid JSON/i.test(error.message || '')
          ? error.message
          : 'Could not verify Gemini CLI. Run “gemini” or install Antigravity CLI (“agy login”), then check again.',
      };
    }
  }

  return {
    installed: true,
    signedIn: false,
    flavor: 'agy',
    message: 'Run “agy login” in Terminal to sign in with your Antigravity / Google AI Ultra account, then check again.',
  };
}

export function parseAgyModels(stdout) {
  const cleaned = String(stdout || '').replace(/\u001b\[[0-9;]*m/g, '').trim();
  if (!cleaned) return [];
  let entries = [];
  if (cleaned.startsWith('[') || cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned);
      const list = Array.isArray(parsed) ? parsed : (parsed.models || parsed.data || []);
      for (const item of list) {
        const slug = item?.id || item?.model || item?.slug;
        if (typeof slug === 'string') entries.push({ slug: slug.trim(), label: String(item.displayName || item.name || slug).trim() });
      }
    } catch {}
  }
  if (!entries.length) {
    for (const rawLine of cleaned.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || /^(?:model|slug|id|available)\b/i.test(line) || /^[-=]+$/.test(line)) continue;
      const twoCol = line.match(/^([a-zA-Z0-9][a-zA-Z0-9._-]{1,199})(?:\s{2,}|\t+)(.+)$/);
      if (twoCol) { entries.push({ slug: twoCol[1], label: twoCol[2].trim() }); continue; }
      const single = line.match(/^(gemini-[a-zA-Z0-9._-]{1,193})$/i);
      if (single) entries.push({ slug: single[1], label: single[1] });
    }
  }

  const grouped = new Map();
  const rawSlugs = new Set();
  for (const { slug, label } of entries) {
    // Exclude third-party PAYG models so the Gemini provider stays strictly on first-party Gemini / Orchestrator quota.
    if (!/^gemini-/i.test(slug)) continue;
    rawSlugs.add(slug);
    const suffixMatch = !slug.includes('orchestrator') && slug.match(/^(.+)-(minimal|low|medium|high|xhigh|max)$/i);
    if (suffixMatch) {
      const baseId = suffixMatch[1];
      const effort = suffixMatch[2].toLowerCase();
      const baseLabel = label.replace(/\s*\((?:Minimal|Low|Medium|High|XHigh|Extra(?:\s+High)?|Max(?:imum)?)\)\s*$/i, '').trim() || baseId;
      const existing = grouped.get(baseId) || { id: baseId, name: baseLabel, efforts: new Set() };
      existing.efforts.add(effort);
      grouped.set(baseId, existing);
    } else {
      const existing = grouped.get(slug) || {
        id: slug,
        name: label || slug,
        efforts: new Set(slug.includes('orchestrator') ? ['high'] : ['low', 'medium', 'high']),
      };
      grouped.set(slug, existing);
    }
  }

  const models = [...grouped.values()].map(item => {
    const efforts = EFFORT_ORDER.filter(e => item.efforts.has(e));
    const sortedEfforts = efforts.length ? efforts : ['medium'];
    const prefersHigh = item.id === 'gemini-4-neon' || item.id === 'gemini-4-carbon' || item.id === 'gemini-helium' || item.id.includes('orchestrator') || item.id.endsWith('-pro');
    const defaultEffort = prefersHigh && sortedEfforts.includes('high')
      ? 'high'
      : sortedEfforts.includes('medium') ? 'medium' : sortedEfforts[0];
    return { id: item.id, name: item.name, isDefault: false, defaultEffort, efforts: sortedEfforts };
  });

  if (models.length) {
    const primary = models.find(m => m.id === 'gemini-4-neon') || models[0];
    primary.isDefault = true;
  }
  return Object.assign(models, { rawSlugs });
}

export function clampEffort(effort, supported = ['low', 'medium', 'high']) {
  const target = String(effort || 'medium').toLowerCase();
  if (supported.includes(target)) return target;
  const normalized = target === 'ultra' || target === 'persistent' ? 'xhigh' : target;
  if (supported.includes(normalized)) return normalized;
  const targetIdx = EFFORT_ORDER.indexOf(normalized);
  if (targetIdx < 0) return supported.includes('medium') ? 'medium' : supported[0];
  let best = supported[0], bestDist = Infinity;
  for (const candidate of supported) {
    const idx = EFFORT_ORDER.indexOf(candidate);
    const dist = Math.abs((idx < 0 ? 2 : idx) - targetIdx);
    if (dist < bestDist) { best = candidate; bestDist = dist; }
  }
  return best;
}

export function resolveGeminiModelArgs({ flavor, model, effort = 'medium', knownSlugs } = {}) {
  const trimmed = typeof model === 'string' ? model.trim() : '';
  if (flavor === 'gemini') return trimmed ? ['-m', trimmed] : [];
  if (!trimmed) return effort ? ['--effort', clampEffort(effort, ['low', 'medium', 'high', 'xhigh'])] : [];
  if (trimmed.includes('orchestrator') || /-(minimal|low|medium|high|xhigh|max)$/i.test(trimmed)) {
    return ['--model', trimmed];
  }
  if (knownSlugs instanceof Set && knownSlugs.size) {
    const availableEfforts = EFFORT_ORDER.filter(e => knownSlugs.has(`${trimmed}-${e}`));
    if (availableEfforts.length) return ['--model', `${trimmed}-${clampEffort(effort, availableEfforts)}`];
    if (knownSlugs.has(trimmed)) return ['--model', trimmed, ...(effort ? ['--effort', clampEffort(effort, ['low', 'medium', 'high', 'xhigh'])] : [])];
  }
  const familyEfforts = AGY_EFFORT_FAMILIES.get(trimmed.toLowerCase());
  if (familyEfforts) return ['--model', `${trimmed}-${clampEffort(effort, familyEfforts)}`];
  return ['--model', trimmed, ...(effort ? ['--effort', clampEffort(effort, ['low', 'medium', 'high', 'xhigh'])] : [])];
}

export async function getGeminiModels({ env = geminiEnvironment(), execImpl = exec, status = () => getGeminiStatus({ env, execImpl }) } = {}) {
  const connection = await status();
  if (!connection.signedIn) {
    return structuredClone(connection.flavor === 'gemini' ? GEMINI_CLI_MODELS : DEFAULT_GEMINI_MODELS);
  }
  if (connection.flavor === 'gemini') return structuredClone(GEMINI_CLI_MODELS);
  try {
    const executable = connection.executable || (await findGeminiExecutable(env)).executable;
    const { stdout } = await execImpl(executable, ['models'], { env, timeout: 15000, maxBuffer: 256_000 });
    const parsed = parseAgyModels(stdout);
    return parsed.length ? parsed.map(({ id, name, isDefault, defaultEffort, efforts }) => ({ id, name, isDefault, defaultEffort, efforts })) : structuredClone(DEFAULT_GEMINI_MODELS);
  } catch {
    return structuredClone(DEFAULT_GEMINI_MODELS);
  }
}
