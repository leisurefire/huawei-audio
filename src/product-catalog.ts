import {t,localizeMetadata} from './i18n.ts';
import {productArtwork,productImage,productColor} from './appearance.ts';
import {deviceProfiles,profileFor,acceptanceFor} from './catalog.ts';
import {escapeHtml as esc} from './ui/html.ts';
import type {Device} from './model.ts';

export function renderProductCatalog(open:boolean,devices:readonly Device[]){
 const count=deviceProfiles.reduce((n,p)=>n+p.names.length,0);
 const cards=open?productArtwork.map(product=>{
  const profile=profileFor(product.kind);
  const matches=devices.filter(d=>d.kind===product.kind&&product.names.some(name=>name.toLowerCase()===d.name.trim().toLowerCase()));
  const device=matches.find(d=>d.connected)??matches[0];
  const name=localizeMetadata(profile?.display_name??product.names[0]);
  const acceptance=acceptanceFor(product.kind);
  const note=profile?.source==='honor-choice-spp'?t('catalog.choiceReadOnly'):
   product.names[0].startsWith('HONOR Earbuds 2')?t('catalog.honorReadOnly'):null;
  return `<article class="catalog-card" role="listitem" data-product-name="${esc(product.names[0])}" data-product-kind="${esc(product.kind)}">
   ${productImage(product.kind,null,product.names[0]).replace('<img ','<img loading="lazy" ')}
   <strong>${esc(name)}</strong>
   ${acceptance?`<small class="validation-badge" title="${esc(acceptance.detail)}">${esc(acceptance.label)}</small><small>${esc(acceptance.detail)}</small>`:''}
   ${note?`<small>${esc(note)}</small>`: ''}
   ${product.names.length>1?`<small>${product.names.slice(1).map(esc).join(' · ')}</small>`:''}
   <small>${productColor(product.kind,null,product.names[0])}</small>
   <span class="catalog-status ${device?.connected?'connected':''}">${device?.connected?t('product_catalog.5be0323e8a'):device?t('product_catalog.ad37e4a66a'):t('product_catalog.60f17905c7')}</span>
   ${device?`<button data-catalog-device="${esc(device.id)}">${t('product_catalog.8686a751ec')}</button>`:''}
  </article>`;
 }).join(''):'';
 return `<section class="compatibility-catalog"><button id="catalog-toggle" aria-expanded="${open}" aria-controls="device-catalog">${open?t('product_catalog.3c1903a37a'):t('product_catalog.71a695f4aa')}<span>${t('product_catalog.dcc24433a1', {p2: productArtwork.length, p3: count})}</span></button><div id="device-catalog" ${open?'':'hidden'}><p class="muted">${t('product_catalog.93844ca228')}</p><div class="catalog-grid" role="list" aria-label="${t('product_catalog.198a542a09')}">${cards}</div></div></section>`;
}
