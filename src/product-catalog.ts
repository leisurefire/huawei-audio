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
  const name=profile?.display_name??product.names[0];
  const acceptance=acceptanceFor(product.kind);
  return `<article class="catalog-card" role="listitem" data-product-name="${esc(product.names[0])}" data-product-kind="${esc(product.kind)}">
   ${productImage(product.kind,null,product.names[0]).replace('<img ','<img loading="lazy" ')}
   <strong>${esc(name)}</strong>
   ${acceptance?`<small class="validation-badge" title="${esc(acceptance.detail)}">${esc(acceptance.label)}</small><small>${esc(acceptance.detail)}</small>`:''}
   ${product.names.length>1?`<small>${product.names.slice(1).map(esc).join(' · ')}</small>`:''}
   <small>${productColor(product.kind,null,product.names[0])}</small>
   <span class="catalog-status ${device?.connected?'connected':''}">${device?.connected?'已连接':device?'已配对 · 未连接':'尚未发现'}</span>
   ${device?`<button data-catalog-device="${esc(device.id)}">查看设备</button>`:''}
  </article>`;
 }).join(''):'';
 return `<section class="compatibility-catalog"><button id="catalog-toggle" aria-expanded="${open}" aria-controls="device-catalog">${open?'收起产品库':'查看支持的设备'}<span>${productArtwork.length} 款 · ${count} 个设备名称</span></button><div id="device-catalog" ${open?'':'hidden'}><p class="muted">部分机型尚待实机验证，具体功能以设备返回为准。</p><div class="catalog-grid" role="list" aria-label="支持的音频设备">${cards}</div></div></section>`;
}
