import {filterDeviceModules} from './device-layout.ts';

/** Both desktop pages keep their real controls and state while filtering. */
export function filterSettings(root:ParentNode,query:string):void {
 const page=root.querySelector('.preferences-page');
 if(!page){filterDeviceModules(root,query);return;}
 const q=query.trim().toLocaleLowerCase();
 const matches=(value:string|null|undefined)=>!q||(value??'').toLocaleLowerCase().includes(q);
 const cards=[...page.querySelectorAll<HTMLElement>(':scope>.desktop-scroll>.card')];
 for(const card of cards){
  const rows=[...card.querySelectorAll<HTMLElement>('.preference-item,.notification-preferences>.feature-row')];
  const groupMatch=matches(card.querySelector('h2')?.textContent)
   ||(q&&[...card.querySelectorAll('.notification-permission,.notification-result,.notification-actions')].some(item=>matches(item.textContent)));
  for(const row of rows)row.hidden=!!q&&!groupMatch&&!matches(row.textContent);
  card.hidden=!!q&&!groupMatch&&(rows.length?rows.every(row=>row.hidden):!matches(card.textContent));
 }
 const empty=page.querySelector<HTMLElement>('#preferences-search-empty');
 if(empty)empty.hidden=!q||cards.some(card=>!card.hidden);
}
