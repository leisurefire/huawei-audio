import {t} from './i18n.ts';
import {renderLanguageSettings} from './language-settings.ts';
import {renderStartupSettings,type StartupState} from './startup-settings.ts';
import {selectControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';

export function renderGeneralSettings(startup:StartupState,native:boolean,languageBusy:boolean,solid:boolean){
 const label=t('main.1090cc501b');
 const material=settingRow({
  label,description:t('main.2ccd80fcfe'),icon:'theme',controlId:'center-material',
  content:selectControl({
   id:'center-material',label,describedBy:'center-material-description',value:solid?'solid':'native',
   options:[{value:'native',label:t('main.3e4c1fd5f9')},{value:'solid',label:t('main.773ab07d48')}],
  }),
 });
 return `<section class="card feature-card" id="general-settings" aria-labelledby="general-title">
  <h2 id="general-title">${t('preferences.general')}</h2>
  ${renderLanguageSettings(languageBusy)}
  <div class="preference-item" id="appearance-settings">${material}</div>
  ${renderStartupSettings(startup,native)}
 </section>`;
}
