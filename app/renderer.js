// Capture renderer failures before feature cards and their polling start. A
// synchronous error in one of those optional sections used to stop this file
// before the installation picker and saved configuration were initialized.
window.addEventListener('error', (event) => {
  const message = event?.error?.stack || event?.message || 'Unknown renderer error';
  console.error('[renderer] uncaught error:', message);
  const box = document.getElementById('error-msg');
  if (box) {
    box.textContent = `App startup error: ${event?.message || message}`;
    box.style.display = 'block';
  }
});
const themeBtn = document.getElementById('theme-toggle');
let openEmbeddedSetting = null;
if (themeBtn) {
  const themeStore = { get: () => { try { return localStorage.getItem('aio-theme') || 'classic'; } catch (_) { return 'classic'; } }, set: v => { try { localStorage.setItem('aio-theme', v); } catch (_) {} } };
  const paintTheme = v => { document.body.dataset.theme = v; themeBtn.textContent = v === 'modern' ? '◐ Modern' : '◑ Classic'; };
  paintTheme(themeStore.get());
  themeBtn.addEventListener('click', () => { const v = document.body.dataset.theme === 'modern' ? 'classic' : 'modern'; themeStore.set(v); paintTheme(v); });
}
{
  const panes = {
    setup: { title:'Before the race', help:'Set event stages, points, and AI ownership before launching.', intro:'Set up your stages, season points and AI ownership before the race.', cards:['stage-card','season-card','ai-ownership-card','track-settings-card','dynamic-track-card','racelab-card','racelab-career-card','modsites-card'] },
    driving: { title:'AI & race control', help:'Choose how the AI races, manages fuel, follows lanes and uses add-ons.', intro:'These controls affect driver behavior and strategy, regardless of which add-on provides them.', cards:['ai-card','aie-card','superspeedway-card','ssl-card','racelab-lines-card','racelab-traffic-card','racelab-rivals-card','racelab-tires-card'] },
    'race-day': { title:'During the race', help:'Control live race coverage, information panels and race presentation.', intro:'Open the live director, broadcast tools and race information displays.', cards:['rv-card','tv-director-card','pitassist-card','haptics-card'] },
    appearance: { title:'Graphics & appearance', help:'Change overlay layout, series graphics and visual effects.', intro:'Personalize what the broadcast looks like and how the game renders it.', cards:['layout-card','series-editor-card','racelab-damage-card','rubber-card','drawcall-card'] },
  };
  const source = document.querySelector('.feature-grid');
  const cards = [...document.querySelectorAll('.feature-grid .feature-card')];
  const paneNodes = {};
  for (const [key,g] of Object.entries(panes)) {
    const pane=document.createElement('section'); pane.className='home-pane'; pane.dataset.pane=key;
    const heading=document.createElement('h2'); heading.className='modern-pane-title'; heading.textContent=g.title;
    const intro=document.createElement('p'); intro.className='pane-intro'; intro.textContent=g.intro;
    const grid=document.createElement('div'); grid.className='feature-grid';
    const settings=document.createElement('div'); settings.className='modern-settings';
    pane.append(heading,intro,grid,settings); source.appendChild(pane); paneNodes[key]=pane;
    for(const id of g.cards){ const card=document.getElementById(id); if(card) grid.appendChild(card); }
  }
  for(const card of cards) if(!card.parentElement?.closest('.home-pane')) paneNodes.appearance.querySelector('.feature-grid').appendChild(card);
  source.classList.add('task-organized');
  const settingPages = {
    stages: ['Stage plan & cautions','stagerace.html'], season: ['Season points & standings','season.html'],
    aimod: ['AI pit strategy, fuel & crew chief','aimod.html'], ownership: ['AI behavior ownership','ai-ownership.html'], trackSettings: ['Settings for each track','track-settings.html'], dynamicTrack: ['Dynamic pavement, tires & AI grooves','dynamic-track.html'],
    superspeedway: ['Drafting lanes & superspeedway behavior','superspeedway.html'], aiEnhanced: ['AI Enhanced: on/off, engine & log','aie.html?only=overview,adv'],
    aieModes: ['AI Enhanced: special modes & awareness','aie.html?only=modes,aware'], aieEnv: ['AI Enhanced: grip & rubber','aie.html?only=env'],
    aieLap: ['AI Enhanced: lap files & editor (with walls)','aie.html?only=lap'], aiePresets: ['AI Enhanced: presets, INI files & race triggers','aie.html?only=presets,ini,race'],
    aiTweaks: ['AI behavior adjustments','ai.html'], raceLab: ['RaceLab: game, launch & feature switches','racelab.html?only=main,modules,log'],
    raceLabTires: ['RaceLab: tire failures','racelab.html?only=tires'], raceLabDamage: ['RaceLab: crash damage & soft body','racelab.html?only=damage'],
    raceLabTraffic: ['RaceLab: on-track safety & traffic','racelab.html?only=traffic'], raceLabLines: ['RaceLab: passing & protected rows','racelab.html?only=lines'],
    raceLabRivals: ['RaceLab: allies & rivals','racelab.html?only=rivals'], raceLabCareer: ['RaceLab: careers','racelab.html?only=career'],
    raceVision: ['RaceVision broadcast controls','director.html'], tvDirector: ['Driver info & race stats','driver-info.html'],
    layout: ['Overlay layout & placement','layout.html'], series: ['Series graphics & assets','series-editor.html'],
    rubber: ['Dynamic tire rubber effect','rubber.html'], drawCalls: ['Game graphics performance','drawcall.html'],
    pitAssist: ['Pit & Keys: pit page keys, launch options & time log (NRAssistant)','pitassist.html'], haptics: ['Haptic feedback: controller rumble & bass shaker (SimHub ShakeIt style)','haptics.html'], modSites: ['Mod download sites','modsites.html'],
  };
  const placement = {
    setup:['stages','season','ownership','trackSettings','dynamicTrack','raceLab','raceLabCareer','modSites'],
    driving:['aimod','aiTweaks','aiEnhanced','aieModes','aieEnv','aieLap','aiePresets','superspeedway','raceLabLines','raceLabTraffic','raceLabRivals','raceLabTires'],
    'race-day':['raceVision','tvDirector','pitAssist','haptics'], appearance:['layout','series','raceLabDamage','rubber','drawCalls'],
  };
  for(const [paneKey,keys] of Object.entries(placement)) for(const key of keys){
    const [label,file]=settingPages[key], details=document.createElement('details'); details.className='modern-setting'; details.dataset.setting=key;
    const summary=document.createElement('summary'); summary.textContent=label;
    const frame=document.createElement('iframe'); frame.title=label; frame.loading='lazy'; frame.dataset.src=file; frame.setAttribute('allow','clipboard-read; clipboard-write');
    details.append(summary,frame); paneNodes[paneKey].querySelector('.modern-settings').appendChild(details);
    details.addEventListener('toggle',()=>{
      if(!details.open || frame.src) return;
      frame.src=frame.dataset.src;
      frame.addEventListener('load',()=>{
        try{
          const doc=frame.contentDocument, style=doc.createElement('style');
          style.textContent='html,body{height:auto!important;min-height:0!important;overflow:visible!important;background:transparent!important}body{margin:0!important}body>header{display:none!important}#app,#main{height:auto!important;min-height:0!important}main,.page,section{height:auto!important;max-height:none!important;overflow:visible!important}.page{max-width:none!important}#close,#close-btn,#exit-btn,#cancel-btn{display:none!important}'
            // the page header is hidden here, so a tab bar that sticks below it (top: 49px) would sit on top of the first setting
            +'.tabs,nav.tabs{position:static!important;top:auto!important}';
          doc.head.appendChild(style);
          if(key==='aiTweaks'){
            const openAimod=doc.getElementById('am-open');
            openAimod?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();openEmbeddedSetting('aimod');},true);
          }
          // size the frame to the page's content: the body, not the root (the root is never shorter than the frame), re-measured when the
          // content changes size or a tab / section is switched
          const resize=()=>{try{frame.style.height=Math.max(520,Math.min(8000,Math.ceil(doc.body.scrollHeight)+24))+'px'}catch(_){}};
          let resizeTimer=0; const scheduleResize=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,120);};
          new ResizeObserver(scheduleResize).observe(doc.body);
          new MutationObserver(scheduleResize).observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','open','style']});
          resize(); setTimeout(resize,250); setTimeout(resize,900);
        }catch(err){console.warn('[settings] embedded page sizing:',err);frame.style.height='780px';}
      },{once:true});
    });
  }
  openEmbeddedSetting = key => {
    const detail=document.querySelector(`.modern-setting[data-setting="${key}"]`);
    if(!detail)return false;
    const pane=detail.closest('.home-pane'); selectHome(pane.dataset.pane); detail.open=true;
    setTimeout(()=>detail.scrollIntoView({behavior:'smooth',block:'start'}),80); return true;
  };
  const selectHome = key => {
    if(!panes[key]) key='setup';
    document.querySelectorAll('.home-workflow').forEach(b=>b.classList.toggle('on',b.dataset.home===key));
    Object.entries(paneNodes).forEach(([k,p])=>p.hidden=k!==key);
    const title=document.getElementById('home-section-title'), help=document.getElementById('home-section-help');
    if(title) title.textContent=key==='setup'&&document.body.dataset.theme==='modern'?'Before launch':panes[key].title;
    if(help) help.textContent=key==='setup'&&document.body.dataset.theme==='modern'?'Configure the race format, scoring and AI systems before launching NR2003.':panes[key].help;
    try{localStorage.setItem('aio-home-section',key)}catch(_){}
  };
  document.querySelectorAll('.home-workflow').forEach(b=>b.addEventListener('click',()=>selectHome(b.dataset.home)));
  let selected='setup'; try{selected=localStorage.getItem('aio-home-section')||selected}catch(_){}
  selected=({ai:'driving',broadcast:'race-day',customize:'appearance'})[selected]||selected;   // the names saved by 1.0.21
  if(!panes[selected]) selected='setup';
  const paintModeLabels=()=>{
    const setupButton=document.querySelector('.home-workflow[data-home="setup"]');
    if(setupButton)setupButton.textContent=document.body.dataset.theme==='modern'?'Before launch':'Before the race';
    if(selected==='setup'){
      if(titleRef)titleRef.textContent=document.body.dataset.theme==='modern'?'Before launch':'Before the race';
      const intro=paneNodes.setup.querySelector('.pane-intro');
      if(intro)intro.textContent=document.body.dataset.theme==='modern'?'First choose your NR2003 install, player and series above. Then configure the race format, scoring and AI systems here before you launch.':panes.setup.intro;
    }
  };
  const titleRef=document.getElementById('home-section-title');
  themeBtn?.addEventListener('click',()=>setTimeout(paintModeLabels,0));
  paintModeLabels();
  selectHome(selected);

  // Search is organized around the user's task and setting language, then opens
  // the existing page that owns the control. It is intentionally not a mod list.
  const entries = [
    ['Stage plan, cautions and stage endings','stage-card','stages','stages stage racing stage length stage caution stage end caution laps yellow flag'],
    ['Season points, standings and scoring rules','season-card','season','season championship points standings scoring formula race results stage points chase allies rivals racelab aimod relationships ledger feud count this race'],
    ['AI control priority and behavior ownership','ai-ownership-card','ownership','priority ownership control ai enhanced aimod racelab protected lines field'],
    ['Settings saved for each track','track-settings-card','trackSettings','track settings per track profile daytona talladega folder save load preset'],
    ['Dynamic Track surface, tire heat and AI groove choices','dynamic-track-card','dynamicTrack','dynamic track patch pavement heating cooling tire heat speed loss ratio groove wear surface temperature'],
    ['Fuel mileage, pit windows and crew chief strategy','ai-card','aimod','fuel mileage fuel pit strategy pit window crew chief tire chassis repairs strategy'],
    ['Superspeedway lanes and drafting behavior','superspeedway-card','superspeedway','superspeedway daytona talladega atlanta track_type draft lanes lane speed pull out pack racing'],
    ['AI Enhanced startup and tool settings','aie-card','aiEnhanced','ai enhanced startup launch'],
    ['AI Enhanced lane presets','aie-card','aiEnhanced','ai enhanced presets awareness lane preset'],
    ['RaceLab game EXE, renderer and launch','racelab-card','raceLab','racelab launch exe renderer feature switches log'],
    ['Passing and protected drafting rows','racelab-lines-card','raceLabLines','racelab protected lines rows passing aggression late race attacks'],
    ['Slower cars yield and traffic safety','racelab-traffic-card','raceLabTraffic','racelab traffic yield safety awareness'],
    ['Allies, rivals and driver relationships','racelab-rivals-card','raceLabRivals','racelab rivals allies relationships grudges'],
    ['Tire failures and blowouts','racelab-tires-card','raceLabTires','racelab tire failures blowout wear'],
    ['Crash damage, panels and soft body','racelab-damage-card','raceLabDamage','racelab crash damage panels soft body wheels pit repairs'],
    ['RaceLab careers','racelab-career-card','raceLabCareer','racelab career'],
    ['AI Enhanced lap file editor and walls','aie-card','aieLap','ai enhanced lap file editor lp minrace maxrace walls'],
    ['AI Enhanced special modes and awareness','aie-card','aieModes','ai enhanced multigroove tandem side draft single pack pit adjustments awareness self spins'],
    ['AI Enhanced grip and rubber','aie-card','aieEnv','ai enhanced grip rubber random rubber'],
    ['AI Enhanced presets, INI files and race triggers','aie-card','aiePresets','ai enhanced presets ini papy_ai race triggers'],
    ['Broadcast camera director and RaceVision controls','rv-card','raceVision','racevision broadcast camera director replay tv focus'],
    ['Driver info, race stats and live standings panels','tv-director-card','tvDirector','driver info race stats standings ticker overlay as they run banner'],
    ['Overlay position, size, opacity and profiles','layout-card','layout','overlay layout position size scale opacity profile'],
    ['Car numbers, series colors, logos and driver images','series-editor-card','series','series graphics number colors logo headshots driver images'],
    ['Tire rubber visual effect','rubber-card','rubber','rubber tire paint visual reshade'],
    ['Game graphics draw-call patch','drawcall-card','drawCalls','graphics draw call renderer crash high poly'],
    ['Pit & Keys: F11 / F12 pit pages, button saving, roof flaps, time log','pitassist-card','pitAssist','nrassistant pit service control f11 f12 button saving wheel buttons roof flaps steering ratio player time log ctrl numpad minus endurance'],
    ['Haptic feedback: Xbox / PlayStation rumble and bass shaker (SimHub ShakeIt style)','haptics-card','haptics','haptics haptic feedback rumble vibration force shaker bass shaker buttkicker tactile simhub shakeit xbox xinput playstation dualshock dualsense ps4 ps5 controller'],
    ['Mod download sites: cars, tracks, paint schemes, tools','modsites-card','modSites','mods download sites links cars carsets tracks paint schemes templates tools guides forums leagues'],
    ['Gauge dashboard and leader board overlays (SimHub)','layout-card','layout','simhub dashboard gauges rpm oil water fuel volts leader board leaderboard overlay beto carlos'],
  ];
  const search=document.getElementById('settings-search'), results=document.getElementById('settings-results');
  const closeResults=()=>results.classList.remove('open');
  const renderResults=()=>{
    const q=(search.value||'').trim().toLowerCase(); results.replaceChildren();
    if(!q){closeResults();return;}
    const words=q.split(/\s+/).filter(Boolean);
    const matches=entries.map(([label,id,setting,terms])=>({label,id,setting,score:words.reduce((n,w)=>n+((label+' '+terms).toLowerCase().includes(w)?1:0),0)})).filter(x=>x.score===words.length).slice(0,8);
    if(!matches.length){const empty=document.createElement('div');empty.className='settings-result';empty.textContent='No matching settings. Try a broader term.';results.appendChild(empty);}
    for(const m of matches){const b=document.createElement('button');b.className='settings-result';b.type='button';b.innerHTML=`<strong>${m.label}</strong><small>Open settings</small>`;b.addEventListener('click',()=>{if(document.body.dataset.theme==='modern')openEmbeddedSetting?.(m.setting);else{const card=document.getElementById(m.id), pane=card?.closest('.home-pane');if(pane){selectHome(pane.dataset.pane);card.click();}}closeResults();search.value='';});results.appendChild(b);}
    results.classList.add('open');
  };
  search?.addEventListener('input',renderResults); search?.addEventListener('focus',renderResults);
  document.addEventListener('click',e=>{if(!e.target.closest('.settings-search'))closeResults();});
  search?.addEventListener('keydown',e=>{if(e.key==='Escape')closeResults();if(e.key==='Enter'){const first=results.querySelector('button.settings-result');first?.click();}});
}
window.addEventListener('unhandledrejection', (event) => {
  const message = event?.reason?.stack || event?.reason?.message || String(event?.reason || 'Unknown rejection');
  console.error('[renderer] unhandled rejection:', message);
  const box = document.getElementById('error-msg');
  if (box) {
    box.textContent = `App startup error: ${event?.reason?.message || message}`;
    box.style.display = 'block';
  }
});

// ── Elements ───────────────────────────────────────────────────────────────
const bridgeDot      = document.getElementById('bridge-dot');
const shimDot        = document.getElementById('shim-dot');
const nr2003Path     = document.getElementById('nr2003-path');
const browseBtn      = document.getElementById('browse-btn');
const playerSelect   = document.getElementById('player-select');
const seriesSelect   = document.getElementById('series-select');
const refreshBtn     = document.getElementById('refresh-btn');
const profileSelect  = document.getElementById('profile-select');
const newProfileBtn  = document.getElementById('new-profile-btn');
const renProfileBtn  = document.getElementById('ren-profile-btn');
const delProfileBtn  = document.getElementById('del-profile-btn');
const layoutBtn      = document.getElementById('layout-card');  // now a card not a button
const seriesEditorBtn = document.getElementById('series-editor-card');
const driverInfoBtn = document.getElementById('driver-info-card');
const championshipBtn  = document.getElementById('championship-card');
const launchBtn      = document.getElementById('launch-btn');
const errorMsg       = document.getElementById('error-msg');

// New design status labels
const bridgeStatusLabel = document.getElementById('bridge-status-label');
const shimStatusLabel   = document.getElementById('shim-status-label');
const playerStatusLabel = document.getElementById('player-status-label');
const nr2003StatusLabel = document.getElementById('nr2003-status-label');
const stageCard         = document.getElementById('stage-card');
const stageBadge        = document.getElementById('stage-badge');
const stageDesc         = document.getElementById('stage-desc');
const stageCta          = document.getElementById('stage-cta');

// ── State ──────────────────────────────────────────────────────────────────
let config = {};

// ── Helpers ────────────────────────────────────────────────────────────────
function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.style.display = 'block';
  setTimeout(() => { errorMsg.style.display = 'none'; }, 4000);
}

function updateLaunchBtn() {
  const hasNr2003  = !!config.nr2003_exe;
  const hasPlayer  = !!config.playerFolder;
  launchBtn.disabled = !hasNr2003 || !hasPlayer;

  if (nr2003StatusLabel) {
    nr2003StatusLabel.className = hasNr2003 ? 'status-ready' : 'status-missing';
  }
  if (playerStatusLabel) {
    playerStatusLabel.className = hasPlayer ? 'status-ready' : 'status-missing';
  }
}

// Keep the install selection usable even if an unrelated feature card fails
// during startup. These declarations are function-scoped and safe to call here.
if (browseBtn) {
  browseBtn.addEventListener('click', async () => {
    browseBtn.disabled = true;
    try {
      const p = await window.shl.browseNR2003();
      if (p && typeof p === 'object' && p.error) throw new Error(p.error);
      if (p) {
        config.nr2003_exe = p;
        nr2003Path.textContent = p;
        nr2003Path.classList.add('set');
        updateLaunchBtn();
        await loadPlayers();
      }
    } catch (e) {
      showError(`Could not open the NR2003 picker: ${e?.message || e}`);
      console.error('[renderer] NR2003 picker failed:', e);
    } finally {
      browseBtn.disabled = false;
    }
  });
}

// Start loading persisted settings before optional feature-card code runs.
// init() is a declaration, so it is available here despite appearing below.
init().catch((err) => {
  console.error('[renderer] init() failed:', err);
  showError('Startup failed: ' + (err?.message || String(err)));
});

// Layout card click
if (layoutBtn) {
  layoutBtn.addEventListener('click', () => window.shl.openLayout());
  seriesEditorBtn?.addEventListener('click', () => window.shl.openSeriesEditor());
  document.getElementById('tv-director-card')?.addEventListener('click', () => window.shl.openMobileTab(''));   // the web app, on the tab it was last left on
  championshipBtn?.addEventListener('click',  () => window.shl.openChampionshipWindow());
}

// Stage card click — opens stage racing window
if (stageCard) {
  stageCard.addEventListener('click', () => window.shl.openStageRaceWindow());
}

// AIMOD settings card opens the AIMOD settings page directly in both Classic and Modern themes.
const aiCard = document.getElementById('ai-card');
if (aiCard) {
  aiCard.addEventListener('click', () => window.shl.openAimodWindow());
  const aiBadge = document.getElementById('ai-badge');
  const aiDesc  = document.getElementById('ai-desc');
  const paintAi = (s, am) => {
    let label = 'OFF', cls = 'feat-badge stage-off', text = 'AIMOD pit strategy (built in) + AI Editing tweaks';
    const live = !!(am && am.enabled && !am.note);
    if (live) { label = am.dryRun ? 'AIMOD TEST' : 'AIMOD ON'; cls = 'feat-badge stage-on'; text = am.dryRun ? 'AIMOD pit strategy is running in read-only test mode' : 'AIMOD is running the AI pit strategy'; }
    else if (am && am.note) { label = 'PAUSED'; text = am.note; }
    if (s && s.config && s.config.enabled && s.attached && s.build && s.build.ok) text += ' \u00b7 tweaks ' + (s.dryRun ? 'in test mode' : 'active');
    aiBadge.textContent = label; aiBadge.className = cls; aiDesc.textContent = text;
    aiCard.classList.toggle('active', live);
  };
  const pollAi = () => Promise.all([
    window.shl.ai.getState().catch(() => null),
    window.shl.aimod.getState().catch(() => null),
  ]).then(([s, am]) => paintAi(s, am));
  pollAi(); setInterval(pollAi, 2000);
}

const trackSettingsCard = document.getElementById('track-settings-card');
if (trackSettingsCard && window.shl.openTrackSettingsWindow) {
  trackSettingsCard.addEventListener('click', () => window.shl.openTrackSettingsWindow());
  const tsBadge = document.getElementById('track-settings-badge'), tsDesc = document.getElementById('track-settings-desc');
  const pollTs = async () => {
    try {
      const s = await window.shl.trackSettings.state();
      if (tsBadge) { tsBadge.textContent = s.active ? 'TRACK SET' : 'GENERAL'; tsBadge.className = 'feat-badge ' + (s.active ? 'stage-on' : 'layout-on'); }
      if (tsDesc) tsDesc.textContent = s.active ? 'Using the settings saved for ' + (s.activeName || s.active) : (s.tracks.length ? s.tracks.length + ' track' + (s.tracks.length > 1 ? 's have' : ' has') + ' saved settings' : 'Save your settings for one track folder; they load by themselves at that track');
    } catch (e) { /* next poll */ }
  };
  pollTs(); setInterval(pollTs, 3000);
}

const dynamicTrackCard = document.getElementById('dynamic-track-card');
if (dynamicTrackCard && window.shl.dynamicTrack) {
  dynamicTrackCard.addEventListener('click', () => {
    if (document.body.dataset.theme === 'modern') openEmbeddedSetting?.('dynamicTrack');
    else window.shl.openDynamicTrackWindow();
  });
  const badge = document.getElementById('dynamic-track-badge'), desc = document.getElementById('dynamic-track-desc');
  const paint = (s) => {
    if (!s) return;
    const compatible = !!(s.sourceInspection && s.sourceInspection.ok);
    if (badge) {
      badge.textContent = s.enabled ? 'ON' : compatible ? 'READY' : 'CHECK EXE';
      badge.className = 'feat-badge ' + (s.enabled ? 'stage-on' : compatible ? 'layout-on' : 'stage-off');
    }
    if (desc) desc.textContent = s.enabled ? 'Dynamic surface selected for the next launch' : compatible ? 'Create a separate patched copy; keep the original game EXE intact' : (s.sourceInspection?.message || 'Choose and check an NR2003 executable');
    dynamicTrackCard.classList.toggle('active', !!s.enabled);
  };
  const poll = () => window.shl.dynamicTrack.state().then(paint).catch(() => {});
  poll(); setInterval(poll, 5000);
}

const aiOwnershipCard = document.getElementById('ai-ownership-card');
if (aiOwnershipCard && window.shl.openAiOwnershipWindow) {
  aiOwnershipCard.addEventListener('click', () => window.shl.openAiOwnershipWindow());
}

// SuperSpeedWay Adjustments card
const ssCard = document.getElementById('superspeedway-card');
if (ssCard && window.shl.openSuperspeedwayWindow && window.shl.draftLines) {
  ssCard.addEventListener('click', () => window.shl.openSuperspeedwayWindow());
  const ssBadge = document.getElementById('superspeedway-badge'), ssDesc = document.getElementById('superspeedway-desc');
  const paintSs = (d) => {
    const s = d && d.settings; if (!s) return;
    const L = s.lanes || {}, rnd = !!(L.random && L.random.on);
    const lanesOn = !!(L.enabled && ['bottom', 'middle', 'top'].some(k => L[k] && L[k].on && (L[k].pct > 0 || rnd)));
    const parts = [s.enabled ? 'draft lines' : '', s.pullOutOn ? 'pull-out boost' : '', s.pass && s.pass.on ? 'passing boost' : '',
      lanesOn ? (rnd ? 'random lane boost' : 'lane boost') : ''].filter(Boolean);
    const on = parts.length > 0;
    ssBadge.textContent = d.active ? 'ACTIVE' : on ? 'ON' : 'OFF';
    ssBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    ssDesc.textContent = !on ? 'Superspeedways (track_type 4): draft lines, pull-out, passing and lane speed boosts' : d.active ? 'Active at ' + d.track + ': ' + parts.join(', ') : 'On at superspeedways (track_type 4): ' + parts.join(', ');
    ssCard.classList.toggle('active', on);
  };
  const pollSs = () => window.shl.draftLines.state().then(paintSs).catch(() => {});
  pollSs(); setInterval(pollSs, 4000);
}
// AI Enhanced card
const rlCard = document.getElementById('racelab-card');
if (rlCard && window.shl.racelab) {
  rlCard.addEventListener('click', () => window.shl.openRaceLabWindow('main,modules,log'));
  const parts = { 'racelab-tires-card': ['tires', 'raceLabTires'], 'racelab-damage-card': ['damage', 'raceLabDamage'], 'racelab-traffic-card': ['traffic', 'raceLabTraffic'],
    'racelab-lines-card': ['lines', 'raceLabLines'], 'racelab-rivals-card': ['rivals', 'raceLabRivals'], 'racelab-career-card': ['career', 'raceLabCareer'] };
  for (const [id, [tab, key]] of Object.entries(parts)) {
    const c = document.getElementById(id); if (!c) continue;
    c.addEventListener('click', () => { if (!(document.body.dataset.theme === 'modern' && typeof openEmbeddedSetting === 'function' && openEmbeddedSetting(key))) window.shl.openRaceLabWindow(tab); });
  }
  const rlBadge = document.getElementById('racelab-badge'), rlDesc = document.getElementById('racelab-desc');
  const paintRl = (s) => {
    const on = !!(s && s.enabled && s.found);
    rlBadge.textContent = !s || !s.found ? 'NOT FOUND' : s.active ? 'RUNNING' : on ? 'ON' : 'OFF';
    rlBadge.className = 'feat-badge ' + (on || (s && s.active) ? 'stage-on' : 'stage-off');
    rlDesc.textContent = !s || !s.found ? "Choose RaceLab's folder: tire failures, crash panels & soft body, traffic, drafting rows, allies / rivals, Career"
      : s.active ? 'Running in the game (' + (s.bodyMode || '') + ')' : on ? 'Starts with NR2003 (' + (s.bodyMode || '') + ')' : 'Not launched with NR2003';
    rlCard.classList.toggle('active', on);
    for (const id of ['racelab-tires-card', 'racelab-damage-card', 'racelab-traffic-card', 'racelab-lines-card', 'racelab-rivals-card', 'racelab-career-card']) {
      const b = document.getElementById(id.replace('-card', '-badge')), c = document.getElementById(id);
      if (b) { b.textContent = !s || !s.found ? 'NOT FOUND' : on ? 'RACELAB ON' : 'RACELAB OFF'; b.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off'); }
      if (c) c.classList.toggle('active', on);
    }
  };
  const pollRl = () => window.shl.racelab.state().then(paintRl).catch(() => {});
  pollRl(); setInterval(pollRl, 4000);
}
// Dynamic Rubber card
const rbCard = document.getElementById('rubber-card');
if (rbCard && window.shl.rubber) {
  rbCard.addEventListener('click', () => window.shl.rubber.openWindow());
  const rbBadge = document.getElementById('rubber-badge'), rbDesc = document.getElementById('rubber-desc');
  const paintRb = (s) => {
    const on = !!(s && s.ok && s.installed && s.enabled);
    rbBadge.textContent = !s || !s.ok ? 'NOT SET UP' : !s.installed ? 'NOT INSTALLED' : on ? 'ON' : 'OFF';
    rbBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    rbDesc.textContent = !s || !s.ok ? 'Tire rubber builds up on every car\'s paint as the race goes on' : !s.installed ? 'Not installed: open to install it (ReShade add-on)' : on ? 'On: rubber builds up on the cars during a race' : 'Installed, switched off';
    rbCard.classList.toggle('active', on);
  };
  const pollRb = () => window.shl.rubber.state().then(paintRb).catch(() => {});
  pollRb(); setInterval(pollRb, 6000);
}
// Crew Tablet card
const ctCard = document.getElementById('crewtablet-card');
if (ctCard && window.shl.crewtablet) {
  ctCard.addEventListener('click', () => window.shl.crewtablet.openWindow());
  const ctBadge = document.getElementById('crewtablet-badge'), ctDesc = document.getElementById('crewtablet-desc');
  const paintCt = (s) => {
    const on = !!(s && s.ok && s.installed && s.enabled);
    ctBadge.textContent = !s || !s.ok ? 'NOT SET UP' : !s.installed ? 'NOT INSTALLED' : on ? 'ON' : 'OFF';
    ctBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    ctDesc.textContent = !s || !s.ok ? 'A crew chief\'s tablet in your pit stall: timing, tires, run data and setup changes' : !s.installed ? 'Not installed: open to install it (ReShade add-on)' : on ? 'On: request it in your pit stall in practice, happy hour or testing' : 'Installed, switched off';
    ctCard.classList.toggle('active', on);
  };
  const pollCt = () => window.shl.crewtablet.status().then(paintCt).catch(() => {});
  pollCt(); setInterval(pollCt, 6000);
}
// Draw Call Increase card
const dcCard = document.getElementById('drawcall-card');
if (dcCard && window.shl.drawCall) {
  dcCard.addEventListener('click', () => window.shl.drawCall.openWindow());
  const dcBadge = document.getElementById('drawcall-badge'), dcDesc = document.getElementById('drawcall-desc');
  const paintDc = (s) => {
    const on = !!(s && s.ok && s.status === 'on');
    dcBadge.textContent = !s || !s.ok ? 'NOT SET UP' : s.status === 'on' ? 'ON' : s.status === 'off' ? 'OFF' : 'N/A';
    dcBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    dcDesc.textContent = !s || !s.ok || s.status === 'off' ? 'Bigger renderer draw buffers: no crash on high-poly wrecks and car bodies'
      : s.status === 'on' ? (s.opengl ? 'On, but the game is set to OpenGL, which does not use it' : 'On: 32,768-vertex draw buffers') : 'This rend_dxg.dll does not fit the patch';
    dcCard.classList.toggle('active', on);
  };
  const pollDc = () => window.shl.drawCall.state().then(paintDc).catch(() => {});
  pollDc(); setInterval(pollDc, 8000);
}
// Pit & Keys card (NRAssistant built in)
const paCard = document.getElementById('pitassist-card');
if (paCard && window.shl.pitAssist) {
  paCard.addEventListener('click', () => {
    if (document.body.dataset.theme === 'modern') openEmbeddedSetting?.('pitAssist');
    else window.shl.pitAssist.openWindow();
  });
  const paBadge = document.getElementById('pitassist-badge'), paDesc = document.getElementById('pitassist-desc');
  const paintPa = (s) => {
    if (!s) return;
    const k = s.cfg.keys, on = s.keys.wanted;
    const parts = [k.flip && k.pages.length ? 'F11/F12 pages' : '', k.saving ? 'button saving' : '', k.kill ? 'Ctrl+NumMinus x5' : ''].filter(Boolean);
    paBadge.textContent = on ? (s.running && s.keys.state === 'on' ? 'WORKING' : 'ON') : 'OFF';
    paBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    paDesc.textContent = on ? 'Keys: ' + parts.join(', ') + (s.roofFlapsNext ? ' · roof flaps off next race' : '')
      : 'F11 / F12 pit page flipping, button saving, player and roof flap options, time log';
    paCard.classList.toggle('active', on);
  };
  window.shl.pitAssist.onChanged(paintPa);
  const pollPa = () => window.shl.pitAssist.state().then(paintPa).catch(() => {});
  pollPa(); setInterval(pollPa, 8000);
}
// Haptic feedback card
const hfCard = document.getElementById('haptics-card');
if (hfCard && window.shl.haptics) {
  hfCard.addEventListener('click', () => {
    if (document.body.dataset.theme === 'modern') openEmbeddedSetting?.('haptics');
    else window.shl.haptics.openWindow();
  });
  const hfBadge = document.getElementById('haptics-badge'), hfDesc = document.getElementById('haptics-desc');
  const paintHf = (s) => {
    if (!s) return;
    const c = s.cfg, outs = [c.xinput.on ? 'Xbox' : '', c.playstation.on ? 'PlayStation' : '', c.shaker.on ? 'bass shaker' : ''].filter(Boolean);
    const on = c.on && outs.length > 0;
    hfBadge.textContent = on ? (s.status && s.status.active ? 'WORKING' : 'ON') : 'OFF';
    hfBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
    hfDesc.textContent = on ? 'Feel your car on: ' + outs.join(', ') : 'SimHub ShakeIt style rumble for Xbox / PlayStation controllers and a bass shaker';
    hfCard.classList.toggle('active', on);
  };
  window.shl.haptics.onChanged(paintHf);
  const pollHf = () => window.shl.haptics.state().then(paintHf).catch(() => {});
  pollHf(); setInterval(pollHf, 8000);
}
// Mod download sites card
const msCard = document.getElementById('modsites-card');
if (msCard && window.shl.modSites) {
  msCard.addEventListener('click', () => {
    if (document.body.dataset.theme === 'modern') openEmbeddedSetting?.('modSites');
    else window.shl.modSites.openWindow();
  });
  window.shl.modSites.list().then((d) => { const b = document.getElementById('modsites-badge'); if (b && d) b.textContent = d.sites.length + ' SITES'; }).catch(() => {});
}
const aieCard = document.getElementById('aie-card');
if (aieCard && window.shl.aie) {
  aieCard.addEventListener('click', () => window.shl.aie.openWindow());
  const aieBadge = document.getElementById('aie-badge'), aieDesc = document.getElementById('aie-desc');
  // built in (1.0.71): the card shows the built-in engine; with the original program chosen, its start-up as before
  const paintAie = (s, eng) => {
    if (eng && eng.engine === 'builtin') {
      const on = !!(s && s.enabled), act = (s && s.modulesActive) || [];
      aieBadge.textContent = !on ? 'OFF' : !s.attached ? 'ON' : s.dryRun ? 'TEST MODE' : 'ACTIVE'; aieBadge.className = 'feat-badge ' + (on ? 'stage-on' : 'stage-off');
      aieDesc.textContent = !on ? 'Built in: special modes, grip & rubber, lap file editor' : !s.attached ? 'Built in: waits for NR2003' : (act.length ? 'Running: ' + act.join(', ') : 'Attached: no special mode running') + (s.track ? ' at ' + s.track : '');
      aieCard.classList.toggle('active', on); return;
    }
    const on = !!(s && s.onStart);
    aieBadge.textContent = s && s.running ? 'RUNNING' : (on ? 'ON START' : 'OFF'); aieBadge.className = 'feat-badge ' + (on || (s && s.running) ? 'stage-on' : 'stage-off');
    aieDesc.textContent = on ? 'The AI Enhanced program starts with All In One NR2003' : 'Launch the AI Enhanced program with All In One NR2003';
    aieCard.classList.toggle('active', on);
  };
  const pollAie = () => window.shl.aie.engineGet().then((eng) => (eng.engine === 'builtin' ? window.shl.aie.getState() : window.shl.aie.launchGet()).then((s) => paintAie(s, eng))).catch(() => {});
  pollAie(); setInterval(pollAie, 2500);
}

// Superspeedway Lines card
const sslCard = document.getElementById('ssl-card');
if (sslCard && window.shl.ssline) {
  sslCard.addEventListener('click', () => window.shl.ssline.openWindow());
  const sslBadge = document.getElementById('ssl-badge'), sslDesc = document.getElementById('ssl-desc');
  const paintSsl = (s) => {
    let label = 'OFF', cls = 'feat-badge stage-off', text = 'AI hold drafting grooves at Daytona & Talladega';
    if (s && s.enabled) {
      cls = 'feat-badge stage-on';
      if (s.note) { label = 'PAUSED'; text = s.note; }
      else if (s.foreign && !s.sharing) { label = 'PAUSED'; text = 'Another program is moving the race line (AI Enhanced MultiGroove?)'; }
      else if (!s.attached) { label = 'WAITING'; text = 'Waiting for NR2003'; }
      else if (!s.eligible) { label = 'IDLE'; text = s.track ? s.track + ': not a superspeedway' : 'No track loaded'; }
      else if (s.lines.state !== 'found') { label = 'SCANNING'; text = s.track + ': finding the lap lines'; }
      else if (!s.green) { label = s.dryRun ? 'TEST' : 'READY'; text = s.track + ': waiting for green'; }
      else { label = s.dryRun ? 'TEST' : (s.sharing ? 'SHARING' : 'LIVE'); const c = (s.stats && s.stats.cars) || [0, 0, 0]; text = (s.sharing ? 'With ' + (s.foreignWho || 'AI Enhanced') + ' - grooves: ' : 'Grooves: ') + c.slice(0, s.lanes).join(' / ') + ' cars, ' + ((s.stats && s.stats.passes) || 0) + ' passes'; }
    }
    sslBadge.textContent = label; sslBadge.className = cls; sslDesc.textContent = text;
    sslCard.classList.toggle('active', !!(s && s.enabled));
  };
  const pollSsl = () => window.shl.ssline.getState().then(paintSsl).catch(() => {});
  pollSsl(); setInterval(pollSsl, 2000);
}

// RaceVision is the built-in TV director; the standalone RaceVision.exe is optional.
const rvCard = document.getElementById('rv-card');
if (rvCard) {
  rvCard.addEventListener('click', () => window.shl.tv.openWindow());
  const rvBadge = document.getElementById('rv-badge');
  const rvDesc  = document.getElementById('rv-desc');
  const paintTv = (s) => {
    let label = 'OFF', cls = 'feat-badge stage-off', text = 'Built-in TV director: cameras, broadcast graphics, phone remote';
    if (s && s.enabled) {
      label = s.note ? 'PAUSED' : (s.attached ? (s.dryRun ? 'TEST' : 'LIVE') : 'WAITING'); cls = 'feat-badge stage-on';
      const c = s.director && s.director.cur;
      text = s.note || (c ? 'On TV: #' + ((s.field.find(x => x.slot === c.slot) || {}).num || c.slot) + ' (' + c.kind + ')' : (s.attached ? 'Director is watching the race' : 'Waiting for NR2003'));
    }
    rvBadge.textContent = label; rvBadge.className = cls; rvDesc.textContent = text;
    rvCard.classList.toggle('active', !!(s && s.enabled));
  };
  const pollTv = () => window.shl.tv.getState().then(paintTv).catch(() => {});
  pollTv(); setInterval(pollTv, 2500);
}

const companionsCard = document.getElementById('companions-card');
if (companionsCard) companionsCard.addEventListener('click', () => window.shl.openCompanionsWindow());

// Season tracker card — opens the season manager; status comes from the
// season server's event stream (same feed the season overlay uses)
const seasonCard = document.getElementById('season-card');
if (seasonCard) {
  seasonCard.addEventListener('click', () => window.shl.openSeasonWindow());
  const badge = document.getElementById('season-badge');
  const desc  = document.getElementById('season-desc');
  const paint = (st) => {
    if (!st || !st.season) {
      badge.textContent = 'NO SEASON'; badge.className = 'feat-badge stage-off';
      desc.textContent  = 'Create a season to track points, stage points & The Chase';
      seasonCard.classList.remove('active');
      if (relBox) relBox.style.display = 'none';
      return;
    }
    const s = st.standings || {};
    const lead = s.leader ? `${s.leader.name} leads (${s.leader.points})` : 'No races yet';
    const racing = st.tracker && st.tracker.phase === 'racing';
    badge.textContent = st.requireArm && st.enabled ? (st.armed ? (racing ? 'COUNTING' : 'NEXT RACE COUNTS') : 'NOT COUNTING') : (racing ? 'LIVE' : (st.enabled ? 'TRACKING' : 'PAUSED'));
    badge.className = 'feat-badge ' + (st.enabled && (!st.requireArm || st.armed) ? 'stage-on' : 'stage-off');
    desc.innerHTML = `<b>${st.season.name}</b><br>Race ${s.racesRun || 0}/${s.totalRaces || '?'} — ${lead}`;
    seasonCard.classList.toggle('active', !!st.enabled);
    if (armBtn) {
      armBtn.style.display = st.requireArm && st.enabled ? '' : 'none';
      armBtn.textContent = st.armed ? '✔ This race counts — cancel' : (racing ? 'Count this race' : 'Count the next race');
      armBtn.dataset.armed = st.armed ? '1' : '';
    }
    // the season's allies & rivals (RaceLab / AIMOD) and whether RaceLab's run now
    if (relBox) {
      relBox.style.display = '';
      if (document.activeElement !== relSel) relSel.value = st.season.relations || 'aimod';
      relStatus.textContent = (st.relations && st.relations.text) || '';
      if (intSel && st.intensity) { if (document.activeElement !== intSel) intSel.value = st.intensity.on ? 'on' : 'off'; intStatus.textContent = st.intensity.text || ''; }
    }
  };
  const relBox = document.getElementById('season-rel'), relSel = document.getElementById('season-rel-system'), relStatus = document.getElementById('season-rel-status');
  const intSel = document.getElementById('season-int'), intStatus = document.getElementById('season-int-status');
  if (intSel) intSel.addEventListener('change', async () => {
    const r = await window.shl.season.setIntensity({ on: intSel.value === 'on' });
    if (r && r.ok === false) alert(r.error || 'Could not change it');
  });
  if (relBox) {
    relBox.addEventListener('click', (ev) => ev.stopPropagation());
    relSel.addEventListener('change', async () => {
      const r = await window.shl.season.setRelations({ system: relSel.value });
      if (r && r.ok === false) alert(r.error || 'Could not change it');
    });
  }
  // a race counts for the season only when the user activates it (Season Manager option, on by default)
  const armBtn = document.getElementById('season-arm');
  if (armBtn) armBtn.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const r = await window.shl.season.arm(!armBtn.dataset.armed);
    if (r && r.ok === false) alert(r.error || 'Could not change it');
  });
  try {
    const port = (config && config.season && config.season.port) || 8769;
    const es = new EventSource(`http://127.0.0.1:${port}/season/events`);
    es.addEventListener('state', (e) => { try { paint(JSON.parse(e.data)); } catch (_) {} });
  } catch (_) {}
}

// ── Series ─────────────────────────────────────────────────────────────────
async function loadSeries() {
  const series = await window.shl.getSeries();
  seriesSelect.innerHTML = '';
  if (!series.length) {
    seriesSelect.innerHTML = '<option value="">— No series folders found —</option>';
    return;
  }
  for (const s of series) {
    const opt       = document.createElement('option');
    opt.value       = s.id;
    opt.textContent = s.id === 'default' ? s.name : s.id;
    if (s.id === config.series) opt.selected = true;
    seriesSelect.appendChild(opt);
  }
  if (!config.series && series.length > 0) {
    seriesSelect.value = series[0].id;
    await window.shl.setSeries(series[0].id);
    config.series = series[0].id;
  }
}

// ── Profiles ───────────────────────────────────────────────────────────────
async function loadProfiles() {
  const { profiles, active } = await window.shl.getProfiles();
  profileSelect.innerHTML = '';
  for (const name of profiles) {
    const opt       = document.createElement('option');
    opt.value       = name;
    opt.textContent = name;
    if (name === active) opt.selected = true;
    profileSelect.appendChild(opt);
  }
  // Can't rename or delete Default profile
  delProfileBtn.disabled = active === 'Default';
  renProfileBtn.disabled = active === 'Default';
}

// ── Init ───────────────────────────────────────────────────────────────────
async function init() {
  config = await window.shl.getConfig();
  if (config.nr2003_exe) {
    nr2003Path.textContent = config.nr2003_exe;
    nr2003Path.classList.add('set');
  }
  await loadPlayers();
  updateLaunchBtn();
  await loadSeries();
  await loadProfiles();

  // NR2003 Background (built in): video and sound go on when the game's window loses focus
  const bgOn = document.getElementById('bg-on'), bgAudio = document.getElementById('bg-audio-only'), bgNote = document.getElementById('bg-note');
  if (bgOn && bgAudio && window.shl.backgroundGet) {
    const paintBg = (st) => { if (!st) return; bgOn.checked = !!st.on; bgAudio.checked = !!st.audioOnly; bgAudio.disabled = !st.on; };
    paintBg(await window.shl.backgroundGet());
    bgOn.addEventListener('change', async () => paintBg(await window.shl.backgroundSet({ on: bgOn.checked })));
    bgAudio.addEventListener('change', async () => paintBg(await window.shl.backgroundSet({ audioOnly: bgAudio.checked })));
  }

  // Hardware acceleration toggle
  const hwAccelChk = document.getElementById('disable-hw-accel');
  if (hwAccelChk) {
    hwAccelChk.checked = !!config.disableHardwareAcceleration;
    hwAccelChk.addEventListener('change', () => {
      config.disableHardwareAcceleration = hwAccelChk.checked;
      window.shl.saveConfig(config);
      if (hwAccelChk.checked) {
        alert('Hardware acceleration disabled. Restart PSF for this to take effect.');
      } else {
        alert('Hardware acceleration enabled. Restart PSF for this to take effect.');
      }
    });
  }

  // Hotkey — default to Ctrl+Shift+E on first run
  if (config.editHotkey) {
    hotkeyDisplay.textContent = config.editHotkey;
  } else {
    hotkeyDisplay.textContent = 'Ctrl+Shift+E';
    window.shl.setEditHotkey('Ctrl+Shift+E');
  }

  // Reopen overlays hotkey — default to Ctrl+Shift+R on first run
  if (config.reopenHotkey) {
    reopenHotkeyDisplay.textContent = config.reopenHotkey;
  } else {
    reopenHotkeyDisplay.textContent = 'Ctrl+Shift+R';
    window.shl.setReopenHotkey('Ctrl+Shift+R');
  }

  // Resync standings hotkey
  if (config.resyncHotkey) {
    resyncHotkeyDisplay.textContent = config.resyncHotkey;
  }
  if (config.pointsHotkey) {
    pointsHotkeyDisplay.textContent = config.pointsHotkey;
  }
  if (config.top3Hotkey) {
    top3HotkeyDisplay.textContent = config.top3Hotkey;
  }
  if (config.driverInfoHotkey) {
    driverInfoHotkeyDisplay.textContent = config.driverInfoHotkey;
  }

  // Streaming IP
  streamIpInput.value = config.streamIp || '';
  // Snap saved config to nearest refresh rate mode
  if (perfModeSelect) {
    const divisor = config.telemetryDivisor || 1;
    const physics = config.physicsRate || false;
    if (physics)         perfModeSelect.value = 'ultra';
    else if (divisor <= 1) perfModeSelect.value = 'high';
    else if (divisor <= 4) perfModeSelect.value = 'medium';
    else if (divisor <= 12) perfModeSelect.value = 'low';
    else                   perfModeSelect.value = 'verylow';
  }
  const lsEnabled = config.liveStandingsEnabled !== false;
  if (scoringModeSelect) scoringModeSelect.value = lsEnabled ? 'live' : 'official';

}

// ── Event listeners ────────────────────────────────────────────────────────
async function loadPlayers() {
  const players = await window.shl.scanPlayers();
  playerSelect.innerHTML = '';
  if (!players || players.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = config.nr2003_exe ? '— No player folders found —' : '— Select NR2003 first —';
    playerSelect.appendChild(opt);
    return;
  }

  // If only one player folder, auto-select it (skip blank option)
  if (players.length === 1 && !config.playerFolder) {
    config.playerFolder = players[0].folder;
    window.shl.setPlayerFolder(config.playerFolder);
  }

  // Blank option — only add if more than one player
  if (players.length > 1) {
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = '— Select your profile —';
    playerSelect.appendChild(blank);
  }

  players.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.folder;
    opt.textContent = p.label;
    if (p.folder === config.playerFolder) opt.selected = true;
    playerSelect.appendChild(opt);
  });
}

playerSelect.addEventListener('change', () => {
  config.playerFolder = playerSelect.value || '';
  window.shl.setPlayerFolder(config.playerFolder);
  updateLaunchBtn();
});

refreshBtn.addEventListener('click', () => loadSeries());

seriesSelect.addEventListener('change', async () => {
  const id = seriesSelect.value;
  if (id) {
    config.series = id;
    await window.shl.setSeries(id);
  }
});

profileSelect.addEventListener('change', async () => {
  const name = profileSelect.value;
  await window.shl.setActiveProfile(name);
  delProfileBtn.disabled = name === 'Default';
  renProfileBtn.disabled = name === 'Default';
});

newProfileBtn.addEventListener('click', async () => {
  const name = await window.shl.showInputDialog({ title: 'New Profile', label: 'Profile name:' });
  if (!name) return;
  const ok = await window.shl.newProfile(name);
  if (ok) {
    await loadProfiles();
  } else {
    showError('Profile name already exists or is invalid.');
  }
});

renProfileBtn.addEventListener('click', async () => {
  const oldName = profileSelect.value;
  if (oldName === 'Default') { showError('Cannot rename the Default profile.'); return; }
  const newName = await window.shl.showInputDialog({ title: 'Rename Profile', label: `Rename "${oldName}" to:` });
  if (!newName) return;
  const ok = await window.shl.renameProfile(oldName, newName.trim());
  if (ok) {
    await loadProfiles();
  } else {
    showError('That name is already taken or invalid.');
  }
});
delProfileBtn.addEventListener('click', async () => {
  const name = profileSelect.value;
  if (name === 'Default') return;
  if (!confirm(`Delete profile "${name}"?`)) return;
  await window.shl.deleteProfile(name);
  await loadProfiles();
});

let _shimRunning = false;

launchBtn.addEventListener('click', async () => {
  launchBtn.disabled = true;
  launchBtn.textContent = 'STARTING...';
  await window.shl.launchNR2003();
});

window.shl.onCountdown(count => {
  if (_shimRunning) return;
  if (count === null) {
    launchBtn.textContent = '▶  LAUNCHING NR2003...';
  } else if (typeof count === 'string') {
    launchBtn.textContent = count;
  } else {
    launchBtn.textContent = `▶  LAUNCHING IN ${count}...`;
  }
});

// ── IPC events ─────────────────────────────────────────────────────────────
window.shl.onBridgeStatus(on => {
  bridgeDot.className = `dot ${on ? 'on' : 'off'}`;
  if (bridgeStatusLabel) {
    bridgeStatusLabel.className = on ? 'status-ready' : 'status-missing';
    bridgeStatusLabel.textContent = '● Bridge';
  }
  // Gate stage card on bridge status
  if (stageCard) {
    stageCard.style.pointerEvents = on ? '' : 'none';
    stageCard.style.opacity = on ? '' : '0.4';
  }
});

window.shl.onShimStatus(on => {
  shimDot.className = `dot ${on ? 'on' : 'off'}`;
  if (shimStatusLabel) {
    shimStatusLabel.className = on ? 'status-ready' : 'status-missing';
    shimStatusLabel.textContent = '● Shim';
  }
  const reopenBtn = document.getElementById('reopen-btn');
  if (reopenBtn) reopenBtn.style.display = on ? '' : 'none';
});

window.shl.onNR2003Status(on => {
  _shimRunning = on;
  if (on) {
    launchBtn.disabled = true;
    launchBtn.textContent = '■  NR2003 RUNNING';
    launchBtn.style.background = 'linear-gradient(135deg, #1a3d27 0%, #27ae60 50%, #1a3d27 100%)';
    launchBtn.style.borderColor = '#2ecc71';
    launchBtn.style.opacity = '';
  } else {
    launchBtn.disabled = !config.nr2003_exe || !config.playerFolder;
    launchBtn.textContent = '▶  Launch NR2003';
    launchBtn.style.background = '';
    launchBtn.style.borderColor = '';
    launchBtn.style.opacity = '';
  }
});

document.getElementById('reopen-btn').addEventListener('click', () => {
  window.shl.reopenOverlays();
});
window.shl.onStageRaceStatus(active => {
  if (!stageCard) return;
  stageCard.classList.toggle('active', active);
  if (stageBadge) {
    stageBadge.className = active ? 'feat-badge stage-on' : 'feat-badge stage-off';
    stageBadge.textContent = active ? 'ACTIVE' : 'INACTIVE';
  }
  if (stageDesc) {
    stageDesc.className = active ? 'feat-desc active' : 'feat-desc';
    stageDesc.textContent = active
      ? 'Stages run by RaceControl, at these stages'
      : 'Open to set the stages and how they end';
  }
  if (stageCta) {
    stageCta.textContent = active ? 'Close window to disable →' : 'Open stage racing →';
  }
});

window.shl.onError(msg => showError(msg));

document.getElementById('data-folder-btn').addEventListener('click', () => {
  window.shl.openDataFolder();
});

document.getElementById('racestats-open-btn')?.addEventListener('click', () => {
  window.shl.openRacestats();
});

// Mobile web (QR): link of the phone page (Driver Info editor + Race Stats)
(function () {
  const modal = document.getElementById('mobile-modal'), cv = document.getElementById('mobile-qr');
  const ipSel = document.getElementById('mobile-ip'), urlEl = document.getElementById('mobile-url'), hint = document.getElementById('mobile-hint');
  let urls = [];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function drawQR(text) {
    const g = cv.getContext('2d'), size = 220;
    try {
      const m = qrMatrix(text), n = m.length, q = 4, px = Math.floor(size / (n + q * 2));
      cv.width = cv.height = (n + q * 2) * px; cv.style.width = cv.style.height = size + 'px';
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) g.fillRect((x + q) * px, (y + q) * px, px, px);
    } catch (e) { g.clearRect(0, 0, cv.width, cv.height); }
  }
  function show(i) { const u = urls[i]; if (!u) return; drawQR(u.url); urlEl.textContent = u.url; }
  async function open() {
    modal.classList.add('open');
    let r = null;
    try { r = await window.shl.getMobileInfo(); } catch (e) {}
    if (!r || !r.ok) { hint.textContent = 'The mobile web could not start (' + ((r && r.error) || 'unavailable') + ').'; return; }
    urls = r.urls || [];
    if (!urls.length) { hint.textContent = 'No network connection found. Connect this PC to the same Wi-Fi / network as your phone and try again.'; return; }
    if (urls.length > 1) {
      ipSel.innerHTML = urls.map((u, i) => `<option value="${i}">${esc(u.ip)} (${esc(u.name)})</option>`).join('');
      ipSel.style.display = 'block';
      hint.textContent = 'Scan the QR code with your phone. If it does not connect, pick the network address your phone is on.';
    } else { ipSel.style.display = 'none'; }
    show(0);
  }
  ipSel.addEventListener('change', () => show(parseInt(ipSel.value, 10) || 0));
  document.getElementById('mobile-open-btn').addEventListener('click', open);
  document.getElementById('mobile-close').addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
})();

// Streaming IP
const streamIpInput = document.getElementById('stream-ip-input');
streamIpInput.addEventListener('change', () => {
  window.shl.setStreamIp(streamIpInput.value.trim());
});

const perfModeSelect = document.getElementById('perf-mode-select');
perfModeSelect.addEventListener('change', () => {
  const mode = perfModeSelect.value;
  // divisor and physics_rate per mode
  const modeMap = {
    'ultra':   { divisor: 1,  physicsRate: true  },
    'high':    { divisor: 1,  physicsRate: false },
    'medium':  { divisor: 2,  physicsRate: false },
    'low':     { divisor: 8,  physicsRate: false },
    'verylow': { divisor: 16, physicsRate: false },
  };
  const cfg = modeMap[mode] || modeMap['high'];
  window.shl.setTelemetryDivisor(cfg.divisor);
  window.shl.setPhysicsRate(cfg.physicsRate);
});

const scoringModeSelect = document.getElementById('scoring-mode-select');
scoringModeSelect.addEventListener('change', () => {
  const isLive = scoringModeSelect.value === 'live';
  window.shl.setLiveStandings(isLive);
});

// ── Hotkey capture (shared modal for edit + reopen hotkeys) ─────────────────
const hotkeyDisplay  = document.getElementById('hotkey-display');
const hotkeyClearBtn = document.getElementById('hotkey-clear-btn');
const hotkeyModal    = document.getElementById('hotkey-modal');
const hotkeyCaptureDisplay = document.getElementById('hotkey-capture-display');
const hotkeySaveBtn  = document.getElementById('hotkey-save-btn');
const hotkeyCancelBtn = document.getElementById('hotkey-cancel-btn');

const reopenHotkeyDisplay  = document.getElementById('reopen-hotkey-display');
const reopenHotkeyClearBtn = document.getElementById('reopen-hotkey-clear-btn');
const resyncHotkeyDisplay  = document.getElementById('resync-hotkey-display');
const resyncHotkeyClearBtn = document.getElementById('resync-hotkey-clear-btn');
const pointsHotkeyDisplay  = document.getElementById('points-hotkey-display');
const pointsHotkeyClearBtn = document.getElementById('points-hotkey-clear-btn');
const top3HotkeyDisplay  = document.getElementById('top3-hotkey-display');
const top3HotkeyClearBtn = document.getElementById('top3-hotkey-clear-btn');
const driverInfoHotkeyDisplay  = document.getElementById('driverinfo-hotkey-display');
const driverInfoHotkeyClearBtn = document.getElementById('driverinfo-hotkey-clear-btn');

let _capturedCombo = '';
let _hotkeyTarget  = 'edit'; // 'edit' | 'reopen' | 'resync'

function openHotkeyModal(target) {
  _hotkeyTarget = target;
  _capturedCombo = '';
  hotkeyCaptureDisplay.textContent = 'Waiting...';
  hotkeyModal.style.display = 'flex';
  document.addEventListener('keydown', onHotkeyCapture);
}

hotkeyDisplay.addEventListener('click', () => openHotkeyModal('edit'));
reopenHotkeyDisplay.addEventListener('click', () => openHotkeyModal('reopen'));
resyncHotkeyDisplay.addEventListener('click', () => openHotkeyModal('resync'));
pointsHotkeyDisplay.addEventListener('click', () => openHotkeyModal('points'));
top3HotkeyDisplay.addEventListener('click', () => openHotkeyModal('top3'));
driverInfoHotkeyDisplay.addEventListener('click', () => openHotkeyModal('driverinfo'));

function onHotkeyCapture(e) {
  e.preventDefault();
  const parts = [];
  if (e.ctrlKey)  parts.push('Ctrl');
  if (e.altKey)   parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  const key = e.key;
  if (!['Control','Alt','Shift','Meta'].includes(key)) {
    parts.push(key.length === 1 ? key.toUpperCase() : key);
  }
  if (parts.length > 0) {
    _capturedCombo = parts.join('+');
    hotkeyCaptureDisplay.textContent = _capturedCombo;
  }
}

hotkeySaveBtn.addEventListener('click', () => {
  document.removeEventListener('keydown', onHotkeyCapture);
  hotkeyModal.style.display = 'none';
  if (_capturedCombo) {
    if (_hotkeyTarget === 'reopen') {
      reopenHotkeyDisplay.textContent = _capturedCombo;
      window.shl.setReopenHotkey(_capturedCombo);
    } else if (_hotkeyTarget === 'driverinfo') {
      driverInfoHotkeyDisplay.textContent = _capturedCombo;
      window.shl.setDriverInfoHotkey(_capturedCombo);
    } else if (_hotkeyTarget === 'top3') {
      top3HotkeyDisplay.textContent = _capturedCombo;
      window.shl.setTop3Hotkey(_capturedCombo);
    } else if (_hotkeyTarget === 'points') {
      pointsHotkeyDisplay.textContent = _capturedCombo;
      window.shl.setPointsHotkey(_capturedCombo);
    } else if (_hotkeyTarget === 'resync') {
      resyncHotkeyDisplay.textContent = _capturedCombo;
      window.shl.setResyncHotkey(_capturedCombo);
    } else {
      hotkeyDisplay.textContent = _capturedCombo;
      window.shl.setEditHotkey(_capturedCombo);
    }
  }
});

hotkeyCancelBtn.addEventListener('click', () => {
  document.removeEventListener('keydown', onHotkeyCapture);
  hotkeyModal.style.display = 'none';
});

hotkeyClearBtn.addEventListener('click', () => {
  hotkeyDisplay.textContent = '— None —';
  window.shl.clearEditHotkey();
});

reopenHotkeyClearBtn.addEventListener('click', () => {
  reopenHotkeyDisplay.textContent = '— None —';
  window.shl.clearReopenHotkey();
});

driverInfoHotkeyClearBtn.addEventListener('click', () => {
  driverInfoHotkeyDisplay.textContent = 'Not Set';
  window.shl.clearDriverInfoHotkey();
});

top3HotkeyClearBtn.addEventListener('click', () => {
  top3HotkeyDisplay.textContent = 'Not Set';
  window.shl.clearTop3Hotkey();
});

pointsHotkeyClearBtn.addEventListener('click', () => {
  pointsHotkeyDisplay.textContent = 'Not Set';
  window.shl.clearPointsHotkey();
});

resyncHotkeyClearBtn.addEventListener('click', () => {
  resyncHotkeyDisplay.textContent = 'Not Set';
  window.shl.clearResyncHotkey();
});
