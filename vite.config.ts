import {defineConfig} from 'vite';
export default defineConfig({build:{target:'es2022',rollupOptions:{input:{main:'index.html',components:'components.html'}}},server:{host:'127.0.0.1',port:5173,strictPort:true,watch:{ignored:['**/src-tauri/**','**/evidence/**','**/work/runs/**','**/.npm-cache/**']}}});
