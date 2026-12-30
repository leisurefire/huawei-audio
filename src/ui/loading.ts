import {t} from '../i18n.ts';
import {escapeHtml} from './html.ts';
import {loadingSizes,orbitPath,projectOrbit,ringRadiusRatio,cometSampleOpacity} from './loading-geometry.ts';
const initialPaths=Object.fromEntries(Object.entries(loadingSizes).map(([name,size])=>[name,orbitPath(0,size)]));
const sampleMarkup=new Map<keyof typeof loadingSizes,string>();
let maskSequence=0;

/** One orbital motif for every indeterminate operation; not a percentage meter. */
export function starRing(size:'small'|'medium'|'large'='small'):string {
 // Native samples form the alpha mask, including their actual overlap after
 // projection. The visible geometry remains one continuous equal-width curve.
 const maskId=`star-ring-mask-${++maskSequence}`;
 const samples=sampleMarkup.get(size)??Array.from({length:20},(_,i)=>{
  const index=19-i,point=projectOrbit(-index*3,loadingSizes[size]);
  return `<circle class="star-ring-sample" style="--sample-motion:var(--sample-motion-${index});--sample-alpha:${cometSampleOpacity(index).toFixed(8)};cx:${point.x.toFixed(5)}px;cy:${point.y.toFixed(5)}px"/>`;
 }).join('');
 sampleMarkup.set(size,samples);
 return `<span class="star-ring star-ring--${size}" aria-hidden="true"><span class="star-ring-scene"><svg class="star-ring-track" viewBox="0 0 64 64" focusable="false"><circle cx="32" cy="32" r="${64*ringRadiusRatio}"/></svg><span class="star-ring-comet"><svg class="star-ring-tail" viewBox="0 0 64 64" focusable="false"><defs><mask id="${maskId}" data-reconcile-key="star-ring-mask" maskUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="80" style="mask-type:alpha">${samples}</mask></defs><path class="star-ring-trail" mask="url(#${maskId})" style="d:path('${initialPaths[size]}')"/></svg></span></span></span>`;
}

/** Visible text owns the accessible name; decorative geometry never announces twice. */
export function loadingStatus(label:string,size:'small'|'medium'|'large'='small'):string {
 return `<span class="loading-status" role="status">${starRing(size)}<span>${escapeHtml(label)}</span></span>`;
}

export function markSettingPending(row:Element|null):void {
 if(!row)return;
 row.setAttribute('aria-busy','true');
 row.classList.add('setting-pending');
 if(!row.querySelector(':scope > .setting-loading'))row.insertAdjacentHTML('beforeend',`<span class="setting-loading" role="status" aria-label="${t('loading.a1b04ff5eb')}">${starRing()}</span>`);
}
