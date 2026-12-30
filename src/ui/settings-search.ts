import {searchKey} from './search.ts';

const deviceRows=[
 ':scope>.setting-line',':scope>.feature-row',':scope>.noise-control',
 ':scope>.studio-anc-cycle',':scope>.studio-extra-item',':scope>.wear-status',
 ':scope>.diagnostic-actions','.peer-tile',
].join(',');

function matches(node:Element,query:string){
 return searchKey(node.textContent??'').includes(query);
}
function show(node:HTMLElement,visible:boolean){
 if(node.hidden===visible)node.hidden=!visible;
}

function filterCard(card:HTMLElement,query:string,preferences:boolean,groupMatch:boolean){
 // Match whole groups for a section heading. Keep a probe and its controls
 // together, and keep the low battery switch next to the threshold it enables.
 const headings=preferences?'h2,.notification-permission,.notification-result,.notification-actions':'.module-subtitle';
 const showAll=!query||groupMatch||[...card.querySelectorAll(headings)].some(el=>matches(el,query));
 const selector=preferences?'.preference-item,.notification-preferences>.feature-row':deviceRows;
 const rows=[...card.querySelectorAll<HTMLElement>(selector)];
 const selected=new Set(rows.filter(row=>showAll||matches(row,query)));
 if(preferences&&!showAll){
  const linked=rows.filter(row=>row.querySelector('#notification-pref-low,#low-threshold'));
  if(linked.some(row=>selected.has(row)))linked.forEach(row=>selected.add(row));
 }
 for(const row of rows)show(row,selected.has(row));
 show(card,showAll||selected.size>0||(!rows.length&&matches(card,query)));
}

/** Filtering changes visibility only. Focus, option values and pending work stay live. */
export function filterSettings(root:ParentNode,query:string):void {
 const q=searchKey(query);
 const page=root.querySelector('.preferences-page');
 const sections=[...(page??root).querySelectorAll<HTMLElement>(page?':scope>.desktop-scroll>.card':'.device-module')];
 for(const section of sections){
  if(page){filterCard(section,q,true,false);continue}
  const title=section.querySelector('.module-title');
  const groupMatch=!!title&&matches(title,q);
  const cards=[...section.querySelectorAll<HTMLElement>('.module-body>.card')];
  for(const card of cards)filterCard(card,q,false,groupMatch);
  show(section,cards.some(card=>!card.hidden));
 }
 const empty=root.querySelector<HTMLElement>('#preferences-search-empty,#setting-search-empty');
 if(empty)show(empty,!!q&&sections.every(section=>section.hidden));
}
