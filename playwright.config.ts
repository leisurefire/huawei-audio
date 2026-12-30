import {defineConfig} from '@playwright/test';
// Use Playwright's matching installed Chromium by default; an installed platform
// browser can still be selected explicitly (for example PLAYWRIGHT_CHANNEL=msedge).
// Never attach this suite to an unrelated project on Vite's default development port.
const port=15173;
const baseURL=`http://127.0.0.1:${port}`;
export default defineConfig({
 testDir:'tests',
 testMatch:'**/*.spec.ts',
 use:{
  baseURL,locale:'zh-CN',headless:true,viewport:{width:1080,height:780},
  launchOptions:{channel:process.env.PLAYWRIGHT_CHANNEL??'chromium',ignoreDefaultArgs:['--hide-scrollbars']},
 },
 webServer:{command:`npm run dev -- --port ${port} --strictPort`,url:baseURL,reuseExistingServer:false},
 reporter:[['list'],['json',{outputFile:'evidence/ui-tests.json'}]],
});
