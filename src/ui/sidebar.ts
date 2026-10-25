import type {Device} from '../model.ts';
import {productImage} from '../appearance.ts';
import {escapeHtml as esc} from './html.ts';
import {glyph} from '../icons.ts';

export function renderSidebar(devices:Device[],selected:string|undefined,page:'devices'|'settings'|'about',collapsed=false):string {
 const toggleLabel=collapsed?'展开侧栏':'折叠侧栏';
 const toggleIcon='<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path class="sidebar-toggle-chevron" d="m16 9-3 3 3 3"/></svg>';
 return `<aside class="device-sidebar${collapsed?' sidebar-collapsed':''}" aria-label="耳畔导航">
 <div class="brand" data-tauri-drag-region><img class="brand-icon" src="/app-icon.png" width="28" height="28" alt=""><span>耳畔</span></div>
 <div class="sidebar-toolbar"><button id="device-page" class="sidebar-label ${page==='devices'&&!devices.length?'active':''}" ${page==='devices'&&!devices.length?'aria-current="page"':''} aria-label="我的设备" title="我的设备">${glyph('headphones')}<span class="sidebar-nav-text">我的设备</span></button><button id="sidebar-toggle" type="button" class="sidebar-toggle" aria-label="${toggleLabel}" title="${toggleLabel}" aria-expanded="${!collapsed}" aria-controls="sidebar-navigation">${toggleIcon}</button></div>
 <div class="sidebar-navigation" id="sidebar-navigation">
 <nav class="sidebar-library" aria-label="我的设备">
 <div class="sidebar-devices" id="sidebar-devices">${devices.length?devices.map(device=>{
  const active=page==='devices'&&device.id===selected;
  return `<button class="nav nav-device ${active?'active':''}" data-device="${esc(device.id)}" ${active?'aria-current="page"':''} data-sort-device="${esc(device.id)}" title="${esc(device.name)}" aria-label="${esc(device.name)}，${device.connected?'已连接':'未连接'}">
   <span class="sidebar-product" aria-hidden="true">${productImage(device.kind,undefined,device.name)}</span>
   <span class="sidebar-device-copy"><span>${esc(device.name.replace(/^HUAWEI /,''))}</span><small><i class="status-dot ${device.connected?'on':''}"></i>${device.connected?'已连接':'未连接'}</small></span>
  </button>`;
 }).join(''):'<p class="sidebar-empty">连接设备后会显示在这里</p>'}</div></nav>
 <nav class="sidebar-utility" aria-label="应用"><button class="nav ${page==='settings'?'active':''}" id="settings" ${page==='settings'?'aria-current="page"':''} aria-label="偏好设置" title="偏好设置">${glyph('settings')}<span class="sidebar-nav-text">偏好设置</span></button><button class="nav ${page==='about'?'active':''}" id="about" ${page==='about'?'aria-current="page"':''} aria-label="关于" title="关于">${glyph('info')}<span class="sidebar-nav-text">关于</span></button></nav>
 </div>
 </aside>`;
}
