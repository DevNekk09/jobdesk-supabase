import {test,expect} from '@playwright/test';
test('Apple calendar remains fitted with accessible interactive date controls',async({page},info)=>{
 const desktop=info.project.name==='desktop-chromium';
 const me={id:31,name:'Designer',email:'designer@test.invalid',role:'Designer',active:true},desk={id:50,name:'Designer',owner_user_id:31,sort_order:1};
 const job={id:1,name:'Calendar jersey',invoice_id:'INV-01',date_in:'2026-12-09',due_date:'2026-12-09',priority:'Urgent',status:'Confirmed',confirmed_at:'2026-12-09T01:00:00Z',space_id:50,assigned_to:31,created_at:'2026-12-09T01:00:00Z',version:1};
 await page.clock.install({time:new Date('2026-12-09T04:00:00Z')});
 await page.route('**/api/bootstrap*',r=>r.fulfill({json:{me,users:[me],spaces:[desk],jobs:[job],activity:[],devices:[],available_months:['2026-12'],overdue_total:0,csrf:'',hosted:true}}));
 await page.goto('/');await page.locator('.calendar-shortcut').click();
 const calendar=page.getByRole('region',{name:'Job calendar'});await expect(calendar).toHaveClass(/apple-calendar/);
 await expect(calendar.locator('.apple-agenda-day')).toContainText('Wednesday');
 for(const [width,height] of desktop?[[1280,720],[1365,900],[1024,768]]:[[320,640],[390,844]]){
  await page.setViewportSize({width,height});
  await expect(calendar.locator('.calendar-day')).toHaveCount(42);
  const layout=await calendar.evaluate(el=>({width:document.documentElement.scrollWidth,viewport:innerWidth,bottom:el.getBoundingClientRect().bottom,dock:document.querySelector('.ksl-dock')!.getBoundingClientRect().top,scroll:document.documentElement.scrollHeight,height:innerHeight}));
  expect(layout.width).toBeLessThanOrEqual(layout.viewport+1);
  if(desktop){expect(layout.bottom).toBeLessThanOrEqual(layout.dock+1);expect(layout.scroll).toBeLessThanOrEqual(layout.height+1)}
 }
 const day=calendar.getByRole('button',{name:'09/12/2026 · 2 deadlines'});
 await day.click();const popup=page.getByRole('region',{name:'Date preview 09/12/2026'});await expect(popup).toHaveClass(/apple-calendar-preview/);
 await expect(popup.locator('.calendar-preview-job')).toHaveCount(2);
 await popup.getByRole('button',{name:'Close date preview'}).click();await expect(popup).toHaveCount(0);
 await calendar.getByRole('group',{name:'Calendar deadline type'}).getByRole('button',{name:'Delivery',exact:true}).click();
 await expect(calendar.getByRole('button',{name:'09/12/2026 · 1 deadlines'})).toBeVisible();
});
