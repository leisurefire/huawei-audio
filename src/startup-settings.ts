import {settingRow} from './ui/setting-row.ts';
import {switchControl} from './ui/controls.ts';
import {escapeHtml} from './ui/html.ts';

export type StartupState={enabled:boolean|null;busy:boolean;error:string};
export function renderStartupSettings(state:StartupState,native:boolean):string {
 const description=!native?'请在桌面应用中设置':state.busy?'正在同步启动设置…':state.enabled===null?'启动状态暂不可用':'登录 Windows 后在托盘后台运行';
 return `<section class="card feature-card" aria-labelledby="startup-title"><h2 id="startup-title">启动设置</h2>${settingRow({label:'开机自启',description,controlId:'startup-enabled',content:switchControl({id:'startup-enabled',label:'开机自启',describedBy:'startup-enabled-description',checked:state.enabled===true,disabled:!native||state.busy||state.enabled===null})})}${state.error?`<p class="notification-result is-error" role="alert">${escapeHtml(state.error)} <button id="startup-retry">重试</button></p>`:''}</section>`;
}
