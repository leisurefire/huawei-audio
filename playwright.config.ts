import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests',testMatch:'**/*.spec.ts',use:{baseURL:'http://127.0.0.1:5173',viewport:{width:1080,height:780},launchOptions:{channel:'msedge'}},webServer:{command:'npm run dev',url:'http://127.0.0.1:5173',reuseExistingServer:true},reporter:[['list'],['json',{outputFile:'evidence/ui-tests.json'}]]});
