import {chromium} from '@playwright/test'
import fs from 'node:fs'
const dir='review/shikamaru/'
fs.mkdirSync(dir,{recursive:true})
const b=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
const p=await b.newPage({viewport:{width:1440,height:900}})
await p.routeWebSocket("**/*",()=>{})
p.on('pageerror',console.error)
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,400))})
await p.goto('http://localhost:5173')
await p.getByTestId('home-anime-models').click()
await p.getByTestId('cast-Shikamaru').click({timeout:60000})
await p.waitForFunction(()=>document.body.innerText.includes('Bones 62'),null,{timeout:60000}).catch(()=>console.log(document.body.innerText.slice(-900)))
await p.waitForTimeout(1200)
console.log((await p.locator('body').innerText()).slice(0,550))
await p.screenshot({path:dir+'studio.png'})
for(const preset of ['front','threeQuarterLeft','left','back','right','threeQuarterRight']){
console.log(preset);await p.getByTestId('cam-preset-'+preset).dispatchEvent('click',{timeout:30000})
await p.waitForTimeout(850)
await p.screenshot({clip:{x:430,y:145,width:460,height:625},path:dir+preset+'.png'})
}
}finally{await b.close()}
