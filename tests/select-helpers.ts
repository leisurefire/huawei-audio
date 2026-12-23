import type {Page} from '@playwright/test';

export async function chooseSelectValue(page:Page,id:string,value:string){
 const label=await page.locator(`#${id} option[value="${value}"]`).textContent();
 if(label===null)throw new Error(`Missing option ${value} in ${id}`);
 await page.locator(`#${id}-trigger`).click();
 await page.getByRole('listbox').getByRole('option',{name:label,exact:true}).click();
}
