import {t} from '../i18n.ts';
import {localizeDiagnostic} from '../diagnostic-copy.ts';
import {ancCycleChannel,studioExtraSources,type StudioExtra} from '../studio-extra.ts';
import {escapeHtml as esc} from './html.ts';

type StudioFeedback={key:string;text:string};
type Alert={id:string;text:string;source?:string;dismiss?:string;polite?:boolean;detail?:string};

export function deviceAlerts(
 scanError:string,deviceError:string,notificationError:string,
 states:readonly StudioExtra[],feedback?:StudioFeedback|null,
):string {
 const alerts:Alert[]=[];
 if(scanError)alerts.push({id:'scan-error',text:localizeDiagnostic(scanError),dismiss:'clear-scan-error'});
 if(deviceError)alerts.push({id:'device-error',text:localizeDiagnostic(deviceError),dismiss:'clear-error'});
 if(notificationError)alerts.push({id:'notification-error',text:t('main.c6b8ed9f66',{p0:localizeDiagnostic(notificationError)}),dismiss:'clear-notification-error',polite:true});
 if(feedback){
  const names:Record<string,string>={mode:t('studio.fc0a28aefb'),level:t('studio.c8466516f7'),eq:t('studio.785b185fc0'),auto_pause:t('setting.pauseWhenRemoved'),dual_enabled:t('setting.connectTwoDevices')};
  alerts.push({id:'studio-setting-error',source:names[feedback.key],text:localizeDiagnostic(feedback.text)});
 }
 for(const state of states){
  let text='',detail='';
  if(state.key==='anc_cycle'){
   if(state.error)text=t('studio_extra.2b0a2e1c3f');
   else if(!ancCycleChannel(state))text=t('studio_extra.96ce61acde');
   else if(state.feedback&&!state.confirmed)text=t('studio_extra.a697b1b2cc');
  }else if(state.error){
   text=t(state.key==='double'||state.key==='long'?'studio_extra.2942e56f8f':'studio_extra.6bafee6b76');
   detail=localizeDiagnostic(state.error);
  }
  if(text)alerts.push({id:'studio-error-'+state.key,source:studioExtraSources[state.key],text,detail});
 }
 return alerts.map(({id,text,source,dismiss,detail,polite})=>
  `<div class="error" id="${esc(id)}" role="${polite?'status':'alert'}">${source?`<strong>${esc(source)}</strong> · `:''}${esc(text)}${dismiss?` <button id="${dismiss}">${t('main.de32e20193')}</button>`:''}${detail?`<details class="diagnostics"><summary>${t('studio_extra.f5d01053c5')}</summary><p>${esc(detail)}</p></details>`:''}</div>`
 ).join('');
}
