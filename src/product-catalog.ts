import {t,localizeMetadata} from './i18n.ts';
import {productArtwork,productImage,productColor,resolveProductArtwork} from './appearance.ts';
import {profileFor,acceptanceFor} from './catalog.ts';
import {glyph} from './icons.ts';
import {searchKey} from './ui/search.ts';
import {escapeHtml as esc} from './ui/html.ts';
import type {Device} from './model.ts';

const brands=['all','huawei','honor','choice'] as const;
export type CatalogFilter={brand:typeof brands[number];query:string};
export const initialCatalogFilter=():CatalogFilter=>({brand:'all',query:''});

function brandFor(name:string){
 return name.startsWith('HONOR CHOICE ')?'choice':name.startsWith('HONOR ')?'honor':'huawei';
}

function productKey(value:string){
 return searchKey(value).replace(/^华为/,'huawei').replace(/^荣耀亲选/,'honorchoice').replace(/^荣耀/,'honor');
}

function matchesProduct(names:readonly string[],q:string){
 if(!q)return true;
 return names.some(name=>{
  const key=productKey(name);
  if(key.includes(q))return true;
  // A query such as “荣耀亲选 X5 Pro” may omit the Earbuds family name.
  const prefix=/^(honorchoice|honor|huawei)/.exec(q)?.[0];
  return !!prefix&&key.startsWith(prefix)&&key.slice(prefix.length).includes(q.slice(prefix.length));
 });
}

function catalogCard(product:typeof productArtwork[number],devices:readonly Device[]){
 const name=product.names[0],profile=profileFor(product.kind);
 const brand=brandFor(name);
 const displayName=localizeMetadata(profile?.display_name??name);
 // Search aliases are for discovery only. Device actions need a matching identity.
 const matches=devices.filter(d=>d.kind===product.kind&&product.names.some(n=>n.toLowerCase()===d.name.trim().toLowerCase()));
 const device=matches.find(d=>d.connected)??matches[0];
 const acceptance=acceptanceFor(product.kind);
 const artwork=resolveProductArtwork(product.kind,null,name);
 const color=artwork.colorName&&localizeMetadata(artwork.colorName)!==t('catalog.b93067ccd1')?productColor(product.kind,null,name):'';
 const note=brand==='choice'?t('catalog.choiceReadOnly'):brand==='honor'?t('catalog.honorReadOnly'):'';
 const status=device?.connected?t('product_catalog.5be0323e8a'):device?t('product_catalog.ad37e4a66a'):t('product_catalog.60f17905c7');
 return `<article class="catalog-card" role="listitem" data-reconcile-key="product-${esc(name)}"
   data-product-name="${esc(name)}" data-product-kind="${esc(product.kind)}" data-brand="${brand}">
  ${productImage(product.kind,null,name).replace('<img ','<img loading="lazy" decoding="async" ')}
  <strong>${esc(displayName)}</strong>
  ${color?`<small>${color}</small>`:''}
  ${acceptance?`<small class="catalog-note" title="${esc(acceptance.detail)}">${esc(acceptance.label)}</small>`:''}
  ${note?`<small class="catalog-note">${esc(note)}</small>`:''}
  <div class="catalog-footer">
   <span class="catalog-status${device?.connected?' connected':''}">${esc(status)}</span>
   ${device?`<button type="button" data-catalog-device="${esc(device.id)}" aria-label="${t('product_catalog.8686a751ec')}" title="${t('product_catalog.8686a751ec')}">${glyph('chevronDown')}</button>`:''}
  </div>
 </article>`;
}

export function renderProductCatalog(open:boolean,devices:readonly Device[]){
 const title=t('product_catalog.198a542a09');
 const label=t('catalog.search');
 const controls=brands.map(brand=>`<button type="button" data-catalog-brand="${brand}" aria-pressed="${brand==='all'}">${t(`catalog.brand.${brand}`)}</button>`).join('');
 return `<section class="compatibility-catalog" aria-labelledby="catalog-title">
  <h2 id="catalog-title"><button id="catalog-toggle" type="button" aria-expanded="${open}" aria-controls="device-catalog">
   ${title}${glyph('chevronDown')}
  </button></h2>
  <div id="device-catalog" ${open?'':'hidden'}>${open?`
   <div class="catalog-toolbar">
    <input id="catalog-search" type="search" aria-keyshortcuts="Control+f" class="search-control" aria-label="${label}" placeholder="${label}" aria-controls="catalog-results">
    <div class="catalog-brands" role="group" aria-label="${t('catalog.brand')}">${controls}</div>
   </div>
   <p id="catalog-count" role="status">${t('catalog.results',{count:productArtwork.length})}</p>
   <div id="catalog-results" class="catalog-grid" role="list" aria-label="${title}">${productArtwork.map(product=>catalogCard(product,devices)).join('')}</div>
   <div id="catalog-empty" class="search-empty" hidden><p>${t('catalog.empty')}</p><button id="catalog-reset" type="button">${t('catalog.clear')}</button></div>`:''}
  </div>
 </section>`;
}

export function filterProductCatalog(root:ParentNode,filter:CatalogFilter){
 const cards=root.querySelectorAll<HTMLElement>('.catalog-card');
 const q=productKey(filter.query);
 let count=0;
 cards.forEach((card,i)=>{
  const brandMatch=filter.brand==='all'||filter.brand===card.dataset.brand;
  const match=brandMatch&&(!q||matchesProduct([...productArtwork[i].names,card.querySelector('strong')!.textContent],q));
  if(card.hidden===match)card.hidden=!match;
  if(match)count++;
 });
 for(const button of root.querySelectorAll<HTMLElement>('[data-catalog-brand]')){
  const selected=String(button.dataset.catalogBrand===filter.brand);
  if(button.getAttribute('aria-pressed')!==selected)button.setAttribute('aria-pressed',selected);
 }
 const status=root.querySelector('#catalog-count');
 const label=t('catalog.results',{count});
 if(status&&status.textContent!==label)status.textContent=label;
 const empty=root.querySelector<HTMLElement>('#catalog-empty');
 if(empty)empty.hidden=count!==0;
}

/** Keep images, keyboard focus and the current query through device updates. */
export function bindProductCatalog(root:HTMLElement,filter:CatalogFilter){
 const search=root.querySelector<HTMLInputElement>('#catalog-search');
 if(!search)return;
 if(search.value!==filter.query)search.value=filter.query;
 const update=()=>filterProductCatalog(root,filter);
 if(filter.query||filter.brand!=='all')update();
 search.oninput=()=>{filter.query=search.value;update()};
 for(const button of root.querySelectorAll<HTMLButtonElement>('[data-catalog-brand]')){
  button.onclick=()=>{filter.brand=button.dataset.catalogBrand as CatalogFilter['brand'];update()};
 }
 const reset=root.querySelector<HTMLButtonElement>('#catalog-reset')!;
 reset.onclick=()=>{
  Object.assign(filter,initialCatalogFilter());
  search.value='';
  update();
  search.focus({preventScroll:true});
 };
}
