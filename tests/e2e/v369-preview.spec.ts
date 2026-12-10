import {test,expect} from '@playwright/test';
test('date hover and click preview is interactive, bounded and dismissible',async({page},info)=>{
 const desktop=info.project.name==='desktop-chromium';
 if(desktop)await page.setViewportSize({width:1280,height:720});
 const me={id:31,name:'Designer',email:'designer@test.invalid',role:'Designer',active:true},desk={id:50,name:'Designer',owner_user_id:31,sort_order:1};
 const job={id:1,name:'Preview jersey order',invoice_id:'INV-01',date_in:'2026-12-09',due_date:'2026-12-09',priority:'Urgent',status:'Confirmed',confirmed_at:'2026-12-09T01:00:00Z',space_id:50,assigned_to:31,created_at:'2026-12-09T01:00:00Z',version:1};
 await page.clock.install({time:new Date('2026-12-09T04:00:00Z')});
 await page.route('**/api/bootstrap*',r=>r.fulfill({json:{me,users:[me],spaces:[desk],jobs:[job],activity:[],devices:[],available_months:['2026-12'],overdue_total:0,csrf:'',hosted:true}}));
 await page.route('**/api/jobs/1',r=>r.fulfill({json:{job,activity:[]}}));
 await page.goto('/');
 await page.locator('.calendar-shortcut').click();
 const cal=page.getByRole('region',{name:'Job calendar'}),day=cal.getByRole('button',{name:'09/12/2026 · 2 deadlines'});
 const popup=page.getByRole('region',{name:'Date preview 09/12/2026'});
 if(desktop){await day.hover();await expect(popup).toBeVisible();await expect(popup).toContainText('QUICK PREVIEW');await popup.hover();await page.clock.runFor(350);await expect(popup).toBeVisible();await day.click()}
 else await day.tap();
 await expect(popup).toContainText('DAY PREVIEW');await expect(popup.locator('.calendar-preview-job')).toHaveCount(2);
 const box=await popup.evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight}});
 expect(box.left).toBeGreaterThanOrEqual(0);expect(box.top).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(box.w+1);expect(box.bottom).toBeLessThanOrEqual(box.h+1);
 await popup.getByRole('button',{name:/Artwork.*Preview jersey order/}).click();
 await expect(popup).toHaveCount(0);await expect(page.getByRole('dialog')).toContainText('Preview jersey order');
 await page.getByRole('button',{name:'Close dialog'}).click();
 await day.click();await expect(popup).toBeVisible();
 await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);
 await day.click();await expect(popup).toBeVisible();
 await cal.getByRole('button',{name:'Next month'}).click();await expect(popup).toHaveCount(0);await expect(cal.getByRole('heading',{name:'January 2027'})).toBeVisible();
});
