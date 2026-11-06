import {expect,test} from '@playwright/test';

test('portal shell loads without page-level failures',async({page})=>{
 const failures:string[]=[];
 page.on('pageerror',error=>failures.push(error.message));
 await page.goto('/');
 await expect(page).toHaveTitle('EFG ET Portal');
 await expect(page.locator('#root')).toBeVisible();
 await expect.poll(()=>failures).toEqual([]);
});

test('portal entry remains usable at narrow widths',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#root')).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(1);
});
