import {setupMessaging} from './messaging-ui.mjs';
import {DEFAULT_RUN_LIMITS} from './run-limits.mjs';
import {reconcileChildren} from './ui-dom.mjs';
import {setupMentions} from './mentions-ui.mjs';
import {sidebarItems} from './sidebar-items.mjs';
import {setupThreads} from './threads-ui.mjs';
import {setupComposerMenu} from './composer-menu.mjs';
import {setupWorkspace} from './workspace-ui.mjs';
import {renderMarkdown} from './markdown.mjs';
import { initialCrop, cropRect, normalizeCrop, panCrop, resizeDimensions, OUTPUT_SIZE, MAX_IMAGE_BYTES } from './crop.mjs';
import {renderIcon} from './assets/icons.mjs';
import { avatarAppearance } from './avatar.mjs';
import { animatedAvatar } from './avatar-motion.mjs';
import { createBotTile } from './bot-tile.mjs';
import { setupVoiceInput } from './voice-ui.mjs';
import { setupCreateBot } from './create-bot-ui.mjs';
import { setupSelects } from './select-ui.mjs';
import { setupCommandCenter } from './command-center-ui.mjs';
import { parseInstantCommand } from './qbai-app-intelligence.mjs';
import { derivePresenceState, extractCommitmentsForQb, prepareNotchQuickAsk } from './qbai-presence-notch.mjs';
import { resolveWillowStyle } from './willow-styles.mjs';
const $ = id => document.getElementById(id);
const api = window.orbit;
const selects = setupSelects();

document.querySelector('#attach-menu [data-icon]').dataset.icon='plus-filled';
document.querySelectorAll('[data-icon]').forEach(node => { renderIcon(node,node.dataset.icon); });
let voiceInput, workspaceUI, threadUI, commandCenterUI;
let state, editingBot = null, draftTimer, dirtyDraft = null, previousConversation = null;
let homeVisible = true, submitting = null;
let dateView = null;
const sidebarViews = new Map();
const messageViews=new Map();
const DEFAULT_UI_GEMINI_MODELS=[
  {id:'gemini-4-neon',name:'Gemini 4 Neon · flagship reasoning',isDefault:true,defaultEffort:'high',efforts:['low','medium','high','xhigh']},
  {id:'gemini-4-carbon',name:'Gemini 4 Carbon · deep architecture',isDefault:false,defaultEffort:'high',efforts:['low','medium','high']},
  {id:'gemini-helium',name:'Gemini Helium · fast coding & reasoning',isDefault:false,defaultEffort:'high',efforts:['low','medium','high','xhigh']},
  {id:'gemini-4-hydrogen',name:'Gemini 4 Hydrogen · fast everyday',isDefault:false,defaultEffort:'medium',efforts:['low','medium','high','xhigh']},
  {id:'gemini-pro-orchestrator-neon',name:'Orchestrator (Neon)',isDefault:false,defaultEffort:'high',efforts:['high']},
  {id:'gemini-pro-orchestrator',name:'Orchestrator (Carbon)',isDefault:false,defaultEffort:'high',efforts:['high']},
  {id:'gemini-3.8-flash',name:'Gemini 3.8 Flash',isDefault:false,defaultEffort:'medium',efforts:['medium','high']},
  {id:'gemini-3.1-pro',name:'Gemini 3.1 Pro',isDefault:false,defaultEffort:'high',efforts:['high']},
];
let claudeConnection = null, codexConnection=null, codexModels=[],codexLoading=null, geminiConnection=null, geminiModels=[...DEFAULT_UI_GEMINI_MODELS], geminiLoading=null;
let pendingProfileAvatar = null, profilePhotoSequence = 0, avatarTarget = null;
let avatarSource = null, avatarImage = null, avatarCrop = null, imageSequence = 0, pointer = null;
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
function notice(error) { $('notice').textContent = error?.message || String(error); $('notice').hidden = false; }
async function run(fn) { try { const result = await fn(); if (result?.bots) render(result); return result; } catch (error) { notice(error); return null; } }
const currentConversation = () => state?.conversations.find(c => c.id === state.activeConversationId);
const currentBot = () => state?.bots.find(b => b.id === state.activeBotId);
function makeAvatar(bot,user=false,location='sidebar') {
 const a=el('span','avatar');
 if(user){a.textContent='Y';return a;}
 const appearance=avatarAppearance(bot,bot?.id===state?.bots[0]?.id,document.documentElement.dataset.theme||'dark');
 const busy=state?.conversations.some(c=>c.messages.some(m=>m.status==='streaming'&&(m.botId||c.botId)===bot.id));
 a.append(animatedAvatar(`${location}-${bot.id}`,{...appearance,follow:'global',mode:busy?'streaming':'idle'}));
 if(!bot.avatarDataUrl)a.classList.add('generated-avatar');return a;
}
function isStreaming() { return currentConversation()?.messages.some(m => m.status === 'streaming'); }
function renderBotTile(b,surface='tile') {
  const messages=state.conversations.filter(c=>c.botId===b.id).flatMap(c=>c.messages),busy=messages.some(m=>m.status==='streaming');
  const botProvider=b.provider||state.settings.provider;
  const isClaude=botProvider==='claude',isCodex=botProvider==='codex',isGemini=botProvider==='gemini';
  const unconfigured=(botProvider==='local'&&!(b.localModel||state.settings.model))||(isClaude&&!claudeConnection?.signedIn)||(isCodex&&!codexConnection?.signedIn)||(isGemini&&!geminiConnection?.signedIn);
  const status=busy?'busy':unconfigured?'unconfigured':'ready';
  const statusLabel=busy?'Responding':isClaude?(claudeConnection?.signedIn?'Claude ready':'Check Claude sign-in in Settings'):isCodex?(codexConnection?.signedIn?'Codex ready':'Check Codex sign-in in Settings'):isGemini?(geminiConnection?.signedIn?'Google AI Ultra ready':'Pending C0ach agy Sign-In'):unconfigured?'Choose a local model in Settings':botProvider==='demo'?'Local demo ready':'Local AI configured';
  return createBotTile(b,{primary:b.id===state.bots[0].id,status,statusLabel,surface,onSelect:selected=>navigate(()=>api.selectBot({id:selected.id})),onContextMenu:selected=>openBotMenu(selected.id)});
}
function refreshComposer() {
  const root=currentConversation(),waiting=!!root&&(root.pendingComputerHelp||root.computerPause||state.conversations.some(c=>c.parentThreadId===root.id&&(c.pendingComputerHelp||c.computerPause)));
  const busy = !!submitting || (!threadUI?.composing && (isStreaming()||waiting)), hasText = !!$('prompt').value.trim();
  $('send').hidden = !hasText; $('send').setAttribute('aria-label',busy?'Queue message':'Send message'); $('stop').hidden = !busy; $('voice-call').hidden = !!busy || hasText;
  $('send').disabled = !hasText || !!submitting; $('stop').disabled = !!submitting?.cancelled;
  $('chat-model').disabled = !!busy;
  selects.sync();
  $('microphone').disabled = !!busy;
  $('prompt').style.height = 'auto'; $('prompt').style.height = Math.max(28,Math.min(164, $('prompt').scrollHeight)) + 'px';
  voiceInput?.sync();
}
function render(next) {
  state = next; setProfileImage($('profile-avatar'),state.settings.profileAvatarDataUrl); $('profile-name-label').textContent = state.settings.displayName || 'Local workspace'; $('workspace-profile').setAttribute('aria-label', state.settings.displayName ? `Profile and settings for ${state.settings.displayName}` : 'Profile and settings'); const bot = currentBot(), conversation = currentConversation();
  const query = $('bot-filter').value.trim().toLowerCase();
  const filteredBots = state.bots.filter(b => (b.name+' '+state.conversations.filter(c=>c.botId===b.id).map(c=>c.messages.map(m=>m.content).join(' ')).join(' ')).toLowerCase().includes(query)).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  const sidebar=sidebarItems(state,query);
  const focusedSidebar=document.activeElement?.closest('#bots button'),focusedKey=focusedSidebar?.dataset.conversationId||focusedSidebar?.dataset.botId;
  const pinned=sidebar.filter(item=>item.kind==='bot'&&item.pinned),pinnedGrid=el('div','pinned-bots');pinnedGrid.id='pinned-bots';pinnedGrid.setAttribute('aria-label','Pinned bots');
  for(const item of pinned){const tile=renderBotTile(item.bot,'pinned');tile.classList.add('pinned-bot');tile.setAttribute('aria-pressed',String(item.bot.id===bot?.id&&conversation?.kind!=='group'));pinnedGrid.append(tile);}
  reconcileChildren($('bots'),[...(pinned.length?[pinnedGrid]:[]),...sidebar.filter(item=>item.kind!=='bot'||!item.pinned).map(item=>{
    if(item.kind==='group'){const row=threadUI.sidebarRow(item.conversation,sidebarViews.get(item.key));sidebarViews.set(item.key,row);return row;}
    const b=item.bot,button=sidebarViews.get(item.key)||el('button','bot-item');button.type='button';
    const active=b.id===bot?.id&&conversation?.kind!=='group';button.classList.toggle('active',active);button.dataset.botId=b.id;button.setAttribute('aria-pressed',String(active));
    if(!button.children.length){const meta=el('span');meta.append(el('strong'),el('small'));button.append(makeAvatar(b),meta);}
    const meta=button.lastElementChild;meta.querySelector('strong').textContent=(b.pinned?'⌁ ':'')+b.name;meta.querySelector('small').textContent=item.preview;
    const busy=state.conversations.some(c=>c.messages.some(m=>m.status==='streaming'&&(m.botId||c.botId)===b.id));
    const appearance=JSON.stringify([b.avatarDataUrl,b.avatarShape,b.avatarColor,b.avatarSeed,b.avatarDefaultShape,b.avatarDefaultColor,document.documentElement.dataset.theme,busy]);
    if(button.dataset.appearance!==appearance){button.firstElementChild.replaceWith(makeAvatar(b));button.dataset.appearance=appearance;}
    button.onclick=()=>navigate(()=>api.selectBot({id:b.id}));button.oncontextmenu=event=>{event.preventDefault();void openBotMenu(b.id);};sidebarViews.set(item.key,button);return button;
  })]);
  for(const key of sidebarViews.keys())if(!sidebar.some(item=>item.key===key))sidebarViews.delete(key);
  if(focusedKey)[...$('bots').querySelectorAll('button')].find(row=>(row.dataset.conversationId||row.dataset.botId)===focusedKey)?.focus({preventScroll:true});
  $('sidebar-empty').hidden=sidebar.length>0;$('sidebar-empty').textContent=query?'No chats match your search.':'No bots or chats yet.';
  $('home-bots').replaceChildren(...filteredBots.map(b=>renderBotTile(b)));
  $('no-bots').hidden = filteredBots.length !== 0;
  $('no-bots').textContent = state.bots.length ? 'No bots match your search.' : 'No bots yet. Create one to start a conversation.';
  $('create-first-bot').hidden = state.bots.length !== 0;
  if (!bot || !conversation) {
    homeVisible = true; previousConversation = null;
    $('messages').replaceChildren(); $('conversations').replaceChildren(); $('prompt').value = '';
    $('bot-name').textContent = ''; $('bot-instructions').textContent = '';
    updateView(); return;
  }
  $('bot-name').textContent = conversation.kind==='group'?conversation.title:bot.name;document.querySelector('main').classList.toggle('team-chat',conversation.kind==='group');$('edit-bot').title=conversation.kind==='group'?'Chat details':'Bot settings and conversations'; $('bot-instructions').textContent = bot.instructions || 'Your personal bot';
  const head=conversation.kind==='group'?el('span','thread-avatar-stack thread-header-stack'):makeAvatar(bot,false,'header');if(conversation.kind==='group')for(const id of conversation.participantIds.slice(0,3)){const peer=state.bots.find(b=>b.id===id);if(peer)head.append(makeAvatar(peer,false,'header-team'));}head.id = 'header-avatar'; $('header-avatar').replaceWith(head);
  $('conversations').replaceChildren(...state.conversations.filter(c => c.botId === bot.id&&!c.parentThreadId&&c.kind!=='group').sort((a,b) => b.createdAt-a.createdAt).map(c => {
    const option = el('option', null, c.title); option.value = c.id; option.selected = c.id === conversation.id; return option;
  }));
  const activeProvider = bot.provider || state.settings.provider;
  const activeModel = bot.provider ? (activeProvider === 'codex' ? bot.codexModel || 'gpt-5.4' : activeProvider === 'gemini' ? bot.geminiModel || 'gemini-4-neon' : activeProvider === 'local' ? bot.localModel || state.settings.model || 'qwen4-abliterated' : activeProvider === 'claude' ? bot.model || 'sonnet' : '') : state.settings.model;
  const local = activeProvider === 'local', claude = activeProvider === 'claude', codex = activeProvider === 'codex', gemini = activeProvider === 'gemini';
  $('backend-label').textContent = claude ? `Claude · ${activeModel}` : codex?`Codex · ${activeModel}`:gemini?`Gemini · ${activeModel}`:local ? `Local AI server · ${activeModel}` : 'Local demo · scripted responses, no AI model';
  $('footer-note').textContent = claude ? 'Claude uses your signed-in plan limits. Check important information.' : codex?'Codex uses your ChatGPT plan limits. Check important information.':gemini?'Gemini uses your Antigravity / Google AI Ultra plan quota (no API-key spend). Check important information.':local ? 'Responses come from your local AI server. Check important information.' : 'Demo mode illustrates the chat workflow. It does not use Grok or generate AI answers.';
  $('settings-button').title = `Settings · ${claude ? 'Claude' : codex?'Codex':gemini?'Gemini':local ? 'local AI server' : 'local demo'}`;
  $('chat-model').hidden = !claude&&!codex&&!gemini;
  syncChatModels(bot);
  selects.sync();
  if(!threadUI?.composing){
  if (previousConversation !== conversation.id) {
    $('prompt').value = dirtyDraft?.conversationId === conversation.id ? dirtyDraft.text : conversation.draft;
    previousConversation = conversation.id; $('notice').hidden = true;
  } else if (!dirtyDraft && submitting?.conversationId!==conversation.id && document.activeElement !== $('prompt')) $('prompt').value = conversation.draft;
  }
  $('message-queue').hidden=!(conversation.queue||[]).length;
  $('message-queue').replaceChildren();
  if(conversation.queue?.length){
    const header=el('div','queue-header'),label=el('span',null,`${conversation.queue.length} queued ${conversation.queue.length===1?'message':'messages'}${conversation.queuePaused?' · Paused':''}`),toggle=el('button',null,conversation.queuePaused?'Resume':'Pause');
    toggle.onclick=()=>run(()=>api.updateQueue({conversationId:conversation.id,action:conversation.queuePaused?'resume':'pause'}));header.append(label,toggle);$('message-queue').append(header);
    for(const queued of conversation.queue){const row=el('div','queue-row'),text=el('span',null,queued.text),remove=el('button',null,'×');remove.setAttribute('aria-label','Remove queued message');remove.onclick=()=>run(()=>api.updateQueue({conversationId:conversation.id,id:queued.id,action:'remove'}));row.append(text,remove);$('message-queue').append(row);}
  }
  $('attachment-chips').replaceChildren(...(conversation.draftAttachments||[]).map(file=>{const chip=el('span','attachment-chip',file.name),remove=el('button',null,'×');remove.type='button';remove.setAttribute('aria-label',`Remove ${file.name}`);remove.onclick=()=>run(()=>api.removeAttachment({conversationId:conversation.id,path:file.path}));chip.append(remove);return chip;}));
  $('attachment-chips').hidden=!(conversation.draftAttachments||[]).length;
  renderAttention(conversation);
  renderMessages(bot, conversation); refreshComposer(); syncWillowStyleBar?.(); workspaceUI?.sync(); threadUI?.sync(); commandCenterUI?.sync();
  updateView();
}
function updateView() {
  if(homeVisible)workspaceUI?.hideForHome();
  const composing=!!threadUI?.composing;document.querySelector('main').classList.toggle('new-thread-composing',composing);document.querySelector('.topbar').hidden=composing;
  document.querySelector('.header-actions').hidden = homeVisible;
  $('bot-picker').hidden = !homeVisible;
  $('home-title').hidden = !homeVisible;
  $('edit-bot').hidden = homeVisible;
  $('share-conversation').hidden = homeVisible;
  $('messages').hidden = homeVisible||composing;
  document.querySelector('.composer-area').hidden = homeVisible;
  document.querySelector('main').classList.toggle('showing-bots', homeVisible);
  $('show-bots').setAttribute('aria-pressed', String(homeVisible));
}
function renderMessages(bot, conversation) {
  const container = $('messages'), stayBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 90;
  if (!conversation.messages.length) {
    container.replaceChildren(); return;
  }
  const expanded=new Set([...container.querySelectorAll('details[open][data-activity-id]')].map(node=>node.dataset.activityId));
  const nodes = conversation.messages.map((m, index) => {
    const signature=JSON.stringify(m)+(m.question?JSON.stringify([isStreaming(),conversation.messages.length]):'');
    const cached=messageViews.get(m.id);if(cached?.signature===signature)return cached.node;
    const item = el('article', `message ${m.role}`); item.dataset.messageId = m.id; item.dataset.status = m.status; item.dataset.kind = m.kind || 'chat';
    const speaker=m.botId?state.bots.find(b=>b.id===m.botId)||bot:bot;const content = el('div', 'message-content'); const provider = m.provider === 'demo' ? ' · local demo' : '';
    content.append(el('div', 'byline', m.role === 'user' ? (m.sourceScheduleRunId?'Scheduled · '+(m.sourceScheduleTitle||'Task'):'You') : speaker.name + provider));
    if (m.question && Array.isArray(m.question.options)) {
      const question = el('div','question-card');
      question.append(el('h2',null,m.content));
      const options = el('div', 'question-options');
      const hasLegacyCustom = m.question.options.at(-1)?.toLowerCase() === 'something else';
      const choices = hasLegacyCustom ? m.question.options.slice(0, -1) : m.question.options;
      const answered = conversation.messages.slice(index+1).some(message=>message.role==='user');
      for (const [index, option] of choices.entries()) {
        const button = el('button','question-option');button.disabled=answered||isStreaming();
        button.append(el('span','option-key',String.fromCharCode(65+index)),el('span',null,option));
        button.onclick = () => submitMessage(option);
        options.append(button);
      }
      if (m.question.custom || hasLegacyCustom) {
        const button=el('button','question-option custom-option');button.type='button';button.disabled=answered||isStreaming();
        button.append(el('span','option-key',String.fromCharCode(65+choices.length)),el('span',null,'Something else'));
        button.onclick=()=>$('prompt').focus();options.append(button);
      }
      question.append(options);
      content.append(question);
    } else {
      const text=m.content || '';
      if(text)content.append(m.role==='assistant'?renderMarkdown(text):el('div','message-body',text));
      if(m.content&&m.status!=='streaming'){
        const actions=el('div','message-actions'),copy=el('button',null,'Copy');copy.type='button';copy.setAttribute('aria-label','Copy message');
        copy.onclick=async()=>{await api.copyText(m.content);copy.textContent='Copied';};actions.append(copy);content.append(actions);
      }
    }
    if(m.attachments?.length){const attachments=el('div','attachment-chips');for(const f of m.attachments)attachments.append(el('span','attachment-chip',f.name));content.prepend(attachments);}
    if(m.activities?.some(a=>a.status==='approval'||a.status==='error')){const list=el('div','activity-list');for(const activity of m.activities.filter(a=>a.status==='approval'||a.status==='error')){const row=el('details','tool-activity');row.dataset.status=activity.status;row.dataset.activityId=activity.id;if(expanded.has(activity.id))row.open=true;const label=(activity.name||'Tool').replace(/^mcp__(?:gratis|composio)__/, '').replaceAll('_',' ');const summary=el('summary',null,`${label} · ${activity.status==='approval'?'Needs your approval':activity.status}`);const riskLevel=activity.input?.riskLevel;if(riskLevel)summary.append(el('span','cc-inline-risk',String(riskLevel)));row.append(summary);if(activity.input)row.append(el('pre',null,JSON.stringify(activity.input,null,2)));if(activity.detail)row.append(el('p',null,activity.detail));if(activity.status==='approval'){row.open=true;const isL3Plus=Boolean(activity.input?.visualTapRequired||['L3','L4'].includes(riskLevel)||String(activity.name||'').startsWith('QBAS'));const holds=Array.isArray(activity.input?.holds)?activity.input.holds:[];let overrideBox=null,reasonField=null;if(holds.length){const holdRow=el('div','cc-override-controls');const checkWrap=el('label','cc-override-check');overrideBox=el('input');overrideBox.type='checkbox';checkWrap.append(overrideBox,el('span',null,`Override hold (${holds.join(', ')})`));reasonField=el('input');reasonField.type='text';reasonField.placeholder='Reason required to override hold…';holdRow.append(checkWrap,reasonField);row.append(holdRow);}const actions=el('div','approval-actions');const allowLabel=isL3Plus?'L3+ Visual Tap':'Allow';for(const [text,allow] of [[allowLabel,true],['Deny',false]]){const button=el('button',allow?(isL3Plus?'cc-visual-tap-btn':'primary'):'quiet-button',text);button.type='button';button.onclick=()=>run(()=>api.respondApproval(overrideBox||reasonField?{id:activity.id,allow,overrideHolds:!!overrideBox?.checked,reason:reasonField?.value.trim()||''}:{id:activity.id,allow}));actions.append(button);}row.append(actions);}list.append(row);}content.append(list);}
    if (m.role === 'assistant' && m.status === 'complete' && ['claude','codex','gemini'].includes(m.provider) && m.usage) content.append(el('div', 'message-usage', `${m.provider==='codex'?'Codex':m.provider==='gemini'?'Gemini':'Claude'} · ${m.usage.model} · ${m.usage.outputTokens.toLocaleString()} output tokens`));
    if(m.status==='streaming'){const working=el('div','bot-working');working.setAttribute('role','status');working.setAttribute('aria-label',`${speaker.name} is working`);working.append(makeAvatar(speaker,false,`working-${m.id}`));const label=el('span','sr-only',m.phase==='setup'?'Creating your bot instructions':'Working');working.append(label);content.append(working);}
    if (m.status !== 'complete'&&m.status!=='streaming') {
      const status = el('div', 'message-state' + (m.status === 'error' ? ' error' : ''), m.status === 'streaming' ? (m.phase==='setup'?'Creating system prompt from your first message…':'Responding…') : m.error || 'Stopped');
      content.append(status);
      const retrySeat=m.sourceConversationId&&state.conversations.find(c=>c.id===m.sourceConversationId),canRetry=conversation.kind!=='group'||(m.kind==='team-reply'?retrySeat&&!retrySeat.inactiveTeamMember:!m.botId||m.botId===conversation.botId);
      if (canRetry&&m.pauseReason!=='computer'&&['error','cancelled'].includes(m.status) && (index === conversation.messages.length - 1||conversation.kind==='group')&&index>conversation.messages.findLastIndex(m=>m.role==='user')) { const retry = el('button', 'retry', 'Retry response'); retry.onclick = () => run(() => api.retry({ conversationId: conversation.id,messageId:m.id })); content.append(retry); }
    }
    item.append(content);messageViews.set(m.id,{signature,node:item});return item;
  });
  const activeIds=new Set(conversation.messages.map(m=>m.id));for(const id of messageViews.keys())if(!activeIds.has(id))messageViews.delete(id);
  const date = new Date(conversation.messages[0].createdAt);
  const dateLabel = date.toDateString() === new Date().toDateString() ? 'Today' : date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
  const stamp=`${dateLabel} ${date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}`;
  if(!dateView||dateView.textContent!==stamp)dateView=el('div','date-separator',stamp);
  reconcileChildren(container,[dateView,...nodes]);
  if (stayBottom || previousConversation !== conversation.id) container.scrollTop = container.scrollHeight;
}
function renderAttention(root){
  const banner=$('chat-attention'),chats=state.conversations.filter(c=>c.id===root.id||c.parentThreadId===root.id);
  const help=chats.find(c=>c.pendingComputerHelp||c.computerPause),approval=chats.find(c=>c.messages.some(m=>m.activities?.some(a=>a.status==='approval')));
  banner.replaceChildren();banner.hidden=!help&&!approval;if(banner.hidden)return;
  const bot=state.bots.find(b=>b.id===(help||approval).botId),label=el('span'),button=el('button','quiet-button');button.type='button';
  label.textContent=help?(help.computerPause?`${bot.name} is paused while you have control.`:`${bot.name} needs you: ${help.pendingComputerHelp.reason}`):`${bot.name} needs your approval.`;
  button.textContent=help?(help.computerPause?'Open computer':'Take control'):'Review';
  button.onclick=()=>{if(help)void workspaceUI.openComputerFor(help.id,{takeControl:!help.computerPause});else workspaceUI.openXray({reset:true});};banner.append(label,button);
}
function draftChanged() {
  if(threadUI?.composing){refreshComposer();return;}
  if (!state.activeConversationId) return;
  dirtyDraft = { conversationId: state.activeConversationId, text: $('prompt').value };
  clearTimeout(draftTimer); draftTimer = setTimeout(flushDraft, 300); refreshComposer();
}
async function flushDraft() {
  clearTimeout(draftTimer); const pending = dirtyDraft; if (!pending) return;
  dirtyDraft = null; await run(() => api.setDraft(pending));
}
async function navigate(fn) { if(workspaceUI&&await workspaceUI.beforeNavigate()===false)return;commandCenterUI?.close();threadUI?.cancel();voiceInput?.cancel(); selects.close(); await flushDraft(); const result = await run(fn); if (!result) return; homeVisible = false; updateView(); $('messages').scrollTop = $('messages').scrollHeight; $('prompt').focus(); }
$('prompt').addEventListener('input', draftChanged);
$('prompt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); } });
async function submitMessage(value=$('prompt').value) {
  const input=value.trim();if(!input||voiceInput?.active||submitting)return;
  const job={conversationId:state.activeConversationId,cancelled:false};submitting=job;
  const original=value;clearTimeout(draftTimer);dirtyDraft=null;$('prompt').value='';$('notice').hidden=true;refreshComposer();
  try{
    if(threadUI?.composing)job.conversationId=await threadUI.commit();
    if(job.cancelled){if(state.activeConversationId===job.conversationId&&!$('prompt').value){$('prompt').value=original;draftChanged();}return;}
    const result=await run(()=>api.send({conversationId:job.conversationId,text:input}));
    if(job.cancelled&&result)await run(()=>api.stop({conversationId:job.conversationId}));
    if(!result&&state.activeConversationId===job.conversationId&&!$('prompt').value){$('prompt').value=original;draftChanged();}
    if(result&&state.activeConversationId===job.conversationId)$('messages').scrollTop=$('messages').scrollHeight;
  }catch(error){notice(error);if(state.activeConversationId===job.conversationId&&!$('prompt').value){$('prompt').value=original;draftChanged();}}
  finally{if(submitting===job)submitting=null;refreshComposer();}
}
$('composer').onsubmit=e=>{e.preventDefault();return submitMessage();};
$('stop').onclick=()=>{if(submitting)submitting.cancelled=true;refreshComposer();return run(()=>api.stop({conversationId:submitting?.conversationId||state.activeConversationId}));};
$('conversations').onchange = e => navigate(() => api.selectConversation({ id: e.target.value }));
$('new-chat').onclick = async () => { await navigate(() => api.newConversation({ botId: state.activeBotId })); $('bot-dialog').close(); };
$('show-bots').onclick = async () => {commandCenterUI?.close();threadUI?.cancel(); await flushDraft(); voiceInput?.cancel(); selects.close(); homeVisible = true; updateView(); };
$('search-bots').onclick = () => { $('bot-filter').hidden = !$('bot-filter').hidden; if (!$('bot-filter').hidden) $('bot-filter').focus(); };
$('bot-filter').oninput = () => render(state);
$('workspace-profile').onclick = () => openSettings();
$('create-checkpoint').onclick=()=>run(async()=>{const path=await api.recoveryCheckpoint();$('recovery-status').textContent=path?'Recovery checkpoint saved. Open the recovery folder to find it.':'No saved workspace yet.';});
$('open-checkpoints').onclick=()=>run(()=>api.recoveryFolder());
$('export-workspace').onclick = () => run(() => api.exportData('workspace'));
$('share-conversation').onclick = () => run(() => api.exportData('conversation'));
$('attach-menu').onclick = () => run(()=>api.attachFiles({conversationId:state.activeConversationId}));
const effectiveBotProvider = (b = currentBot()) => b?.provider || state.settings.provider;
const botModelField = (provider = effectiveBotProvider()) => provider === 'codex' ? 'codexModel' : provider === 'gemini' ? 'geminiModel' : provider === 'local' ? 'localModel' : 'model';
$('chat-model').onchange = async () => {
  const previous = state.settings.model;
  const result = await run(() => api.updateBot({id:state.activeBotId,[botModelField()]:$('chat-model').value}));
  if (!result) $('chat-model').value = previous;
};
let sidebarDrag = null;
$('sidebar-resize').onpointerdown = e => { sidebarDrag = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); };
$('sidebar-resize').onpointermove = e => { if(sidebarDrag !== null) document.documentElement.style.setProperty('--sidebar-width',`${Math.max(240,Math.min(400,e.clientX))}px`); };
$('sidebar-resize').onpointerup = () => { sidebarDrag=null; };
$('sidebar-resize').onpointercancel = () => { sidebarDrag=null; };
function openBotDialog(edit = true) {
  voiceInput?.cancel(); selects.close();
  editingBot = edit ? currentBot().id : null; const bot = edit ? currentBot() : null;
  $('bot-dialog-title').textContent = edit ? 'Edit bot' : 'Create a bot'; $('save-bot').textContent = edit ? 'Save bot' : 'Create bot';
  $('bot-title').value = bot?.name || ''; $('bot-system').value = bot?.instructions || '';
  $('bot-user-template').value = bot?.userPromptTemplate || '{{message}}'; $('bot-user-template').setCustomValidity('');
  $('bot-provider').value = bot?.provider || '';
  const syncDialogModels = () => { const p = $('bot-provider').value || state.settings.provider; fillModels($('bot-model'), modelsForProvider(p), bot?.[botModelField(p)] || '', true); selects.sync(); };
  $('bot-provider').onchange = syncDialogModels;
  syncDialogModels();
  const normalizedCaps = { web: true, files: true, computer: false, connections: true, ...(bot?.capabilities || {}) };
  $('bot-memory').value=bot?.memory||''; for(const key of ['web','files','computer','connections'])$('bot-'+key).checked=normalizedCaps[key]===true;
  $('avatar-controls').hidden = !edit; $('bot-dialog').showModal(); selects.sync(); $('bot-title').focus();
}
const createBot = setupCreateBot({api,onCreated:next=>{commandCenterUI?.close();homeVisible=false;workspaceUI?.hideForHome();render(next);$('messages').scrollTop=$('messages').scrollHeight;$('prompt').focus();}});
$('new-bot').onclick = async () => {await flushDraft();voiceInput?.cancel();selects.close();createBot.open();}; $('edit-bot').onclick = () => {if(!threadUI?.showDetails())openBotDialog(true);};
$('bot-form').onsubmit = async e => { e.preventDefault(); const chosenProvider = $('bot-provider').value, targetProvider = chosenProvider || state.settings.provider; const value = { name: $('bot-title').value.trim(), instructions: $('bot-system').value, userPromptTemplate: $('bot-user-template').value, provider: chosenProvider, ...(targetProvider !== 'demo' ? { [botModelField(targetProvider)]: $('bot-model').value } : {}), memory:$('bot-memory').value, capabilities:Object.fromEntries(['web','files','computer','connections'].map(key=>[key,$('bot-'+key).checked])) };
  if (value.userPromptTemplate.trim() && !value.userPromptTemplate.includes('{{message}}')) { $('bot-user-template').setCustomValidity('Include {{message}} where your message should go.'); $('bot-user-template').reportValidity(); return; }
  if (editingBot) value.id = editingBot;
  await flushDraft(); const result = await run(() => editingBot ? api.updateBot(value) : api.createBot(value));
  if (result) { $('bot-dialog').close(); homeVisible = false; updateView(); $('prompt').focus(); }
};
$('create-first-bot').onclick = () => $('new-bot').click();
let deletingBotId = null, deletionPending = false;
function confirmDeleteBot(botId) {
  const bot = state.bots.find(b => b.id === botId); if (!bot) return;
  voiceInput?.cancel(); selects.close(); deletingBotId = botId;
  $('delete-bot-title').textContent = `Delete ${bot.name}?`;
  const count = state.conversations.filter(c => c.botId === botId).length;
  $('delete-bot-description').textContent = `This will permanently delete this bot and ${count === 1 ? 'its conversation' : `all ${count} of its conversations`}. This cannot be undone.`;
  $('delete-bot-error').hidden = true; $('delete-bot-dialog').showModal();
  $('cancel-delete-bot').focus();
}
async function openBotMenu(botId) {
  const action = await run(() => api.botMenu({id:botId}));
  if (action === 'delete') confirmDeleteBot(botId);
  if (action === 'duplicate') await run(()=>api.duplicateBot({id:botId}));
  if (action === 'pin') await run(()=>api.updateBot({id:botId,pinned:!state.bots.find(b=>b.id===botId)?.pinned}));
  if (action === 'edit') { await flushDraft(); const selected = await run(() => api.selectBot({id:botId})); if (selected) openBotDialog(true); }
}
$('delete-bot').onclick = () => confirmDeleteBot(editingBot);
$('delete-bot-dialog').addEventListener('cancel', event => { if (deletionPending) event.preventDefault(); });
$('delete-bot-form').onsubmit = async event => {
  event.preventDefault(); if (deletionPending || !deletingBotId) return;
  deletionPending = true;
  const dialog = $('delete-bot-dialog'); dialog.querySelectorAll('button').forEach(button => button.disabled = true);
  try {
    await flushDraft();
    const next = await api.deleteBot({id:deletingBotId});
    if (editingBot === deletingBotId) { $('bot-dialog').close(); editingBot = null; }
    deletingBotId = null; homeVisible = true; render(next); dialog.close();
  } catch (error) { $('delete-bot-error').textContent = error.message; $('delete-bot-error').hidden = false; }
  finally { deletionPending = false; dialog.querySelectorAll('button').forEach(button => button.disabled = false); }
};
$('bot-user-template').oninput = () => $('bot-user-template').setCustomValidity('');
document.querySelectorAll('.close-dialog').forEach(button => button.onclick = () => button.closest('dialog').close());
function openSettings() {
  voiceInput?.cancel(); selects.close();
  pendingProfileAvatar = state.settings.profileAvatarDataUrl || null; profilePhotoSequence++; renderProfilePhoto();
  $('profile-photo-error').hidden = true;
  $('profile-name').value = state.settings.displayName || '';
  $('provider').value = state.settings.provider; $('base-url').value = state.settings.baseUrl; $('model').value = state.settings.model;
  $('claude-model').value = state.settings.provider === 'claude' ? state.settings.model : state.settings.providerDefaults?.claude?.model||'sonnet';
  fillModels($('codex-model'),codexModels,state.settings.provider==='codex'?state.settings.model:state.settings.providerDefaults?.codex?.model);
  fillModels($('gemini-model'),geminiModels,state.settings.provider==='gemini'?state.settings.model:state.settings.providerDefaults?.gemini?.model||'gemini-4-neon');
  $('claude-effort').value = state.settings.provider==='claude'?state.settings.effort||'medium':state.settings.providerDefaults?.claude?.effort||'medium';
  syncCodexEffort(state.settings.provider==='codex'?state.settings.effort:state.settings.providerDefaults?.codex?.effort);
  syncGeminiEffort(state.settings.provider==='gemini'?state.settings.effort:state.settings.providerDefaults?.gemini?.effort||'high');
  for(const [key,value] of Object.entries({...DEFAULT_RUN_LIMITS,...state.settings.runLimits}))$('limit-'+key).value=value;
  $('voice-language').value = state.settings.voiceLanguage || 'en';
  $('claude-model').onchange();
  $('appearance').value = localStorage.getItem('orbit-appearance') || 'system'; $('provider').onchange(); $('settings-dialog').showModal(); selects.sync();
}
$('provider').onchange = () => { $('codex-options').hidden=$('provider').value!=='codex';if($('provider').value==='codex')void checkCodexConnection(); $('gemini-options').hidden=$('provider').value!=='gemini';if($('provider').value==='gemini')void checkGeminiConnection(); $('local-options').hidden = $('provider').value !== 'local'; $('claude-options').hidden = $('provider').value !== 'claude'; $('model').required = $('provider').value === 'local'; if ($('provider').value === 'claude') void checkClaudeConnection(); };
$('claude-model').onchange = () => { $('claude-effort').disabled = $('claude-model').value === 'haiku'; selects.sync(); };
async function checkClaudeConnection() {
  $('claude-status').textContent = 'Checking Claude sign-in…'; $('check-claude').disabled = true;
  try { claudeConnection = await api.claudeStatus(); $('claude-status').textContent = claudeConnection.message; if (state) render(state); }
  catch { $('claude-status').textContent = 'Could not check Claude. Try again.'; }
  finally { $('check-claude').disabled = false; }
}
$('check-claude').onclick = checkClaudeConnection;
function modelsForProvider(provider = effectiveBotProvider()){return provider==='codex'?codexModels:provider==='gemini'?geminiModels:provider==='local'?[{id:'qwen4-abliterated',name:'Qwen 4 abliterated (oMLX)'},...(state.settings.provider==='local'&&state.settings.model&&state.settings.model!=='qwen4-abliterated'?[{id:state.settings.model,name:state.settings.model}]:[])]:provider==='demo'?[]:[{id:'haiku',name:'Haiku'},{id:'sonnet',name:'Sonnet'},{id:'opus',name:'Opus'}];}
function fillModels(select,models,selected,inherit=false){
 const choices=[...(inherit?[{id:'',name:'Use app default'}]:[]),...models];
 if(selected&&!choices.some(m=>m.id===selected))choices.push({id:selected,name:selected});
 if(!choices.length)choices.push({id:'',name:'Check connection to load models'});
 const key=JSON.stringify(choices);if(select.dataset.models!==key){select.replaceChildren(...choices.map(m=>{const option=el('option',null,m.name);option.value=m.id;return option;}));select.dataset.models=key;}
 select.value=choices.some(m=>m.id===selected)?selected:(models.find(m=>m.isDefault)?.id||choices[0].id);select.disabled=!models.length&&!inherit;
}
function syncChatModels(bot){const p=effectiveBotProvider(bot),list=modelsForProvider(p),fallback=p===state.settings.provider?state.settings.model:(p==='gemini'?'gemini-4-neon':p==='claude'?'sonnet':p==='codex'?'gpt-5.4':p==='local'?'qwen4-abliterated':'');fillModels($('chat-model'),list,bot[botModelField(p)]||fallback);$('chat-model').disabled=isStreaming()||!list.length;}
function syncCodexEffort(preferred){
 const model=codexModels.find(m=>m.id===$('codex-model').value),efforts=model?.efforts?.length?model.efforts:['low','medium','high'];const selected=preferred||$('codex-effort').value||model?.defaultEffort;
 fillModels($('codex-effort'),efforts.map(id=>({id,name:{xhigh:'Extra high',max:'Maximum',ultra:'Ultra'}[id]||id[0].toUpperCase()+id.slice(1)})),efforts.includes(selected)?selected:model?.defaultEffort||efforts[0]);selects.sync();
}
$('codex-model').onchange=()=>syncCodexEffort();
async function checkCodexConnection(){
 if(codexLoading)return codexLoading;
 $('codex-status').textContent='Checking ChatGPT sign-in…';$('check-codex').disabled=true;
 codexLoading=(async()=>{try{codexConnection=await api.codexStatus();$('codex-status').textContent=codexConnection.message;if(codexConnection.signedIn){codexModels=await api.codexModels();const selected=$('codex-model').value|| (state.settings.provider==='codex'?state.settings.model:state.settings.providerDefaults?.codex?.model);fillModels($('codex-model'),codexModels,selected);syncCodexEffort();}if(state)render(state);}catch(error){$('codex-status').textContent=error.message||'Could not check Codex. Try again.';}finally{$('check-codex').disabled=false;codexLoading=null;selects.sync();}})();return codexLoading;
}
$('check-codex').onclick=checkCodexConnection;
function syncGeminiEffort(preferred){
 const model=geminiModels.find(m=>m.id===$('gemini-model').value),efforts=model?.efforts?.length?model.efforts:['low','medium','high'];const selected=preferred||$('gemini-effort').value||model?.defaultEffort;
 fillModels($('gemini-effort'),efforts.map(id=>({id,name:{xhigh:'Extra high',max:'Maximum',ultra:'Ultra'}[id]||id[0].toUpperCase()+id.slice(1)})),efforts.includes(selected)?selected:model?.defaultEffort||efforts[0]);selects.sync();
}
$('gemini-model').onchange=()=>syncGeminiEffort();
async function checkGeminiConnection(){
 if(geminiLoading)return geminiLoading;
 $('gemini-status').textContent='Checking Antigravity / Google AI Ultra sign-in…';$('check-gemini').disabled=true;
 geminiLoading=(async()=>{try{geminiConnection=await api.geminiStatus();$('gemini-status').textContent=geminiConnection.message;const loaded=await api.geminiModels();if(Array.isArray(loaded)&&loaded.length){geminiModels=loaded;const selected=$('gemini-model').value||(state.settings.provider==='gemini'?state.settings.model:state.settings.providerDefaults?.gemini?.model||'gemini-4-neon');fillModels($('gemini-model'),geminiModels,selected);syncGeminiEffort();}if(state)render(state);}catch(error){$('gemini-status').textContent=error.message||'Could not check Gemini. Try again.';}finally{$('check-gemini').disabled=false;geminiLoading=null;selects.sync();}})();return geminiLoading;
}
$('check-gemini').onclick=checkGeminiConnection;
$('settings-button').onclick = openSettings; $('configure-backend').onclick = openSettings;
$('settings-form').onsubmit = async e => { e.preventDefault();
  const providerChoice = $('provider').value;
  const chosenModel = providerChoice === 'claude' ? $('claude-model').value : providerChoice === 'codex' ? $('codex-model').value : providerChoice === 'gemini' ? $('gemini-model').value : $('model').value.trim();
  const chosenEffort = providerChoice === 'codex' ? $('codex-effort').value : providerChoice === 'gemini' ? $('gemini-effort').value : $('claude-effort').value;
  const result = await run(() => api.updateSettings({ runLimits:Object.fromEntries(Object.keys(DEFAULT_RUN_LIMITS).map(key=>[key,Number($('limit-'+key).value)])),profileAvatarDataUrl: pendingProfileAvatar, displayName: $('profile-name').value.trim(), provider: providerChoice, baseUrl: $('base-url').value.trim(), model: chosenModel, effort: chosenEffort, voiceCleanup: true, voiceLanguage: $('voice-language').value }));
  if (result) { localStorage.setItem('orbit-appearance', $('appearance').value); applyTheme(await api.systemDark()); $('settings-dialog').close(); }
};
function applyTheme(systemDark) { const choice = localStorage.getItem('orbit-appearance') || 'system'; document.documentElement.dataset.theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice; if (state) render(state); }
api.onTheme(applyTheme); applyTheme(await api.systemDark());
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); openSettings(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); navigate(() => api.newConversation({botId:state.activeBotId})); }
});
window.addEventListener('blur', flushDraft);
api.onClosing(async () => { voiceInput?.cancel(); try { await flushDraft(); } finally { await api.readyToClose(); } });
let willowTargetChoice = localStorage.getItem('qbai-willow-target') || 'auto';
let willowKindChoice = localStorage.getItem('qbai-willow-kind') || 'auto';
let willowCopyTimer = null;

function activeWorkspacePanelKey() {
  if (!$('command-center-drawer')?.hidden) return 'command-center';
  if (!$('work-panel')?.hidden) {
    if (!$('workspace-t3')?.hidden) return 't3';
    if (!$('workspace-schedules')?.hidden) return 'schedules';
  }
  return '';
}

function resolveComposerWillow() {
  const input = $('prompt');
  const start = input ? input.selectionStart || 0 : 0;
  const end = input ? input.selectionEnd || 0 : 0;
  const selectedText = input && end > start ? input.value.slice(start, end) : '';
  const conversation = state?.conversations?.find(c => c.id === state.activeConversationId) || null;
  const bot = state?.bots?.find(b => b.id === (conversation?.botId || state?.activeBotId)) || null;
  const activePanel = activeWorkspacePanelKey();
  const resolved = resolveWillowStyle({
    targetId: willowTargetChoice,
    kind: willowKindChoice,
    hasSelection: Boolean(selectedText.trim()),
    conversation,
    bot,
    activePanel,
  });
  return { ...resolved, start, end, selectedText, activePanel };
}

function syncWillowStyleBar() {
  const targetSelect = $('willow-target-select');
  const badge = $('willow-active-badge');
  if (!targetSelect || !badge) return;
  if (targetSelect.value !== willowTargetChoice) targetSelect.value = willowTargetChoice;
  for (const [choice, btnId] of [['auto', 'willow-kind-auto'], ['prompt', 'willow-kind-prompt'], ['edit', 'willow-kind-edit']]) {
    const btn = $(btnId);
    if (btn) btn.setAttribute('aria-pressed', String(willowKindChoice === choice));
  }
  const { style, selectedText } = resolveComposerWillow();
  badge.dataset.kind = style.kind;

  // Live Wave 2 Presence Orb & Commitment Detector
  const promptVal = $('prompt')?.value || '';
  let detectedCommitments = [];
  try {
    detectedCommitments = extractCommitmentsForQb(promptVal);
  } catch {
    detectedCommitments = [];
  }
  const stageBtn = $('willow-stage-commitments');
  if (stageBtn) {
    stageBtn.hidden = detectedCommitments.length === 0;
    if (detectedCommitments.length > 0 && stageBtn.dataset.copied !== 'true') {
      stageBtn.textContent = `Stage ${detectedCommitments.length} Commitment${detectedCommitments.length === 1 ? '' : 's'} (QB :9700)`;
    }
  }
  const presenceBtn = $('show-quick-ask');
  const presenceLabel = $('qbai-presence-label');
  if (presenceBtn && presenceLabel) {
    const pState = derivePresenceState({
      voiceActive: Boolean(voiceInput?.active),
      streaming: isStreaming(),
      dueCommitments: detectedCommitments.length,
    });
    presenceBtn.dataset.presence = pState.id;
    presenceLabel.textContent =
      pState.id === 'listening'
        ? 'QB.ai · Listening'
        : pState.id === 'thinking'
          ? 'QB.ai · Synthesizing'
          : pState.id === 'commitment-due'
            ? 'QB.ai · Commitment Ready'
            : 'QB.ai · Quick-Ask';
  }

  if ($('willow-copy-style')?.dataset.copied === 'true') return;
  const selHint = style.kind === 'edit' && selectedText.trim() ? ` · ${selectedText.length} chars selected` : '';
  badge.textContent = `${style.name}${selHint}`;
}

if ($('willow-target-select')) {
  $('willow-target-select').onchange = e => {
    willowTargetChoice = e.target.value || 'auto';
    localStorage.setItem('qbai-willow-target', willowTargetChoice);
    syncWillowStyleBar();
  };
}
for (const [choice, btnId] of [['auto', 'willow-kind-auto'], ['prompt', 'willow-kind-prompt'], ['edit', 'willow-kind-edit']]) {
  const btn = $(btnId);
  if (btn) {
    btn.onclick = () => {
      willowKindChoice = choice;
      localStorage.setItem('qbai-willow-kind', willowKindChoice);
      syncWillowStyleBar();
    };
  }
}
for (const ev of ['select', 'keyup', 'mouseup', 'input', 'focus']) {
  $('prompt')?.addEventListener(ev, () => syncWillowStyleBar());
}
if ($('willow-copy-style')) {
  $('willow-copy-style').onclick = async () => {
    const btn = $('willow-copy-style');
    const badge = $('willow-active-badge');
    const { style } = resolveComposerWillow();
    try {
      await api.copyText(style.willowStyleBlock);
      clearTimeout(willowCopyTimer);
      btn.dataset.copied = 'true';
      btn.textContent = 'Copied!';
      if (badge) badge.textContent = `Copied ${style.name} rules to clipboard`;
      willowCopyTimer = setTimeout(() => {
        btn.dataset.copied = 'false';
        btn.textContent = 'Copy Style';
        syncWillowStyleBar();
      }, 2000);
    } catch (error) {
      notice(error);
    }
  };
}
if ($('willow-stage-commitments')) {
  $('willow-stage-commitments').onclick = async () => {
    const btn = $('willow-stage-commitments');
    const badge = $('willow-active-badge');
    try {
      const res = await api.stageCommitments({ text: $('prompt')?.value || '' });
      btn.dataset.copied = 'true';
      btn.textContent = `Staged ${res.count} via QB (:9700)!`;
      if (badge) badge.textContent = `Staged ${res.count} draft commitment(s) via QB (:9700)`;
      setTimeout(() => {
        btn.dataset.copied = 'false';
        syncWillowStyleBar();
      }, 2200);
    } catch (error) {
      notice(error);
    }
  };
}

function openQuickAskCapsule() {
  const dlg = $('quick-ask-dialog');
  if (!dlg || dlg.open) return;
  const seatSelect = $('quick-ask-seat');
  if (seatSelect && state?.bots?.length) {
    seatSelect.replaceChildren(
      ...state.bots.map(b => {
        const opt = document.createElement('option');
        opt.value = b.id;
        opt.textContent = b.name;
        opt.selected = b.id === state.activeBotId;
        return opt;
      }),
    );
  }
  const savedLook = localStorage.getItem('qbai-presence-look') || 'titanium-hex';
  if ($('quick-ask-look')) $('quick-ask-look').value = savedLook;
  if ($('quick-ask-error')) $('quick-ask-error').hidden = true;
  if ($('quick-ask-input')) $('quick-ask-input').value = '';
  dlg.showModal();
  $('quick-ask-input')?.focus();
}

if ($('show-quick-ask')) {
  $('show-quick-ask').onclick = () => openQuickAskCapsule();
}
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'Space') {
    event.preventDefault();
    if ($('quick-ask-dialog')?.open) $('quick-ask-dialog').close();
    else openQuickAskCapsule();
  }
});
$('quick-ask-look')?.addEventListener('change', e => {
  localStorage.setItem('qbai-presence-look', e.target.value || 'titanium-hex');
});
$('quick-ask-input')?.addEventListener('input', () => {
  const text = $('quick-ask-input').value;
  const seatId = $('quick-ask-seat')?.value;
  const targetBot = state?.bots?.find(b => b.id === seatId) || null;
  const preview = $('quick-ask-preview');
  if (!preview) return;
  if (!text.trim()) {
    preview.textContent = 'Willow Prompt Style active · Zero background launchctl daemons.';
    return;
  }
  try {
    const instant = parseInstantCommand(text, { platform: 'darwin' });
    if (instant) {
      preview.textContent = `Rung 1 Zero-LLM Instant Command ($0 tokens) -> ${instant.kind}${instant.chord ? ` (${instant.chord})` : instant.targetApp ? ` (${instant.targetApp})` : ''}`;
      return;
    }
    const prepared = prepareNotchQuickAsk(text, {
      targetSeat: targetBot?.name || 'Qu3bii (QB)',
      bot: targetBot,
    });
    preview.textContent = `${prepared.willowStyleName} -> ${prepared.styledPrompt}`;
  } catch (err) {
    preview.textContent = String(err?.message || err);
  }
});
$('quick-ask-input')?.addEventListener('keydown', event => {
  // Freefall-style Return-Key Send Guard: plain Enter inserts newline; Cmd/Ctrl+Enter dispatches.
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    $('quick-ask-form')?.requestSubmit();
  }
});
$('quick-ask-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const errEl = $('quick-ask-error');
  if (errEl) errEl.hidden = true;
  try {
    const seatId = $('quick-ask-seat')?.value || state?.activeBotId;
    const targetBot = state?.bots?.find(b => b.id === seatId) || null;
    const prepared = prepareNotchQuickAsk($('quick-ask-input')?.value || '', {
      targetSeat: targetBot?.name || 'Qu3bii (QB)',
      bot: targetBot,
    });
    $('quick-ask-dialog')?.close();
    commandCenterUI?.close();
    if (seatId && seatId !== state?.activeBotId) {
      await navigate(() => api.selectBot({ id: seatId }));
    }
    homeVisible = false;
    updateView();
    await submitMessage(prepared.styledPrompt);
  } catch (err) {
    if (errEl) {
      errEl.textContent = String(err?.message || err);
      errEl.hidden = false;
    }
  }
});

voiceInput = setupVoiceInput({
  api, notice, isBusy: isStreaming, onStateChange: refreshComposer,
  getContext: () => {
    const current = resolveComposerWillow();
    return {
      conversationId: state.activeConversationId,
      start: current.start,
      end: current.end,
      selectedText: current.selectedText,
      willowStyleId: current.style.id,
      willowTargetId: current.target.id,
      willowKind: current.style.kind,
      activePanel: current.activePanel,
    };
  },
  insertText: (text, context, result) => {
    if (state.activeConversationId !== context.conversationId) { notice('The conversation changed before dictation finished.'); return false; }
    const input = $('prompt'), before = input.value.slice(0, context.start), after = input.value.slice(context.end);
    const replaceInPlace = Boolean(result?.willowStyle?.replaceSelection && context.end > context.start);
    const inserted = replaceInPlace
      ? text
      : `${before && !/\s$/.test(before) ? ' ' : ''}${text}${after && !/^\s/.test(after) ? ' ' : ''}`;
    input.value = before + inserted + after; draftChanged();
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(before.length + inserted.length, before.length + inserted.length);
      syncWillowStyleBar();
    }, 0);
    return true;
  },
});

function setProfileImage(container,url) {
  if(url){const image=el('img');image.alt='';image.src=url;container.replaceChildren(image);}
  else {const icon=el('i');icon.dataset.icon='person';renderIcon(icon,'person');container.replaceChildren(icon);}
}
function renderProfilePhoto(){setProfileImage($('profile-photo-preview'),pendingProfileAvatar);$('remove-profile-photo').hidden=!pendingProfileAvatar;}
async function chooseProfilePhoto(){
  const sequence=++profilePhotoSequence;$('profile-photo-error').hidden=true;
  try {
    const image=await api.pickImage({kind:'profile'});
    if(!image||sequence!==profilePhotoSequence||!$('settings-dialog').open)return;
    avatarTarget={kind:'profile'};resetAvatar();await chooseSource(image.dataUrl,image.fileName);
    if(sequence!==profilePhotoSequence||!$('settings-dialog').open)return;
    if(!avatarImage)throw new Error($('avatar-error').textContent||'Could not open that image.');
    $('avatar-dialog-title').textContent='Profile photo';$('apply-avatar').textContent='Use photo';$('avatar-dialog').showModal();
  }catch(error){if(sequence===profilePhotoSequence){$('profile-photo-error').textContent=error.message;$('profile-photo-error').hidden=false;}}
}
$('profile-photo').onclick=chooseProfilePhoto;$('change-profile-photo').onclick=chooseProfilePhoto;
$('remove-profile-photo').onclick=()=>{pendingProfileAvatar=null;renderProfilePhoto();};
$('settings-dialog').addEventListener('close',()=>{profilePhotoSequence++;if(avatarTarget?.kind==='profile'&&$('avatar-dialog').open)$('avatar-dialog').close();});

function resetAvatar() { avatarSource = null; avatarImage = null; avatarCrop = null; pointer = null; imageSequence++; $('drop-label').hidden = false; $('apply-avatar').disabled = true; $('avatar-error').textContent = ''; $('crop-canvas').getContext('2d').clearRect(0,0,288,288); }
$('edit-avatar').onclick = () => { avatarTarget={kind:'bot',botId:editingBot}; resetAvatar(); $('avatar-dialog-title').textContent='Bot avatar'; $('apply-avatar').textContent='Use avatar'; $('avatar-dialog').showModal(); };
$('remove-avatar').onclick = () => run(() => api.updateBot({ id: editingBot, avatarDataUrl: null }));
function loadImage(dataUrl) { return new Promise((resolve,reject) => { const image = new Image(); image.onload = () => image.naturalWidth && image.naturalHeight ? resolve(image) : reject(new Error('This image has no dimensions.')); image.onerror = () => reject(new Error('This image could not be decoded.')); image.src = dataUrl; }); }
async function chooseSource(dataUrl, fileName) {
  const seq = ++imageSequence; $('avatar-error').textContent = '';
  try {
    const source = await loadImage(dataUrl); if (seq !== imageSequence) return;
    const size = resizeDimensions(source.naturalWidth, source.naturalHeight), canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source,0,0,size.width,size.height);
    const image = await loadImage(canvas.toDataURL('image/png')); if (seq !== imageSequence) return;
    avatarImage = image; avatarSource = size; avatarCrop = initialCrop(size.width,size.height);
    $('image-info').textContent = `${fileName} · ${size.width} × ${size.height} working image · 256 × 256 PNG output`;
    $('drop-label').hidden = true; $('apply-avatar').disabled = false; drawAvatar();
  } catch (error) { if (seq === imageSequence) $('avatar-error').textContent = error.message; }
}
function drawAvatar() {
  if (!avatarImage) return; const ctx = $('crop-canvas').getContext('2d'), rect = cropRect(avatarSource.width,avatarSource.height,avatarCrop);
  ctx.clearRect(0,0,288,288); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(avatarImage,rect.x,rect.y,rect.width,rect.height,0,0,288,288);
  $('zoom').value = avatarCrop.zoom; $('zoom-value').value = `${Number(avatarCrop.zoom).toFixed(1)}×`;
}
function avatarPng() {
  if (!avatarImage) throw new Error('Choose an image first.'); const canvas = document.createElement('canvas'); canvas.width = canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d'), r = cropRect(avatarSource.width,avatarSource.height,avatarCrop); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(avatarImage,r.x,r.y,r.width,r.height,0,0,OUTPUT_SIZE,OUTPUT_SIZE); return canvas.toDataURL('image/png');
}
$('choose-image').onclick = async () => { try { const image = await api.pickImage({kind:avatarTarget?.kind||'bot'}); if (image) await chooseSource(image.dataUrl,image.fileName); } catch (error) { $('avatar-error').textContent = error.message; } };
$('zoom').oninput = e => { if (!avatarSource) return; avatarCrop = normalizeCrop(avatarSource.width,avatarSource.height,{...avatarCrop,zoom:Number(e.target.value)}); drawAvatar(); };
$('center-image').onclick = () => { if (avatarSource) { avatarCrop = initialCrop(avatarSource.width,avatarSource.height); drawAvatar(); } };
$('export-avatar').onclick = async () => { try { await api.exportImage(avatarPng()); } catch (e) { $('avatar-error').textContent = e.message; } };
$('apply-avatar').onclick = async () => {
  if(avatarTarget?.kind==='profile') {
    if($('settings-dialog').open){pendingProfileAvatar=avatarPng();renderProfilePhoto();}
    $('avatar-dialog').close();$('change-profile-photo').focus();return;
  }
  const result=await run(()=>api.updateBot({id:avatarTarget?.botId||editingBot,avatarDataUrl:avatarPng()}));
  if(result)$('avatar-dialog').close();
};
$('dropzone').onpointerdown = e => { if (!avatarSource) return; pointer = { id:e.pointerId,x:e.clientX,y:e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); };
$('dropzone').onpointermove = e => { if (!pointer || pointer.id !== e.pointerId) return; avatarCrop = panCrop(avatarSource.width,avatarSource.height,avatarCrop,e.clientX-pointer.x,e.clientY-pointer.y,288); pointer.x=e.clientX;pointer.y=e.clientY;drawAvatar(); };
$('dropzone').onpointerup = () => { pointer = null; }; $('dropzone').onpointercancel = () => { pointer = null; };
async function fromFile(file) {
  if (!file) return; if (!file.type.startsWith('image/')) { $('avatar-error').textContent = 'Choose an image file.'; return; }
  if (file.size > MAX_IMAGE_BYTES) { $('avatar-error').textContent = 'Choose an image smaller than 25 MB.'; return; }
  try { const dataUrl = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); }); await chooseSource(dataUrl,file.name); } catch { $('avatar-error').textContent = 'Could not read this image.'; }
}
$('dropzone').ondragover = e => { e.preventDefault(); $('dropzone').classList.add('dragover'); };
$('dropzone').ondragleave = () => $('dropzone').classList.remove('dragover');
$('dropzone').ondrop = e => { e.preventDefault(); $('dropzone').classList.remove('dragover'); fromFile(e.dataTransfer.files[0]); };
$('avatar-dialog').addEventListener('paste', e => { if (e.target.matches('input,textarea')) return; const item = [...e.clipboardData.items].find(x => x.type.startsWith('image/')); if (item) { e.preventDefault(); fromFile(item.getAsFile()); } });
$('avatar-dialog').addEventListener('close', () => { imageSequence++; pointer = null; });
workspaceUI=setupWorkspace({api,getState:()=>state,run,avatar:bot=>makeAvatar(bot,false,'workspace'),onOpenSource:id=>navigate(()=>api.selectConversation({id}))});
commandCenterUI=setupCommandCenter({api,getState:()=>state,onSelectBot:id=>navigate(()=>api.selectBot({id})),onCloseWorkspace:()=>workspaceUI?.hideForHome()});
for(const id of ['show-files','show-memory','show-t3','show-xray','show-computer'])$(id)?.addEventListener('click',()=>commandCenterUI?.close(),true);
setupMessaging({api,getState:()=>state});
selects.refresh();
threadUI=setupThreads({api,getState:()=>state,navigate,avatar:(bot,location='thread')=>makeAvatar(bot,false,location),onCreated:render,onDeleted:render,beforeDelete:async conversationId=>{if(conversationId===state.activeConversationId){voiceInput?.cancel();selects.close();}await flushDraft();},beforeCompose:async()=>{commandCenterUI?.close();voiceInput?.cancel();selects.close();await flushDraft();return workspaceUI.beforeNavigate();},onModeChange:()=>{homeVisible=false;updateView();refreshComposer();},onError:notice});
setupMentions({getState:()=>state});
setupComposerMenu({api:{...api,attachFiles:async value=>{const conversationId=threadUI.composing?await threadUI.commit():value.conversationId;return api.attachFiles({conversationId});}},getState:()=>state,run,workspace:{...workspaceUI,openSchedules:async()=>{try{commandCenterUI?.close();if(threadUI.composing)await threadUI.commit();workspaceUI.openSchedules();}catch(error){notice(error);}},openComputer:async options=>{try{commandCenterUI?.close();if(threadUI.composing)await threadUI.commit();workspaceUI.openComputer(options);}catch(error){notice(error);}}}});
const edition=await api.edition();$('home-title').textContent=edition.name;document.title=edition.name;document.documentElement.dataset.edition=edition.id;$('app-build').textContent=`${edition.name} ${edition.version} · ${edition.platform} ${edition.arch}`;
api.onState(render); await run(async () => api.snapshot()); if (state.settings.provider === 'claude') void checkClaudeConnection();if(state.settings.provider==='codex')void checkCodexConnection();if(state.settings.provider==='gemini'||state.bots.some(b=>b.provider==='gemini'))void checkGeminiConnection(); $('prompt').focus();
