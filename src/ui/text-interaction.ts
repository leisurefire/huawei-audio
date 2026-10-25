// Keep native editing menus in text fields; the rest of the app is a desktop surface.
document.addEventListener('contextmenu',event=>{
 const target=event.composedPath()[0];
 if(target instanceof HTMLTextAreaElement&&!target.disabled)return;
 if(target instanceof HTMLInputElement&&!target.disabled&&
    ['text','search','url','tel','email','password','number'].includes(target.type))return;
 if(target instanceof HTMLElement&&target.isContentEditable)return;
 event.preventDefault();
});
