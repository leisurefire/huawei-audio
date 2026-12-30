import {localizeDiagnostic} from './diagnostic-copy.ts';
import {t} from './i18n.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {switchControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';
import {glyph} from './icons.ts';
import {loadingStatus} from './ui/loading.ts';
export type DiagnosticStatus={enabled:boolean;directory:string;bytes:number;maxBytes:number;lastError:string|null};
export type DiagnosticView={status:DiagnosticStatus|null;busy:boolean;error:string};
export function renderDiagnostics(view:DiagnosticView,available:boolean):string {
 const s=view.status;
 const label=t('diagnostics.a0d22facb7');
 const toggle=settingRow({
  icon:'chip',label,controlId:'diagnostics-enabled',
  description:t(available?'diagnostics.130c6ca081':'diagnostics.7517bccc9f'),
  content:switchControl({
   id:'diagnostics-enabled',label,describedBy:'diagnostics-enabled-description',
   checked:s?.enabled??false,disabled:!available||view.busy||!s,
  }),
 });
 const status=s?.lastError?t('diagnostics.f18063e5be'):s?.enabled?t('diagnostics.40291bdda3'):t('diagnostics.6744b4c6a9');
 const info=s?status+t('diagnostics.84f6de4c2b',{p0:(s.bytes/1024).toFixed(1)}):t('diagnostics.4ca01252aa');
 const error=view.error||s?.lastError;
 return `<section class="card feature-card" id="local-diagnostics" aria-labelledby="diagnostics-title">
  <h2 id="diagnostics-title">${t('diagnostics.cd38c882fb')}</h2>
  ${toggle}
  ${error?`<p class="notification-result is-error" role="alert">${esc(localizeDiagnostic(error))}</p>`:''}
  ${available?`<div class="diagnostic-actions">
    <span class="muted" role="status">${view.busy?loadingStatus(t('diagnostics.loading')):esc(info)}</span>
    <button id="diagnostics-open" ${view.busy||!s?'disabled':''}>${t('diagnostics.6e15bd283c')}${glyph('expand')}</button>
    <button id="diagnostics-refresh" ${view.busy?'disabled':''}>${glyph('refresh')}${t('diagnostics.802a407c77')}</button>
   </div>`:''}
  <details id="diagnostics-details" class="diagnostics">
   <summary>${t(available?'diagnostics.details':'diagnostics.previewDetails')}</summary>
   <p>${t('diagnostics.db08e9e549')}</p>
   ${s?`<p class="diagnostic-path">${esc(s.directory)}</p>`:''}
  </details>
 </section>`;
}
