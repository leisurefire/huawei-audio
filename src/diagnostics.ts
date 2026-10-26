import {escapeHtml as esc} from './ui/html.ts';
import {switchControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';
export type DiagnosticStatus={enabled:boolean;directory:string;bytes:number;maxBytes:number;lastError:string|null};
export type DiagnosticView={status:DiagnosticStatus|null;busy:boolean;error:string};
export function renderDiagnostics(view:DiagnosticView,available:boolean):string {
 const s=view.status;
 return `<section class="card feature-card" id="local-diagnostics" aria-labelledby="diagnostics-title"><h2 id="diagnostics-title">本地诊断日志</h2>${settingRow({label:'记录诊断日志',description:'遇到问题时开启，重现问题后关闭；开关选择会保留。',controlId:'diagnostics-enabled',content:switchControl({id:'diagnostics-enabled',label:'记录诊断日志',describedBy:'diagnostics-enabled-description',checked:s?.enabled??false,disabled:!available||view.busy||!s})})}<p class="muted">仅保存在这台电脑，不自动上传。记录连接阶段、错误码、耗时与功能操作结果，不记录蓝牙地址、设备名称、原始报文或音频。最多保留 3 个日志文件，共 3 MiB；较早记录会被覆盖，关闭后已有文件保留。</p><p class="muted" role="status">${!available?'预览环境不可用':!s?'尚未读取日志状态':s.lastError?'日志存储异常，请检查后重新开启':s.enabled?'正在记录':'已关闭'}${s?` · 已使用 ${(s.bytes/1024).toFixed(1)} KiB`:''}</p>${s?`<p class="muted diagnostic-path">${esc(s.directory)}</p>`:''}${view.error||s?.lastError?`<p role="alert">${esc(view.error||s?.lastError||'')}</p>`:''}<div class="diagnostic-actions"><button id="diagnostics-open" ${!available||view.busy||!s?'disabled':''}>打开日志目录</button><button id="diagnostics-refresh" ${!available||view.busy?'disabled':''}>刷新状态</button></div></section>`;
}
