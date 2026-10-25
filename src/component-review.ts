import {starRing,loadingStatus} from './ui/loading.ts';
import {selectControl,switchControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';
import './ui/styles.css';
import './ui/text-interaction.ts';
import './component-review.css';
import {enhanceControls} from './components';
import {glyph} from './icons';
const states=['default','hover','pressed','focus','disabled','selected'];
const labels=['默认','悬停','按下','键盘焦点','禁用','选中'];
const attr=(s:string)=>`data-preview-state="${s}" ${s==='disabled'?'disabled':''}`;
const row=(title:string,fn:(s:string)=>string)=>`<h2>${title}</h2><div class="spec-grid">${states.map((s,i)=>`<div class="spec-cell"><span class="state-label">${labels[i]}</span>${fn(s)}</div>`).join('')}</div>`;
const root=document.getElementById('components')!;
root.innerHTML=`<header><div><h1>耳畔 · 桌面组件验收</h1><p>与设备页共用组件及主题 token · 静态状态标本 + 可操作控件</p></div><div class="segmented"><button data-segment aria-pressed="true" id="light">浅色</button><button data-segment aria-pressed="false" id="dark">深色</button></div></header><p class="banner" data-tone="neutral">本页仅用于视觉与键盘验收，不连接耳机。滑块是独立样例，不代表已实现音量控制。Windows 通知由系统管理。</p>
<section id="loading" class="card loading-review"><div class="loading-review-heading"><div><h2>星环加载</h2><p class="muted">一条星轨，同一种等待节奏</p></div><button id="loading-pause" aria-pressed="false">暂停动画</button></div><div class="loading-samples"><div class="loading-hero">${starRing('large')}<strong>正在连接耳机</strong><span class="muted">让声音，自在相伴</span></div><div class="loading-example"><span class="state-label">页面状态 · 36 px</span>${loadingStatus('正在读取设备状态…','medium')}</div><div class="loading-example"><span class="state-label">操作反馈 · 20 px</span><button class="primary" disabled>${starRing()}正在连接…</button>${loadingStatus('正在同步设置…')}</div></div></section>
<section id="actions" class="card">${row('基础按钮',s=>`<button ${attr(s)} aria-pressed="${s==='selected'}">刷新状态</button>`)}${row('主要操作',s=>`<button class="primary" ${attr(s)}>确认</button>`)}${row('开关',s=>`<label class="sample-switch"><span>连接提醒</span>${switchControl({label:`${s}连接提醒`,checked:s==='selected',disabled:s==='disabled',previewState:s})}</label>`)}${row('分段选择',s=>`<div class="segmented"><button data-segment ${attr(s)} aria-pressed="${s==='selected'}">输出</button><button data-segment>输入</button></div>`)}${row('快捷卡片',s=>`<div class="compact" style="background:transparent;width:100%"><button class="quick-tile" ${attr(s)} aria-pressed="${s==='selected'}"><span class="quick-disc">${glyph('bell')}</span><span>连接提醒<small>${s==='selected'?'已开启':'已关闭'}</small></span></button></div>`)}${row('圆形音效入口',s=>`<div class="compact" style="background:transparent"><div class="quick-sound"><div class="eq-options" style="display:flex"><button data-eq="1" ${attr(s)} aria-pressed="${s==='selected'}">${glyph('sliders')}默认</button></div></div></div>`)}</section>
<section id="inputs" class="card">${row('下拉选择',s=>selectControl({id:`select-${s}`,label:`${s}音效`,disabled:s==='disabled',previewState:s,value:s==='selected'?'清晰人声':'默认',options:[{value:'默认',label:'默认'},{value:'清晰人声',label:'清晰人声'},{value:'未支持选项',label:'未支持选项',disabled:true},{value:'音效 10',label:'音效 10'}]}))}${row('搜索框',s=>`<input type="search" class="search-control" aria-label="${s}搜索" placeholder="搜索设置项" ${attr(s)} ${s==='selected'?'value="音效"':''}>`)}${row('滑块 · 仅样例',s=>`<input type="range" min="0" max="100" value="${s==='selected'?80:60}" aria-label="${s}示例音量" ${attr(s)}>`)}<p class="muted">下拉：Enter / 空格打开，方向键 / Home / End 移动，Enter 确认，Escape 取消，Tab 离开。开关：空格。分段：左右方向键。滑块：方向键 / Home / End。</p></section>
<section id="content" class="content-grid"><div class="card"><h2>设置行与选择菜单</h2>${settingRow({label:'摘下自动暂停',description:'设置说明与主标签保持层级',layout:'setting',controlId:'review-auto-pause',content:switchControl({id:'review-auto-pause',label:'摘下自动暂停',checked:true})})}${settingRow({label:'声音效果',layout:'setting',controlId:'review-sound',content:selectControl({id:'review-sound',label:'声音效果',value:'默认',options:[{value:'默认',label:'默认'},{value:'清晰人声',label:'清晰人声'}]})})}<div class="menu-spec select-menu" role="listbox" aria-label="静态菜单状态"><div role="option" aria-selected="true">默认</div><div role="option" class="is-active">清晰人声 · 悬停/焦点</div><div role="option" aria-disabled="true">降噪 · 尚未支持</div></div></div><div class="card"><h2>提示与反馈</h2><p class="banner" data-tone="neutral">演示模式 · 当前为模拟数据</p><p class="banner" data-tone="warning">通知被系统关闭，请检查通知设置。</p><div class="error" role="alert">读取超时，请检查连接后重试。<button>重试</button></div><p class="muted">未知电量显示 —；提示文字说明下一步。</p></div><div class="card empty">${glyph('headphones')}<h2>等待你的耳机</h2><p>在 Windows 蓝牙设置中连接耳机后刷新。</p><button>刷新已配对设备</button></div></section>`;
enhanceControls();
document.querySelector<HTMLButtonElement>('#loading button.primary')!.setAttribute('aria-busy','true');
const loadingPreview=document.getElementById('loading')!,loadingPause=document.getElementById('loading-pause')!;
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
function pausePreview(paused:boolean){
 loadingPreview.dataset.paused=String(paused);
 loadingPause.setAttribute('aria-pressed',String(paused));loadingPause.textContent=paused?'播放动画':'暂停动画';
}
loadingPause.onclick=()=>pausePreview(loadingPreview.dataset.paused!=='true');
motionPreference.addEventListener('change',()=>pausePreview(motionPreference.matches));
pausePreview(motionPreference.matches);
states.forEach(s=>{const wrap=document.getElementById(`select-${s}`)?.parentElement;if(wrap)wrap.dataset.previewState=s});
function theme(t:string){document.documentElement.dataset.theme=t;document.getElementById('light')?.setAttribute('aria-pressed',String(t==='light'));document.getElementById('dark')?.setAttribute('aria-pressed',String(t==='dark'))}
document.getElementById('light')!.onclick=()=>theme('light');document.getElementById('dark')!.onclick=()=>theme('dark');
document.querySelectorAll<HTMLElement>('.spec-cell .segmented').forEach(g=>g.querySelectorAll('button').forEach(b=>b.onclick=()=>{g.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))}));theme('light');
