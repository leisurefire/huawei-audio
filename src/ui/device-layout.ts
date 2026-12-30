import {t} from '../i18n.ts';
import {glyph,type IconName} from '../icons.ts';

/** Group existing controls without changing their identities or write handlers.
 * This runs on the detached render tree, before reconciliation preserves focus. */
export function groupDeviceModules(root:HTMLElement):void {
 const host=root.querySelector<HTMLElement>('.device-content');
 if(!host?.querySelector('.summary-card'))return;
 host.classList.add('device-modules');
 // FreeClip's protocol returns one flat settings list. Place each existing row
 // with its task, keeping the original input, pending state and description.
 const sound=host.querySelector('#eq-select')?.closest('.card');
 const connections=host.querySelector('#device-connections');
 for(const key of ['low_latency','quality']){
  const row=host.querySelector('#feature-'+key)?.closest('.feature-row');
  if(sound&&row)sound.append(row);
 }
 const dual=host.querySelector('#feature-dual_enabled')?.closest('.feature-row');
 if(connections&&dual)connections.querySelector('h2')?.after(dual);
 const groups=[
  {id:'sound',title:t('device_layout.3cd68a79e1'),icon:'volume',selector:'#studio-sound,#studio-anc-settings,#supported-sound',extra:sound},
  {id:'interaction',title:t('device_layout.ce519b5266'),icon:'tap',selector:'#studio-interaction,#studio-wearing,#supported-gestures,#freeclip-interaction'},
  {id:'connections',title:t('device_layout.fc16aec85d'),icon:'multipoint',selector:'#studio-connections,#device-connections,#supported-connectivity'},
  {id:'studio-extras',title:t('device_layout.6c63f938d9'),icon:'settings',selector:'#studio-extras'},
  {id:'clip2-extras',title:t('device_layout.d66f6f6acc'),icon:'settings',selector:'#supported-clip2-extras'},
  {id:'information',title:t('device_layout.6c07bb6fd4'),icon:'info',selector:'.info-rows'},
 ];
 host.querySelectorAll(':scope>.group-label').forEach(label=>label.remove());
 for(const group of groups){
  const cards=[...(group.extra?[group.extra]:[]),...host.querySelectorAll(group.selector)];
  if(!cards.length)continue;
  const section=document.createElement('section');
  section.id='module-'+group.id;section.className='device-module';
  section.setAttribute('aria-labelledby',section.id+'-title');
  const title=document.createElement('h2');title.id=section.id+'-title';title.className='module-title';
  title.innerHTML=glyph(group.icon as IconName);title.append(document.createTextNode(group.title));
  const body=document.createElement('div');body.className='module-body';
  // Module headings carry the section hierarchy. Keep useful subheadings such
  // as Studio's separate interaction/wearing cards, at the next heading level.
  for(const card of cards){
   card.querySelectorAll(':scope>h2,:scope>.section-heading>h2,:scope>.connections-heading>h2').forEach(heading=>{
    // Single-card headings are hidden on desktop. Keep live status on the visible title.
    if(cards.length===1){
     const loading=heading.querySelector('.heading-loading');
     if(loading)title.append(loading);
    }
    const sub=document.createElement('h3');sub.className='module-subtitle';sub.append(...heading.childNodes);heading.replaceWith(sub);
   });
   body.append(card);
  }
  section.append(title,body);host.append(section);
 }
 const empty=document.createElement('p');empty.id='setting-search-empty';empty.className='setting-search-empty';empty.hidden=true;empty.setAttribute('role','status');empty.textContent=t('device_layout.d6f233acb7');host.append(empty);
}

export function filterDeviceModules(root:ParentNode,query:string):void {
 const q=query.trim().toLocaleLowerCase();
 const modules=[...root.querySelectorAll<HTMLElement>('.device-module')];
 for(const module of modules){
  const title=module.querySelector('.module-title')?.textContent??'';
  const cards=[...module.querySelectorAll<HTMLElement>('.module-body>.card')];
  for(const card of cards){
   const rows=[...card.querySelectorAll<HTMLElement>('.setting-line,.feature-row,.peer-tile,.noise-control,.studio-anc-cycle')].filter(row=>row.matches('.noise-control')||!row.closest('.noise-control'));
   for(const row of rows)row.hidden=!!q&&!`${title} ${row.textContent}`.toLocaleLowerCase().includes(q);
   card.hidden=!!q&&(rows.length?rows.every(row=>row.hidden):!`${title} ${card.textContent}`.toLocaleLowerCase().includes(q));
  }
  module.hidden=cards.every(card=>card.hidden);
 }
 const empty=root.querySelector<HTMLElement>('#setting-search-empty');
 if(empty)empty.hidden=!q||modules.some(module=>!module.hidden);
}
