import {chromium} from '@playwright/test'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
for(const [name,parts] of [['Alex',['hair','vest']],['Anya',['eyes','vest','pouch']]]){
 const page=await browser.newPage({viewport:{width:1250,height:810}})
 page.setDefaultTimeout(90000)
 await page.routeWebSocket("**/*",()=>{})
 page.on('pageerror',console.error)
 await page.goto('http://localhost:5173')
 await page.getByTestId('home-anime-models').click()
 await page.getByTestId(name==='Alex'?'anime-body_male_alex_v2':'anime-body_female_anya_v2').click()
 await page.waitForFunction(()=>document.body.innerText.includes('Bones 62'))
 const button=label=>page.getByRole('button',{name:label,exact:true}).last()
 await button('Shared library').click()
 await page.getByLabel('Source character').selectOption('Shikamaru')
 for(const key of parts){
   const [category,label]=({hair:['Hair','High fan ponytail'],eyes:['Eyes','Narrow dark eyes'],vest:['Accessories','Olive field vest'],pouch:['Accessories','Thigh pouch']})[key]
   await button(category).click()
   console.log(name,key,await page.locator('aside').last().innerText().then(t=>t.slice(-260)))
   await button('Shikamaru '+label+' Equip').click()
   await button('Shikamaru '+label+' Remove').waitFor()
   await page.waitForTimeout(1500)
 }
 await page.waitForFunction(()=>document.body.innerText.includes('Bones 62')&&!document.body.innerText.includes('Loading character'))
 await page.screenshot({path:'review/shikamaru/'+name+'-transfer.png'})
 console.log(name,parts)
 await page.close()
}
}finally{await browser.close()}
