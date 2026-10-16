import base from './playwright.config';
export default {...base,grepInvert:/desktop density/,use:{...base.use,baseURL:'http://127.0.0.1:5273'},webServer:{command:'npm run dev -- --port 5273 --strictPort',url:'http://127.0.0.1:5273',reuseExistingServer:false},reporter:[['list'],['json',{outputFile:'evidence/runtime-ui-tests.json'}]]};
