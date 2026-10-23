/** Escape text and attribute values. Only component-produced markup is composed as HTML. */
export function escapeHtml(value:unknown):string {
 return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
}

export type Attributes=Record<string,string|number|boolean|null|undefined>;
/** Names are developer-owned; values may come from device data. */
export function attributes(values:Attributes):string {
 return Object.entries(values).filter(([,value])=>value!==undefined&&value!==null&&value!==false)
  .map(([name,value])=>value===true?` ${name}`:` ${name}="${escapeHtml(value)}"`).join('');
}
