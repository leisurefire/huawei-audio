import {t,readLanguagePreference} from './i18n.ts';
import {settingRow} from './ui/setting-row.ts';
import {selectControl} from './ui/controls.ts';
export function renderLanguageSettings(disabled=false){
 return `<div class="preference-item" id="language-settings">${settingRow({icon:'language',label:t('language.title'),description:t('language.description'),controlId:'display-language',content:selectControl({id:'display-language',label:t('language.title'),describedBy:'display-language-description',value:readLanguagePreference(),disabled,options:[{value:'system',label:t('language.system')},{value:'zh-CN',label:'简体中文'},{value:'en',label:'English'}]})})}</div>`;
}
