import {t} from '../i18n.ts';
import {glyph} from '../icons.ts';
import {attributes,escapeHtml} from './html.ts';

/** The body is trusted component markup; peer names are always escaped. */
export function peerDialog(name:string,body:string,descriptionId?:string):string {
 const title=name||t('peer_dialog.a403cb27e4');
 return `<dialog id="peer-dialog" aria-labelledby="peer-title"${attributes({'aria-describedby':descriptionId})}><div class="sheet-heading"><h2 id="peer-title"${attributes({title})}>${escapeHtml(title)}</h2><button id="peer-close" class="round-close" aria-label="${t('peer_dialog.3628ce5c6e')}">${glyph('close')}</button></div><div class="sheet-body">${body}</div></dialog>`;
}
