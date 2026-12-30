import {t,localizeMetadata} from './i18n.ts';
import {escapeHtml} from './ui/html.ts';
import {formFor,profileFor,type DeviceForm} from './catalog.ts';
import artwork from './product-artwork.json' with {type:'json'};
export function colorFamily(name:string){if(/黑|black|obsidian/i.test(name))return 'black';if(/金|gold/i.test(name))return 'gold';if(/紫|purple|violet/i.test(name))return 'purple';if(/白|white|beige|米色/i.test(name))return 'white';if(/粉|pink|rose/i.test(name))return 'pink';if(/蓝|blue/i.test(name))return 'blue';if(/银|silver|灰|gray|grey/i.test(name))return 'silver';return ''}
const colors:Record<string,string>={black:'#29292b',gold:'#c9b795',purple:'#b4a5c2',white:'#e8e2d5',pink:'#d1a6a0',blue:'#799bae',silver:'#a7aaaf'};
export type ProductIdentity={model_id:string;color_id:string};
export type ArtworkColor={name:string;image:string;source:string;imageColorId?:string};
export type ProductArtwork={kind:string;names:string[];modelId:string|null;marketingName:string|null;defaultColorId:string|null;colors:Record<string,ArtworkColor>;fallback?:ArtworkColor;source:string|null;missingReason?:string};
export const productArtwork=artwork as unknown as readonly ProductArtwork[];
const unavailableImages=new Set<string>();
// Catalog metadata is immutable. Keep failed image selection dynamic.
const artworkByKind=new Map<string,ProductArtwork[]>();
for(const p of productArtwork){
 const group=artworkByKind.get(p.kind)??[];
 group.push(p);artworkByKind.set(p.kind,group);
}
const sameName=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
const localImage=(path:string)=>/^\/products\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.(png|webp|svg)$/.test(path);
const validColor=(id:string,color:ArtworkColor)=>/^[0-9A-F]{2}$/.test(id)&&!!color.name&&localImage(color.image);
const normalizedId=(value:unknown,length:number)=>typeof value==='string'&&new RegExp(`^[0-9A-Fa-f]{${length}}$`).test(value)?value.toUpperCase():undefined;

/** A display identity only. This catalog never grants access to device controls. */
function artworkFor(kind:string,identity?:ProductIdentity|null,deviceName?:string){
 const candidates=artworkByKind.get(kind)??[];
 if(deviceName){
  const named=candidates.find(p=>p.names.some(n=>sameName(n,deviceName)));
  if(named)return named;
  // Shared protocol profiles can contain different physical products (HONOR / 4i).
  if(candidates.length>1)return candidates.find(p=>p.modelId===normalizedId(identity?.model_id,6));
 }
 return candidates.length===1?candidates[0]:deviceName?undefined:candidates[0];
}
const minimumColors=new Map(productArtwork.map(profile=>[
 profile,Object.entries(profile.colors).filter(([id,color])=>validColor(id,color)).sort(([a],[b])=>parseInt(a,16)-parseInt(b,16))[0]
]));
function minimumColor(profile?:ProductArtwork){return profile?minimumColors.get(profile):undefined}
function colorText(name:string,illustration:boolean,showDefault:boolean){
 const label=localizeMetadata(name);
 if(illustration)return label+t('appearance.26e09e9ebf');
 if(showDefault&&label!==t('catalog.b93067ccd1'))return label+t('appearance.a10f79ad92');
 return label;
}
export function resolveProductArtwork(kind:string,identity?:ProductIdentity|null,deviceName?:string){
 const profile=artworkFor(kind,identity,deviceName),fallback=minimumColor(profile);
 const modelId=normalizedId(identity?.model_id,6),colorId=normalizedId(identity?.color_id,2);
 const exact=!!profile&&!!modelId&&modelId===profile.modelId&&!!colorId&&validColor(colorId,profile.colors[colorId]??{name:'',image:'',source:''})?profile.colors[colorId]:undefined;
 const fallbackColor=fallback?.[1]??(profile?.fallback&&localImage(profile.fallback.image)?profile.fallback:undefined);
 const preferred=exact&&(!exact.imageColorId||exact.imageColorId===colorId)?exact:fallbackColor;
 const display=preferred&&!unavailableImages.has(preferred.image)?preferred:fallbackColor&&!unavailableImages.has(fallbackColor.image)?fallbackColor:undefined;
 const imageIsDefault=!exact||display!==exact;
 const colorName=exact?.name??fallbackColor?.name??'';
 const colorLabel=colorName?colorText(colorName,!fallback,!exact):t('appearance.5171a99e07');
 const imageName=display?.imageColorId?profile?.colors[display.imageColorId]?.name??display.name:display?.name;
 const imageLabel=display?colorText(imageName??'',!fallback,imageIsDefault):t('appearance.8fa682f8d6');
 const modelName=deviceName||profile?.marketingName||profileFor(kind)?.names[0]||t('appearance.bdea4f0a1c');
 return {kind,form:formFor(kind),modelName,image:display?.image??null,fallbackImage:fallbackColor?.image??null,colorId:exact?colorId!:fallback?.[0]??null,colorName,colorLabel,identified:!!exact,imageIsDefault,description:`${modelName} · ${imageLabel}`,profile};
}
export function productColor(kind:string,identity?:ProductIdentity|null,deviceName?:string){
 return renderColor(resolveProductArtwork(kind,identity,deviceName));
}
type SelectedArtwork=ReturnType<typeof resolveProductArtwork>;
function renderColor(selected:SelectedArtwork){
 const color=colors[colorFamily(selected.colorName)];
 const explanation=selected.identified?t('appearance.091ed9f0ed'):selected.colorId?t('appearance.8775f07c18'):selected.image?t('appearance.3e6b50e6a8'):t('appearance.00cd8af721');
 return `<span title="${explanation}" data-color-identified="${selected.identified}">${color?`<i class="color-swatch" style="background:${color}"></i>`:''}${escapeHtml(selected.colorLabel)}</span>`;
}

// Small original silhouettes describe the wearing style without fetching artwork.
const silhouettes:Record<DeviceForm,string>={
 clip:'<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><path d="M42 30C10 15 7 67 39 63M78 30c32-15 35 37 3 33" stroke="currentColor" stroke-width="9"/><ellipse cx="44" cy="30" rx="12" ry="17" fill="currentColor"/><ellipse cx="40" cy="63" rx="10" ry="13" fill="currentColor"/><ellipse cx="76" cy="30" rx="12" ry="17" fill="currentColor"/><ellipse cx="80" cy="63" rx="10" ry="13" fill="currentColor"/></svg>',
 buds:'<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><path d="M37 38v32a7 7 0 0 0 14 0V36M83 38v32a7 7 0 0 1-14 0V36" fill="currentColor"/><path d="M50 39c9-4 10-16 4-23-5-6-15-7-23-2-9 5-12 14-7 21 5 7 16 8 26 4Zm20 0c-9-4-10-16-4-23 5-6 15-7 23-2 9 5 12 14 7 21-5 7-16 8-26 4Z" fill="currentColor"/><path d="m31 22 8-3m50 3-8-3" stroke="white" stroke-opacity=".4" stroke-width="3" stroke-linecap="round"/></svg>',
 hook:'<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><path d="M43 23C36 8 17 12 16 29c-1 16 20 25 20 43m41-49c7-15 26-11 27 6 1 16-20 25-20 43" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M38 25c-2-5-8-8-13-6-6 2-8 8-6 13l8 17c2 5 8 7 13 5 6-2 8-8 6-13Zm44 0c2-5 8-8 13-6 6 2 8 8 6 13l-8 17c-2 5-8 7-13 5-6-2-8-8-6-13Z" fill="currentColor"/><path d="m28 27 8 18m56-18-8 18" stroke="white" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/></svg>',
 neckband:'<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><path d="M27 33c-5 15-8 37 6 45 15 9 39 9 54 0 14-8 11-30 6-45" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M27 48c-2-10-8-22-5-31 2-7 7-8 13-8m58 39c2-10 8-22 5-31-2-7-7-8-13-8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><rect x="31" y="3" width="16" height="12" rx="6" fill="currentColor"/><rect x="73" y="3" width="16" height="12" rx="6" fill="currentColor"/><path d="m26 47 1 12m67-12-1 12" stroke="currentColor" stroke-width="11" stroke-linecap="round"/></svg>',
 headband:'<svg viewBox="0 0 120 100" fill="none" aria-hidden="true"><path d="M24 57V41a36 36 0 0 1 72 0v16" stroke="currentColor" stroke-width="9" stroke-linecap="round"/><path d="M32 28a30 30 0 0 1 56 0" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity=".45"/><rect x="17" y="49" width="25" height="43" rx="12" fill="currentColor"/><rect x="78" y="49" width="25" height="43" rx="12" fill="currentColor"/><path d="M35 59v23m50-23v23" stroke="white" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/></svg>',
 glasses:'<svg viewBox="0 0 160 90" fill="none" aria-hidden="true"><path d="m19 42 9-23c2-5 5-7 12-7m101 30-9-23c-2-5-5-7-12-7" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M19 40c11-5 27-6 42-1 5 2 7 6 6 12l-2 11c-1 7-6 10-14 10H35c-7 0-11-4-13-11Zm122 0c-11-5-27-6-42-1-5 2-7 6-6 12l2 11c1 7 6 10 14 10h16c7 0 11-4 13-11Z" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M68 45c7-5 17-5 24 0M13 42h7m120 0h7" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>',
};

/** Legacy boolean callers may use an exact catalog color name; live callers pass IDs. */
export function productImage(device:boolean|string,appearance?:ProductIdentity|string|null,deviceName?:string){
 const kind=typeof device==='boolean'?(device?'studio':'freeclip'):device;
 let identity=typeof appearance==='object'?appearance:undefined;
 if(typeof device==='boolean'&&typeof appearance==='string'&&appearance){
  const legacyStudioNames:Record<string,string>={'曜石黑':'黑色','晨曦金':'金色'};
  const name=kind==='studio'?legacyStudioNames[appearance]??appearance:appearance;
  const profile=artworkFor(kind),named=Object.entries(profile?.colors??{}).find(([,c])=>c.name===name);
  if(profile?.modelId&&named)identity={model_id:profile.modelId,color_id:named[0]};
 }
 return renderImage(resolveProductArtwork(kind,identity,deviceName),identity,deviceName);
}

/** A catalog card uses one model default for the thumbnail and its caption. */
export function catalogArtwork(kind:string,name:string){
 const selected=resolveProductArtwork(kind,null,name);
 return {
  image:renderImage(selected,null,name,true),
  color:selected.colorName&&selected.colorLabel!==t('catalog.b93067ccd1')?renderColor(selected):'',
 };
}

function renderImage(selected:SelectedArtwork,identity?:ProductIdentity|null,deviceName?:string,lazy=false){
 const {kind}=selected,description=escapeHtml(selected.description);
 const data=`data-artwork-kind="${escapeHtml(kind)}" data-artwork-name="${escapeHtml(deviceName??'')}" data-model-id="${normalizedId(identity?.model_id,6)??''}" data-color-id="${normalizedId(identity?.color_id,2)??''}"`;
 if(selected.image)return `<div class="product product-artwork${selected.form==='headband'?' studio':''}" ${data} role="img" aria-label="${description}" title="${description}"><img${lazy?' loading="lazy"':''} src="${selected.image}" alt="" draggable="false" decoding="async"></div>`;
 return `<div class="product product-symbol ${selected.form==='headband'?'studio':'pair'}" ${data} style="color:${colors[colorFamily(selected.colorName)]??'var(--muted)'}" role="img" aria-label="${description}" title="${description}">${silhouettes[selected.form]}</div>`;
}

const fallbackRoots=new WeakSet<EventTarget>();
function failedArtwork(image:HTMLImageElement){
 const source=image.getAttribute('src')??'',host=image.closest<HTMLElement>('[data-artwork-kind]');
 if(!host||!localImage(source))return;
 unavailableImages.add(source);
 const identity=host.dataset.modelId&&host.dataset.colorId?{model_id:host.dataset.modelId,color_id:host.dataset.colorId}:undefined;
 const template=document.createElement('template');template.innerHTML=productImage(host.dataset.artworkKind!,identity,host.dataset.artworkName||undefined);
 const next=template.content.firstElementChild!;
 for(const attr of Array.from(host.attributes))if(!next.hasAttribute(attr.name))host.removeAttribute(attr.name);
 for(const attr of Array.from(next.attributes))host.setAttribute(attr.name,attr.value);
 host.replaceChildren(...Array.from(next.childNodes));
}
/** Capturing errors handles current and reconciled images with one listener per root. */
export function installArtworkFallbacks(root:HTMLElement|Document){
 if(!fallbackRoots.has(root)){root.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement)failedArtwork(event.target)},true);fallbackRoots.add(root)}
 for(const image of root.querySelectorAll<HTMLImageElement>('[data-artwork-kind] img'))if(image.complete&&image.naturalWidth===0&&image.currentSrc)failedArtwork(image);
}
