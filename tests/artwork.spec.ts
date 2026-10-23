import {test,expect} from '@playwright/test';
import {productArtwork} from '../src/appearance';

const multiple=productArtwork.find(p=>Object.keys(p.colors).length>1)!;
const ordered=Object.keys(multiple?.colors??{}).sort((a,b)=>parseInt(a,16)-parseInt(b,16));

async function harness(page:any,identity?:{model_id:string;color_id:string}){
 await page.goto('/src/product-artwork.json');
 await page.evaluate(async({kind,name,identity}:any)=>{
  const module=await import('/src/appearance.ts');
  const root=document.createElement('div');root.id='artwork-test';document.body.replaceChildren(root);
  module.installArtworkFallbacks(root);
  root.innerHTML=module.productImage(kind,identity,name);
  (window as any).rerender=(nextIdentity=identity)=>{
   const next=document.createElement('div');next.innerHTML=module.productImage(kind,nextIdentity,name);
   return import('/src/reconcile.ts').then(m=>m.reconcile(root,next));
  };
 },{kind:multiple.kind,name:multiple.names[0],identity});
}

test('failed exact image falls back to its own minimum color once and survives reconciles',async({page})=>{
 const minimum=multiple.colors[ordered[0]].image,chosen=multiple.colors[ordered.at(-1)!].image;
 let failedRequests=0;await page.route('**'+chosen,route=>{failedRequests++;return route.abort()});
 await harness(page,{model_id:multiple.modelId!,color_id:ordered.at(-1)!});
 const img=page.locator('#artwork-test img');await expect(img).toHaveAttribute('src',minimum);await expect(img).toHaveJSProperty('complete',true);expect(await img.evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
 await expect(page.locator('#artwork-test .product')).toHaveAttribute('aria-label',/（默认）/);
 const node=await img.elementHandle();for(let i=0;i<4;i++)await page.evaluate(()=>(window as any).rerender());
 expect(await node!.evaluate(n=>n===document.querySelector('#artwork-test img'))).toBe(true);expect(failedRequests).toBe(1);
});

test('a later exact identity replaces only the image source and an invalid identity returns to the default',async({page})=>{
 const minimum=multiple.colors[ordered[0]].image,chosen=multiple.colors[ordered.at(-1)!].image;
 await harness(page);const img=page.locator('#artwork-test img');await expect(img).toHaveAttribute('src',minimum);
 const node=await img.elementHandle();
 await page.evaluate(identity=>(window as any).rerender(identity),{model_id:multiple.modelId!,color_id:ordered.at(-1)!});
 await expect(img).toHaveAttribute('src',chosen);await expect(page.locator('#artwork-test .product')).not.toHaveAttribute('aria-label',/默认/);
 expect(await node!.evaluate(n=>n===document.querySelector('#artwork-test img'))).toBe(true);
 await page.evaluate(()=>(window as any).rerender({model_id:'FFFFFF',color_id:'00'}));
 await expect(img).toHaveAttribute('src',minimum);await expect(page.locator('#artwork-test .product')).toHaveAttribute('aria-label',/（默认）/);
});

test('when default image is unavailable the original silhouette replaces it without retry loops',async({page})=>{
 let failedRequests=0;await page.route('**/products/*.png',route=>{failedRequests++;return route.abort()});
 await harness(page);
 await expect(page.locator('#artwork-test img')).toHaveCount(0);await expect(page.locator('#artwork-test svg')).toHaveCount(1);
 await expect(page.locator('#artwork-test .product')).toHaveAttribute('aria-label',/外观示意/);
 for(let i=0;i<4;i++)await page.evaluate(()=>(window as any).rerender());
 expect(failedRequests).toBe(1);await expect(page.locator('#artwork-test img')).toHaveCount(0);
});

test('local product pictures remain available offline and are not inverted in dark mode',async({page,context})=>{
 await page.goto('/?demo=1&device=buds7');
 await expect.poll(()=>page.locator('.device-summary img').evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
 await page.evaluate(async()=>{(window as any).artworkModule=await import('/src/appearance.ts')});
 await context.setOffline(true);
 await page.evaluate(()=>{
  const {productImage,installArtworkFallbacks}=(window as any).artworkModule;
  const root=document.createElement('section');root.id='offline-artwork';document.body.append(root);installArtworkFallbacks(root);
  root.innerHTML=productImage('buds7',null,'HUAWEI FreeBuds 7');document.documentElement.dataset.theme='dark';
 });
 const image=page.locator('#offline-artwork img');await expect(image).toHaveCount(1);await expect.poll(()=>image.evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
 expect(await image.evaluate(e=>getComputedStyle(e).filter)).toBe('none');
});
