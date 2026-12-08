import { chromium } from 'playwright';
const BIN='/tmp/pw/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
async function run(block){
  const b=await chromium.launch({executablePath:BIN,args:['--no-sandbox','--disable-dev-shm-usage']});
  const c=await b.newContext();
  if(block) await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  const p=await c.newPage();
  const t=Date.now();
  await p.goto('http://127.0.0.1:3000');
  await p.waitForSelector('.boot',{state:'detached',timeout:15000});
  const bootGone=Date.now()-t;
  const paints=await p.evaluate(()=>performance.getEntriesByType('paint').map(e=>[e.name,Math.round(e.startTime)]));
  const heroVisible=await p.evaluate(()=>getComputedStyle(document.querySelector('.hero h1')).opacity);
  await b.close();
  return {block,bootGone,paints,heroVisible};
}
console.log(JSON.stringify([await run(false),await run(true)]));
