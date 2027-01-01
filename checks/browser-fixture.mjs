import { mkdirSync, writeFileSync } from 'node:fs';
import { hierarchy } from '../src/hierarchy.js';
import { workspaceLayout } from '../src/workspace.js';

// This directory is disposable. Serve only this directory on loopback.
const out = new URL('../dist/interaction-review/', import.meta.url);
mkdirSync(out, { recursive: true });
const paths = {
  Studio: '/demo/Studio',
  Design: '/demo/Studio/Design',
  Icons: '/demo/Studio/Design/Icons',
  Website: '/demo/Studio/web',
  Mobile: '/demo/Studio/mobile',
  Docs: '/demo/Docs',
};
const projects = Object.fromEntries(
  Object.entries(paths).map(([k, path]) => [k, { rootPaths: [path] }]),
);
const records = hierarchy(projects, [], { Design: 'mappedDesign' }, 'linux');
const automatic = workspaceLayout(
  Object.fromEntries(
    Object.entries({
      Studio: '/demo/Workspace/Studio',
      Design: '/demo/Workspace/Studio/Design',
      Icons: '/demo/Workspace/Studio/Design/Icons',
      Website: '/demo/Workspace/Apps/Website',
      Mobile: '/demo/Workspace/Apps/Mobile',
      Docs: '/demo/Workspace/Docs',
    }).map(([id, dir]) => [id, { rootPaths: [dir] }]),
  ),
  [],
  { Design: 'mappedDesign' },
  '/demo',
  'darwin',
  { targets: new Map() },
);
const rows = ['Docs', 'Icons', 'Studio', 'mappedDesign', 'Website', 'Mobile', 'Remote']
  .map((id) => {
    const kind = id === 'Remote' ? 'remote' : 'local';
    return `<div id="${id}" data-sidebar-project-kind="${kind}" data-sidebar-project-container-id="project:${id}">
    <div role="button" tabindex="0" data-sidebar-project-mode="codex" data-app-action-sidebar-project-id="${id}" data-app-action-sidebar-project-row data-app-action-sidebar-project-collapsed="false" aria-expanded="true">
      <span data-sidebar-project-drop-zone="project-icon" data-sidebar-project-kind="${kind}" data-sidebar-project-container-id="project:${id}" aria-hidden="true">·</span>
      <span data-sidebar-project-name>${id.replace('mapped', '')}</span>
    </div>
    ${id === 'Website' ? '<div class="thread" data-app-action-sidebar-thread-active="true" data-app-action-sidebar-thread-id="demo">首页导航改版</div>' : ''}
  </div>`;
  })
  .join('');
writeFileSync(
  new URL('index.html', out),
  `<!doctype html>
<html lang="zh"><meta charset="UTF-8"><link rel="icon" href="data:,">
<title>项目树 · 本机隔离验证</title><link rel="stylesheet" href="bundle.css">
<style>
  body{font:14px system-ui;color:#eee;background:#191919;margin:0;padding:22px}
  nav{width:286px} section{display:flex;flex-direction:column}
  div[role=button]{display:flex;align-items:center;height:34px;gap:9px;padding:0 8px;cursor:pointer;border-radius:8px}
  div[role=button]:hover{background:#303030}
  [data-sidebar-project-drop-zone]{height:20px;width:20px}
  #preview{padding:16px;width:286px;border-radius:14px;background:#212121}
  #settings{max-width:400px}
  #preview h2{margin:2px 8px 12px}
  div[aria-expanded=false]+.thread{display:none}
  .thread{padding:5px 38px;border-radius:7px;background:#292929;color:#ccc}
  h2{font-size:13px;color:#aaa;font-weight:500} #stop{margin-top:20px}
</style>
<div id="preview"><h2>项目</h2><nav data-sidebar-navigation-root><section>${rows}</section></nav></div><div id="settings"></div>
<div id="mount"></div><button id="stop">停用</button>
<script>
  var module = {exports:{}};
  for (const row of document.querySelectorAll('[role=button]')) row.onclick = e => {
    if (e.target.closest('[data-sidebar-preview-action],[contenteditable]')) return;
    const closed = row.getAttribute('aria-expanded') === 'true';
    row.setAttribute('aria-expanded',String(!closed));
    row.setAttribute('data-app-action-sidebar-project-collapsed',String(closed));
  };
</script>
<script src="bundle.js"></script>
<script>
  const grouped = location.search === '?folders';
  module.exports.activate({
    root:document.getElementById('mount'),
    node:{invoke:async(method,id)=>{
      if(method==='openChat'){document.querySelector('#mount').dataset.opened=id;return true;}
      if(location.search==='?library'){
        const data = ${JSON.stringify(records)};
        data.find(r=>r.ids[0]==='Website').mergedInto='Design';
        data.find(r=>r.ids[0]==='Design').shortcuts=[{id:'demo',from:'Website',title:'旧项目的对话'},...Array.from({length:5},(_,i)=>({id:'other-'+i,from:'Website',title:'归类测试 '+i}))];
        return data;
      }
      if(method==='compose'){document.querySelector('#mount').dataset.compose=id;return true;}
      return grouped ? ${JSON.stringify(automatic)} : ${JSON.stringify(records)};
    }},
    ui:grouped ? {settingsSections:{register({mount}) {
      return {unregister: mount(document.querySelector('#settings'))};
    }}} : undefined,
    onCleanup:fn=>document.getElementById('stop').onclick=fn
  });
</script></html>`,
);
