import {localizeDiagnostic} from './diagnostic-copy.ts';
import {t} from './i18n.ts';
import {settingRow} from './ui/setting-row.ts';
import {switchControl} from './ui/controls.ts';
import {escapeHtml} from './ui/html.ts';

export type StartupState={enabled:boolean|null;busy:boolean;error:string};
export function renderStartupSettings(state:StartupState,native:boolean):string {
 const description=!native?t('startup_settings.ecd23365a5'):state.busy?t('startup_settings.56109cbe7e'):state.enabled===null?t('startup_settings.2a9f199c2b'):t('startup_settings.5424988351');
 return `<section class="card feature-card" id="startup-settings" aria-labelledby="startup-title"><h2 id="startup-title">${t('startup_settings.ac753eba14')}</h2>${settingRow({label:t('startup_settings.de38b92ad2'),description,controlId:'startup-enabled',content:switchControl({id:'startup-enabled',label:t('startup_settings.de38b92ad2'),describedBy:'startup-enabled-description',checked:state.enabled===true,disabled:!native||state.busy||state.enabled===null})})}${state.error?`<p class="notification-result is-error" role="alert">${escapeHtml(localizeDiagnostic(state.error))} <button id="startup-retry">${t('startup_settings.b8784c8dd5')}</button></p>`:''}</section>`;
}
