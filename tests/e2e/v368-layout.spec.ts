import {test,expect} from '@playwright/test';
test('viewport calendar and three-stage board retain every matching job',async({page},info)=>{
 const desktop=info.project.name==='desktop-chromium';
 if(desktop)await page.setViewportSize({width:1280,height:720});
 const me={id:31,name:'Designer',email:'designer@test.invalid',role:'Designer',active:true},desk={id:50,name:'Designer',owner_user_id:31,sort_order:1};
 const base={invoice_id:'INV-01',date_in:'2026-12-09',due_date:'2026-12-16',priority:'Normal',status:'Confirmed',confirmed_at:'2026-12-09T01:00:00Z',space_id:50,assigned_to:31,created_at:'2026-12-09T01:00:00Z',version:1};
 const jobs=[{...base,id:1,name:'Confirmed order'},{...base,id:2,name:'Waiting order',confirmed_at:undefined,status:'Awaiting confirmation'},{...base,id:3,name:'Master job',status:'Preparing Master Files'},{...base,id:4,name:'Ready files',status:'Set Files - Ready to Print'},{...base,id:5,name:'Hold job',status:'On Hold'}];
 await page.clock.install({time:new Date('2026-12-09T04:00:00Z')});
 await page.route('**/api/bootstrap*',r=>r.fulfill({json:{me,users:[me],spaces:[desk],jobs,activity:[],devices:[],available_months:['2026-12'],overdue_total:0,csrf:'',hosted:true}}));
 await page.goto('/');
 await page.locator('.calendar-shortcut').click();
 const cal=page.getByRole('region',{name:'Job calendar'});
 await expect(cal).toBeVisible();
 const grid=cal.locator('.job-calendar-grid');
 await expect(grid.locator('.calendar-day')).toHaveCount(42);
 if(desktop){
  const size=await cal.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,viewport:innerHeight,scroll:document.documentElement.scrollHeight,gridBottom:el.querySelector('.job-calendar-grid')!.getBoundingClientRect().bottom,dockTop:document.querySelector('.ksl-dock')!.getBoundingClientRect().top}));
  expect(size.bottom).toBeLessThanOrEqual(size.dockTop+1);expect(size.gridBottom).toBeLessThanOrEqual(size.bottom+1);expect(size.scroll).toBeLessThanOrEqual(size.viewport+1);
 }
 await page.getByRole('navigation',{name:'Jobdesk quick navigation'}).getByRole('button',{name:'Overview'}).click();
 await page.locator('.job-panel').getByRole('button',{name:'Board',exact:true}).click();
 const board=page.locator('.board-v368');
 await expect(board.locator('[data-stage="Confirmation"] .board-job-v368')).toHaveCount(2);
 await expect(board.locator('[data-stage="Master & Set"] .board-job-v368')).toHaveCount(1);
 await expect(board.locator('[data-stage="Complete"] .board-job-v368')).toContainText('Files ready');
 await expect(board.locator('[data-stage="Other"] .board-job-v368')).toHaveCount(1);
 await expect(board.locator('.board-job-v368')).toHaveCount(5);
 const width=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,viewport:innerWidth}));expect(width.doc).toBeLessThanOrEqual(width.viewport+1);
});
