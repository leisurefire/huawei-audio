import {t} from './i18n.ts';
import {batterySlots} from './catalog.ts';
import {chargingLabel,type Reading} from './model.ts';
import {glyph} from './icons.ts';

function charge(r?:Reading){
 const label=chargingLabel(r);
 const bolt=r?.charging===true?`<span class="charging-indicator" role="img" aria-label="${t('battery.3104270344')}"><svg viewBox="0 0 16 20" aria-hidden="true"><path d="M9.5 1 2 11h5l-.5 8L14 8H9Z" fill="currentColor"/></svg></span>`:'';
 return `${bolt}<span class="charging-status visually-hidden" aria-live="polite">${label}</span>`;
}
function percent(value:number|null|undefined){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?Math.round(value):null}
export function batteryMarkup(r:Reading|undefined,kind:string|undefined){
 const slots=batterySlots(kind);
 if(slots.length===1){
  const value=percent(r?.battery[slots[0].index]);
  return `<div class="batteries battery-ring" role="img" aria-label="${t('battery.1c08c6b27f', {p0: value===null?t('battery.4d8c1c5b42'):value+'%', p1: chargingLabel(r)})}"><div><svg class="battery-dial" viewBox="0 0 64 64" aria-hidden="true"><circle class="battery-track" cx="32" cy="32" r="27"/><circle class="battery-progress" cx="32" cy="32" r="27" pathLength="100" stroke-dasharray="${value??0} 100" ${!value?'visibility="hidden"':''}/></svg><strong aria-hidden="true">${value??'—'}${value===null?'':'<small>%</small>'}</strong></div>${charge(r)}</div>`;
 }
 return `<div class="batteries">${slots.map(({label,index})=>{const value=percent(r?.battery[index]);return `<div><span>${glyph(index===0?'battery':index===3?'case':'ear')}${label}</span><strong>${value??'—'}${value===null?'':'<small>%</small>'}</strong><i style="--level:${value??0}%"></i></div>`}).join('')}${charge(r)}</div>`;
}
