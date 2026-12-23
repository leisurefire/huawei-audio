import {defineConfig} from '@playwright/test';
// Use Playwright's matching installed Chromium by default; an installed platform
// browser can still be selected explicitly (for example PLAYWRIGHT_CHANNEL=msedge).
export default defineConfig({testDir:'tests',testMatch:'**/*.spec.ts',use:{baseURL:'http://127.0.0.1:5173',locale:'zh-CN',viewport:{width:1080,height:780},launchOptions:{channel:process.env.PLAYWRIGHT_CHANNEL??'chromium',ignoreDefaultArgs:['--hide-scrollbars']}},webServer:{command:'npm run dev',url:'http://127.0.0.1:5173',reuseExistingServer:true},reporter:[['list'],['json',{outputFile:'evidence/ui-tests.json'}]]});
