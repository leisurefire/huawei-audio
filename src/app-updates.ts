import {t} from './i18n.ts';
import {glyph} from './icons.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {starRing} from './ui/loading.ts';

export type UpdateCheck=
 | {state:'idle'|'busy'|'error'|'limited'|'missing'}
 | {state:'available'|'current'|'ahead';version:string};

function parts(version:string){
 if(!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version))return;
 const fields=version.split('.').map(Number);
 if(fields.every(Number.isSafeInteger))return fields;
}

/** Match the project's stable vX.Y.Z release tags. */
export function compareRelease(current:string,tag:unknown):UpdateCheck {
 if(typeof tag!=='string'||!tag.startsWith('v'))return {state:'missing'};
 const version=tag.slice(1);
 const local=parts(current),latest=parts(version);
 if(!local||!latest)return {state:'missing'};
 for(let i=0;i<3;i++){
  if(latest[i]!==local[i])return {state:latest[i]>local[i]?'available':'ahead',version};
 }
 return {state:'current',version};
}

export function renderAppInfo(version:string,check:UpdateCheck,native:boolean,openFailed:boolean){
 const busy=check.state==='busy',available=check.state==='available';
 const status=native?t(`updates.${check.state}`,'version' in check?{version:check.version}:{}):t('updates.preview');
 return `<section class="card about-card" id="app-info" aria-labelledby="app-title">
  <div class="app-identity"><img src="/app-icon.png" alt="" width="56" height="56"><div><h2 id="app-title">${t('main.e06ddf8080')}</h2>
   <p class="muted">${t('main.5f76b2bf82')} <span id="app-version">${esc(version)}</span></p></div>
   <button id="check-app-updates" aria-describedby="app-updates-status" aria-busy="${busy}" ${busy||!native?'disabled':''}>${busy?starRing():glyph('refresh')}${t('main.7f68ebad19')}</button>
  </div>
  <div class="release-row">
   <div><h3>${t('main.651f274470')}</h3><p class="muted" role="status" id="app-updates-status">${esc(status)}</p></div>
   ${native?`<button id="open-app-releases" class="${available?'primary':'link-action'}">${t(available?'updates.download':'updates.open')}${glyph('expand')}</button>`:''}
  </div>
  ${openFailed?`<p class="notification-result is-error" role="alert">${t('updates.openFailed')}</p>`:''}
 </section>`;
}
