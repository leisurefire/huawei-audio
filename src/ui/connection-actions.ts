import {t} from '../i18n.ts';
import {glyph} from '../icons.ts';
import type {Device} from '../model.ts';
import {escapeHtml as esc} from './html.ts';
import {starRing} from './loading.ts';

function bluetoothButton(primary=false){
 return `<button id="open-bluetooth" class="${primary?'primary':''}">${glyph('bluetooth')}${t('bluetooth.open')}</button>`;
}

export function emptyDevices(panel:boolean,native:boolean){
 return `<section class="card empty empty-devices">
  <div class="empty-device-icon">${glyph('headphones')}</div>
  <h2>${t(panel?'main.c378a35eab':'main.2b1e4d36e3')}</h2>
  <p>${t('bluetooth.pair')}</p>
  <div class="empty-actions">
   ${native?bluetoothButton(true):''}
   ${panel?'':`<button id="browse-products">${t('bluetooth.catalog')}</button>`}
  </div>
 </section>`;
}

/** Reconnect only a device previously seen connected under this exact identity. */
export function offlineActions(device:Device,known:boolean,connecting:string,disabled:boolean){
 if(device.connected)return '';
 const pending=connecting===device.id;
 const message=pending?t('bluetooth.waiting',{name:device.name}):t(known?'bluetooth.reconnect':'bluetooth.offline');
 return `<div class="offline-actions">
  <p class="muted" role="status">${esc(message)}</p>
  <div class="offline-buttons">${bluetoothButton()}${known?`<button class="primary" id="connect-product" data-reconnect="${esc(device.id)}" aria-busy="${pending}" ${disabled||connecting?'disabled':''}>${pending?starRing()+t('main.8be0ea36a9'):t('bluetooth.connect')}</button>`:''}</div>
 </div>`;
}
