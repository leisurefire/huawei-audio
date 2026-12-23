import {t,currentLocale} from '../i18n.ts';
import {productColor,productImage} from '../appearance.ts';
import {batteryMarkup} from '../battery.ts';
import type {Device,Reading} from '../model.ts';
import {escapeHtml} from './html.ts';
import {settingRow} from './setting-row.ts';

export function deviceSummary(device:Device,reading:Reading|undefined,demo:boolean):string {
 return `<section class="card summary-card"><div class="setting-line device-summary">${productImage(device.kind,reading?.appearance,device.name)}<div class="line-copy"><h2>${escapeHtml(device.name)}</h2><span class="muted"><i class="status-dot ${device.connected?'on':''}" aria-hidden="true"></i>${demo?t('device_sections.87941891f1'):''}${device.connected?t('device_sections.5be0323e8a'):t('device_sections.3d52574ce1')}</span></div></div><div class="setting-line battery-line"><span>${t('device_sections.1c69b1aa72')}</span>${batteryMarkup(reading,device.kind)}</div><p class="sample">${reading?t('device_sections.50f2ee34be', {p0: new Date(reading.sampled).toLocaleTimeString(currentLocale())}):t('device_sections.69d970e402')}</p></section>`;
}

export function deviceInformation(device:Device,reading:Reading|undefined):string {
 const row=(label:string,content:string)=>settingRow({label,content:`<span class="muted">${content}</span>`,layout:'setting',readOnly:true});
 return `<h3 class="group-label">${t('device_sections.6c07bb6fd4')}</h3><section class="card info-rows">${row(t('device_sections.2ae75e1681'),productColor(device.kind,reading?.appearance,device.name))}${row(t('device_sections.322408c53b'),escapeHtml(reading?.model||t('device_sections.3b33079800')))}${row(t('device_sections.e5b17aa7b4'),escapeHtml(reading?.firmware||t('device_sections.3b33079800')))}</section>`;
}
