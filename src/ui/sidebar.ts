import {t} from '../i18n.ts';
import type {Device} from '../model.ts';
import {productImage} from '../appearance.ts';
import {escapeHtml as esc} from './html.ts';
import {glyph} from '../icons.ts';

export function renderSidebar(devices:Device[],selected:string|undefined,page:'devices'|'settings'|'about',collapsed=false):string {
 const toggleLabel=collapsed?t('sidebar.658ff1eade'):t('sidebar.021b16cce9');
 const toggleIcon='<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path class="sidebar-toggle-chevron" d="m16 9-3 3 3 3"/></svg>';
 return `<aside class="device-sidebar${collapsed?' sidebar-collapsed':''}" aria-label="${t('sidebar.62158a12bd')}">
 <div class="brand" data-tauri-drag-region><img class="brand-icon" src="/brand-icon.png" width="32" height="32" alt=""><span>${t('sidebar.e06ddf8080')}</span></div>
 <div class="sidebar-toolbar"><button id="device-page" class="sidebar-label ${page==='devices'&&!devices.length?'active':''}" ${page==='devices'&&!devices.length?'aria-current="page"':''} aria-label="${t('sidebar.0542b7f634')}" title="${t('sidebar.0542b7f634')}">${glyph('headphones')}<span class="sidebar-nav-text">${t('sidebar.0542b7f634')}</span></button><button id="sidebar-toggle" type="button" class="sidebar-toggle" aria-label="${toggleLabel}" title="${toggleLabel}" aria-expanded="${!collapsed}" aria-controls="sidebar-navigation">${toggleIcon}</button></div>
 <div class="sidebar-navigation" id="sidebar-navigation">
 <nav class="sidebar-library" aria-label="${t('sidebar.0542b7f634')}">
 <div class="sidebar-devices" id="sidebar-devices">${devices.length?devices.map(device=>{
  const active=page==='devices'&&device.id===selected;
  return `<button class="nav nav-device ${active?'active':''}" data-device="${esc(device.id)}" ${active?'aria-current="page"':''} data-sort-device="${esc(device.id)}" title="${esc(device.name)}" aria-label="${t('device.accessibleStatus',{name:esc(device.name),state:device.connected?t('sidebar.5be0323e8a'):t('sidebar.3d52574ce1')})}">
   <span class="sidebar-product" aria-hidden="true">${productImage(device.kind,undefined,device.name)}</span>
   <span class="sidebar-device-copy"><span>${esc(device.name.replace(/^HUAWEI /,''))}</span><small><i class="status-dot ${device.connected?'on':''}"></i>${device.connected?t('sidebar.5be0323e8a'):t('sidebar.3d52574ce1')}</small></span>
  </button>`;
 }).join(''):`<p class="sidebar-empty">${t('sidebar.14de2fd34a')}</p>`}</div></nav>
 <nav class="sidebar-utility" aria-label="${t('sidebar.63c73c4730')}"><button class="nav ${page==='settings'?'active':''}" id="settings" ${page==='settings'?'aria-current="page"':''} aria-label="${t('sidebar.57907a69fc')}" title="${t('sidebar.57907a69fc')}">${glyph('settings')}<span class="sidebar-nav-text">${t('sidebar.57907a69fc')}</span></button><button class="nav ${page==='about'?'active':''}" id="about" ${page==='about'?'aria-current="page"':''} aria-label="${t('sidebar.52d25a9e30')}" title="${t('sidebar.52d25a9e30')}">${glyph('info')}<span class="sidebar-nav-text">${t('sidebar.52d25a9e30')}</span></button></nav>
 </div>
 </aside>`;
}
