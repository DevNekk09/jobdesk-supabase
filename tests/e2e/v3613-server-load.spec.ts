import {test,expect} from '@playwright/test';
test('search and notifications reuse fresh scoped bootstrap while manual refresh remains fresh',async({page})=>{
 const me={id:31,name:'Designer',email:'designer@test.invalid',role:'Designer',active:true},desk={id:50,name:'Designer',owner_user_id:31,sort_order:1};
 const job={id:1,name:'Load test jersey',invoice_id:'INV',date_in:'2026-12-09',due_date:'2026-12-09',priority:'Normal',status:'Confirmed',confirmed_at:'2026-12-09T01:00:00Z',space_id:50,assigned_to:31,created_at:'2026-12-09T01:00:00Z',version:1};
 let calls=0;
 await page.clock.install({time:new Date('2026-12-09T04:00:00Z')});
 await page.route('**/api/bootstrap*',r=>{calls++;return r.fulfill({json:{me,users:[me],spaces:[desk],jobs:[job],activity:[],devices:[],available_months:['2026-12'],overdue_total:0,csrf:'',hosted:true}})});
 await page.goto('/');await expect(page.locator('.calendar-shortcut')).toBeVisible();const initial=calls;
 await page.getByRole('button',{name:'Global search',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('Load test jersey');await page.getByRole('button',{name:'Close dialog'}).click();
 await page.getByRole('button',{name:'Notifications',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('Load test jersey');await page.getByRole('button',{name:'Close dialog'}).click();
 expect(calls).toBe(initial);
 await page.getByRole('button',{name:'Refresh job list',exact:true}).click();await expect.poll(()=>calls).toBe(initial+1);
});
