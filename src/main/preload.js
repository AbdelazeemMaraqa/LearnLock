const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (fn) => { const h = (_e, v) => fn(v); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld('ll', {
  platform: process.platform,
  // session
  lockContext: inv('lock:context'), content: inv('lock:content'), timerState: inv('timer:state'),
  quizGet: inv('quiz:get'), quizNew: inv('quiz:new'), quizSubmit: inv('quiz:submit'), draftSave: inv('draft:save'),
  finish: inv('session:finish'), saveAndEnd: inv('session:saveAndEnd'),
  extend: inv('timer:extend'), pause: inv('timer:pause'), resume: inv('timer:resume'),
  ask: inv('tutor:ask'), practiceRun: inv('practice:run'), practiceReview: inv('practice:review'),
  masterUnlock: inv('master:unlock'), reschedule: inv('reschedule'),
  onTimer: on('timer:update'),
  // reminder
  reminderContext: inv('reminder:context'), reminderClose: inv('reminder:close'), reminderStartNow: inv('reminder:startNow'),
  // dashboard / settings
  uiPrefs: inv('ui:prefs'),
  dashData: inv('dash:data'), saveSettings: inv('settings:save'), saveProfile: inv('profile:save'), testAi: inv('ai:test'),
  changeMaster: inv('dash:changeMaster'), dashReschedule: inv('dash:reschedule'), startNow: inv('dash:startNow'), startSession: inv('dash:startSession'), startTest: inv('dash:test'),
  onDashTab: on('dash:tab'),
  // roadmap
  roadmapBuild: inv('roadmap:build'), roadmapFromJson: inv('roadmap:fromJson'), roadmapSave: inv('roadmap:save'),
  roadmapBundled: inv('roadmap:bundled'), roadmapCurrent: inv('roadmap:current'), roadmapExport: inv('roadmap:export'),
  onRoadmapProgress: on('roadmap:progress'),
  // setup
  setupState: inv('setup:state'), setupFinish: inv('setup:finish'), testFocus: inv('setup:testFocus'),
});
