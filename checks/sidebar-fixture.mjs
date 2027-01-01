// Desktop-like project headers, archive animation slots and asynchronously mounted lists.
// All names and thread keys are synthetic.
import { mkdirSync, writeFileSync } from 'node:fs';
const out = new URL('../dist/interaction-review/', import.meta.url);
mkdirSync(out, { recursive: true });
const projects = [
  ['root', 'Workspace', null],
  ['type', 'TypeKit', 'root'],
  ['old', 'Typekit', 'type'],
  ['copy', 'Typekit', 'type'],
  ['event', 'Hackathon', 'root'],
  ['chat', 'Chat Desktop', 'root'],
  ['edit', 'Media', 'root'],
  ['model', 'Model-Studio-Blender', 'edit'],
  ['music', 'Music Project', 'edit'],
  ['assets', 'Assets', 'edit'],
  ['reference', 'Reference', 'root'],
  ['docs', 'Examples', 'reference'],
  ['tools', 'Tools', 'root'],
  ['rust', 'TypeKit-Rust', 'root'],
  ['engine', 'Engine', 'root'],
  ['site', 'Website', 'root'],
  ['lab', 'Lab', 'root'],
  ['other', 'Workspace Notes', 'root'],
  ['default', 'Inbox', null],
];
const records = projects.map(([id, , parent]) => ({ ids: [id], parent }));
const def = (id) => records.find((r) => r.ids[0] === id);
def('old').mergedInto = def('copy').mergedInto = 'type';
const add = (to, id, title, from = null) => (def(to).shortcuts ??= []).push({ id, title, from });
add('type', 'one', '重构输入流程和快捷键设置', 'old');
add('type', 'two', '自动打字与窗口切换', 'copy');
add('event', 'three', '查找比赛获奖作品与介绍');
add('event', 'four', '准备开发环境');
add('chat', 'five', '技术讨论整理');
for (let i = 0; i < 12; i++)
  add(
    'model',
    'm' + i,
    [
      '调整模型的面部表情与材质',
      '基于新版模型优化骨骼绑定',
      '检查角色建模和布线',
      'Blender 二次元建模',
      '从模组中提取素材',
    ][i] || '模型与材质检查 ' + (i + 1),
  );
for (const k of [
  'assets',
  'music',
  'docs',
  'tools',
  'rust',
  'engine',
  'site',
  'lab',
  'other',
  'default',
])
  add(k, 'item-' + k, '项目记录');
const rows = projects
  .map(
    ([
      id,
      label,
    ]) => `<div class="slot"><div data-sidebar-archive-key="project:${id}" data-sidebar-archive-motion><div id="${id}" data-sidebar-project-kind="local" data-sidebar-project-container-id="project:${id}">
<div data-sidebar-project-drop-zone="project-gutter"></div>
<div style="display:contents"><div role="button" tabindex="0" data-app-action-sidebar-project-label="${label}" data-sidebar-project-expandable="true" data-app-action-sidebar-project-row data-sidebar-project-mode="codex" data-app-action-sidebar-project-id="${id}" data-app-action-sidebar-project-collapsed="false" aria-expanded="true">
<span data-sidebar-project-drop-zone="project-icon" data-sidebar-project-container-id="project:${id}"></span><span class="label">${label}</span><div data-sidebar-preview-action><button aria-label="菜单">···</button><button aria-label="新建聊天" data-app-action-sidebar-project-create>＋</button></div></div></div>
<div class="transition"><div data-app-action-sidebar-project-list-id="${id}" data-app-action-sidebar-project-show-all="false"></div></div>
</div></div></div>`,
  )
  .join('');
writeFileSync(
  new URL('sidebar.html', out),
  `<!doctype html><html lang="zh"><meta charset="UTF-8">
<title>项目树 · 窄侧栏隔离验证</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="bundle.css"><style>
*{box-sizing:border-box} body {margin:0;font:16px -apple-system,system-ui,sans-serif; background:#2e2b29;color:#f5f5f5}
aside{display:flex;flex-direction:column;width:260px;height:826px;background:#303132;border-right:1px solid #414243}
header{font-size:18px;font-weight:600;padding:18px 16px 14px;color:#e0e0e0}
header span{float:right;font-size:15px;font-weight:400;color:#bbb}
nav{padding:8px;overflow:auto;scrollbar-width:none;flex:1;border-block:1px solid #424344}
section{display:flex;flex-direction:column;gap:1px}
.slot{min-width:0} [data-sidebar-project-kind]{display:flex;flex-direction:column;min-width:0}
[data-app-action-sidebar-project-row]{display:flex;align-items:center;padding:0 7px;height:30px;gap:7px;font-size:14px;color:#d5d5d5;border-radius:7px;cursor:pointer}
[data-sidebar-project-drop-zone=project-icon]{height:18px;flex:0 0 18px}
.label{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
[data-app-action-sidebar-project-row]:is(:hover,:focus-within){background:#ffffff0e}
[data-sidebar-preview-action]{display:none} [data-app-action-sidebar-project-row]:is(:hover,:focus-within) [data-sidebar-preview-action]{display:flex}
button{font:inherit;color:inherit;border:0;background:none;cursor:pointer}[data-sidebar-preview-action] button{padding:0;width:24px;height:26px}
.transition{min-height:0}.empty,[data-app-action-sidebar-thread-id],.pages{font-size:14px;padding:4px 7px 4px 32px;line-height:22px;height:30px;text-align:left;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.empty{color:#999;opacity:.5} [data-app-action-sidebar-thread-active=true]{background:#ffffff14;border-radius:7px}
footer{padding:12px 16px;color:#aaa;font-size:14px}
</style><aside><header>Codex <span>新聊天　＋</span></header><nav data-sidebar-navigation-root><section data-sidebar-archive-list>${rows}</section></nav><footer>Codex API Service</footer></aside>
<div id="mount"></div><button id="stop">停用</button>
<script>
var module={exports:{}}; const data=${JSON.stringify(records)};
for(const h of document.querySelectorAll('[data-app-action-sidebar-project-row]')){
  const box=h.closest('[data-sidebar-project-kind]'),list=box.querySelector('[data-app-action-sidebar-project-list-id]');
  h.onclick=e=>{
    if(e.target.closest('[data-sidebar-preview-action]')){document.querySelector('#mount').dataset.action=e.target.getAttribute('aria-label');return;}
    const close=h.getAttribute('data-app-action-sidebar-project-collapsed')!=='true';
    h.setAttribute('aria-expanded',String(!close));h.setAttribute('data-app-action-sidebar-project-collapsed',String(close));
    list.parentElement.hidden=close;
  };
  h.onkeydown=e=>{if(['Enter',' '].includes(e.key)&&e.target===h){e.preventDefault();h.click()}};
  function thread(id,title){const a=document.createElement('div');a.setAttribute('data-app-action-sidebar-thread-id','local:'+id);a.setAttribute('data-app-action-sidebar-thread-kind','local');a.setAttribute('data-app-action-sidebar-thread-row','');a.textContent=title;list.append(a);return a;}
  if(box.id==='old'||box.id==='copy')thread(box.id==='old'?'one':'two','原会话');
  else if(box.id==='root')thread('root-chat','整理工作目录');
  else if(box.id==='tools'){
    for(let i=0;i<5;i++)thread('native-'+i,'原生会话 '+(i+1));
    const b=document.createElement('button');b.className='pages';b.setAttribute('aria-expanded','false');b.textContent='显示更多';
    b.onclick=()=>{const next=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(next));list.setAttribute('data-app-action-sidebar-project-show-all',String(next));b.textContent=next?'收起':'显示更多';};list.append(b);
  }
  else setTimeout(()=>{const empty=document.createElement('div');empty.className='empty text-codex-description opacity-50 px-8 py-1 text-base';empty.textContent='暂无聊天';list.append(empty)},80);
}
</script><script src="bundle.js"></script><script>
module.exports.activate({root:document.getElementById('mount'),node:{invoke:async(k,id)=>{
  if(k==='layout')return data;if(k==='openChat'){document.getElementById('mount').dataset.opened=id;return true;}
}},onCleanup:f=>document.getElementById('stop').onclick=f});
</script></html>`,
);
