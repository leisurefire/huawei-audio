import {productColor,productImage} from '../appearance.ts';
import {batteryMarkup} from '../battery.ts';
import type {Device,Reading} from '../model.ts';
import {escapeHtml} from './html.ts';
import {settingRow} from './setting-row.ts';

export function deviceSummary(device:Device,reading:Reading|undefined,demo:boolean):string {
 return `<section class="card summary-card"><div class="setting-line device-summary">${productImage(device.kind,reading?.appearance,device.name)}<div class="line-copy"><h2>${escapeHtml(device.name)}</h2><span class="muted"><i class="status-dot ${device.connected?'on':''}" aria-hidden="true"></i>${demo?'模拟设备 · ':''}${device.connected?'已连接':'未连接'}</span></div></div><div class="setting-line battery-line"><span>电量</span>${batteryMarkup(reading,device.kind)}</div><p class="sample">${reading?`更新于 ${new Date(reading.sampled).toLocaleTimeString()}`:'等待读取电量'}</p></section>`;
}

export function deviceInformation(device:Device,reading:Reading|undefined):string {
 const row=(label:string,content:string)=>settingRow({label,content:`<span class="muted">${content}</span>`,layout:'setting',readOnly:true});
 return `<h3 class="group-label">设备信息</h3><section class="card info-rows">${row('配色',productColor(device.kind,reading?.appearance,device.name))}${row('型号',escapeHtml(reading?.model||'未读取'))}${row('固件版本',escapeHtml(reading?.firmware||'未读取'))}</section>`;
}
