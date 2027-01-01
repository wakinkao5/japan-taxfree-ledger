import {summary} from "./budget.js?v=3.11";
import {priorBackup,updateCash,openDB,readBook,scopeBook,writeBook,transitionTrip,deleteTrip} from './storage.js?v=3.11';
import {categories,methods,paymentMethods,statuses,modes,initial,yen,rateOK,sum,even,refundShares,settlement,settlementParts,categoryOf,refundRequested,currencies,roundShare,validRecord,validState,validBook,validTrip,travelerCount,legacyTrip,threshold,feeAmount,baseCurrency,recordCurrency,japanPurchase,moneyUnits,baseAmount,settlementRate,calculateEntryAmounts,entryTaxDefaults,entryCategories,entryCategoryOf,budgetCategories,budgetCategoryOf,effectiveOpening,effectiveTripBudget,canRequestEntryRefund,groupedBudgets,budgetActuals,expenseSubtotal,projectEntryRates,budgetCurrencyOptions,budgetInCurrency,budgetToBase,refundSettlement} from './model.js?v=3.11';

const $ = (s, root=document) => root.querySelector(s);
const app = $('#app');
const money = n => '¥'+n.toLocaleString('zh-TW');
const nt = n => 'NT$'+Math.round(n).toLocaleString('zh-TW');
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option = (s,v) => `<option${s===v?' selected':''}>${esc(s)}</option>`;
const select = (name,values,value) => `<select name="${name}">${values.map(v=>option(v,value)).join('')}</select>`;
const input = (name,value='',attributes='') => `<input name="${name}" value="${esc(value)}" ${attributes}>`;
const label = (title,control,cls='') => `<label class="${cls}">${title}${control}</label>`;
const check = (name,title,on=false) => `<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''}>${title}</label>`;
const button = (text,action,cls='') => `<button type="button" class="${cls}" data-action="${action}">${text}</button>`;
const number = 'type="number" min="0" max="100000000" step="1" inputmode="numeric"';
const percent = 'type="number" min="0" max="100" step="any" inputmode="decimal"';
const rateInput = 'type="number" min="0.00000001" max="100" step="any" inputmode="decimal"';
const dateNow = () => {
  const d=new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};
const localTime = s => new Date(s).toLocaleString('zh-TW',{hour12:false});
const field = (form,name) => form.elements.namedItem(name);
const value = (form,name) => field(form,name).value.trim();
const num = (form,name) => value(form,name)==='' ? null : Number(value(form,name));
const numIfPresent = (form,name) => field(form,name)?num(form,name):null;
const marked = (form,name) => Boolean(field(form,name)?.checked);
const people = (name,index) => `<select name="${name}">${state.names.map((n,i)=>state.trip.retired[i] && i!==index?'':`<option value="${i}" ${index===i?'selected':''}>${esc(n)}</option>`).join('')}</select>`;
const empty = msg => `<div class="card empty muted">${msg}</div>`;
const errorBox = '<div class="error" role="alert"></div>';
const setError = (form,msg) => { $('.error',form).textContent=msg; };
const order = records => [...records].reverse().sort((a,b)=>b.date.localeCompare(a.date));
let database, state, page='trips', editing=null, refundID=null, pending=false, toastTimer;
let selectedTrip=null;

function toast(msg) {
  $('#notice').textContent=msg;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{$('#notice').textContent='';},4000);
}
async function readState() {
  const book=await readBook(database);
  return scopeBook(book,selectedTrip??book.active);
}
async function commit(updated,change) {
  await writeBook(database,updated,change);
  if(change.active || change.restore)selectedTrip=change.active??updated.active;
  state=await readState();
}
function go(next, id=null) {
  if(!state.trip && !['trips','quick','settings'].includes(next))next='trips';
  if(next==='entry' && state.trip?.archived)next='list';
  if(next==='split' && travelerCount(state.trip)<2)next='trips';
  page=next;
  editing=next==='entry'?id:null;
  refundID=next==='refund'?id:null;
  render();
  scrollTo(0,0);
}
function render() {
  if(!state.trip && !['quick','settings'].includes(page))page='trips';
  $('#trip-title').textContent=state.trip ? state.trip.title+(state.trip.archived?' · 已結案（唯讀）':'') : '我的旅程';

  const inTrip=state.trip && !['trips','quick','settings'].includes(page);
  const nav=$('#trip-navigation');
  nav.hidden=!inTrip;
  nav.innerHTML=inTrip?[
    ['overview','專案首頁'],['entry','記帳'],['list','明細'],['refund','退稅'],['budget','預算'],['subtotal','小計'],['split','旅遊分攤']
  ].filter(([id])=>(id!=='entry'||!state.trip.archived)&&(id!=='split'||travelerCount(state.trip)>1))
   .map(([id,title])=>`<button data-page="${id}">${title}</button>`).join(''):'';

  document.querySelectorAll('[data-page]').forEach(b=>{
    if(b.dataset.page===page)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  const views={trips:tripsView,overview:overviewView,quick:quickView,entry:entryView,list:listView,refund:refundView,split:splitView,budget:budgetView,subtotal:subtotalView,settings:settingsView};
  views[page]();
}
const rateData = (value,source)=>rateOK(value)?{value,time:new Date().toISOString(),source}:null;
const fixedRate = trip=>rateData(baseCurrency(trip)==='TWD'?1:trip.fixedRate,'旅程固定匯率');
const rateText = (rate,currency='JPY')=>rate ? `1 ${currency} ＝ ${rate.value} 台幣 · ${rate.source}` : '未設定換算匯率';
const currencyNames={JPY:'日圓 JPY',TWD:'台幣 TWD',USD:'美元 USD',EUR:'歐元 EUR',KRW:'韓元 KRW',HKD:'港幣 HKD',CNY:'人民幣 CNY'};
const currencySelect=(name,chosen='JPY')=>`<select name="${name}">${currencies.map(c=>`<option value="${c}" ${c===chosen?'selected':''}>${currencyNames[c]}</option>`).join('')}</select>`;
const currencyAmount=(n,c,decimals=moneyUnits(c)===100?2:0)=>new Intl.NumberFormat('zh-TW',{style:'currency',currency:c,currencyDisplay:c==='JPY'||c==='TWD'?'symbol':'code',minimumFractionDigits:0,maximumFractionDigits:decimals}).format(n);

const amountInput = 'type="number" min="0" step="any" inputmode="decimal"';
const major = (amount,currency) => amount==null?'':amount/moneyUnits(currency);
// Display whole TWD/JPY budgets; keep full original base amounts when an unchanged field is saved.
const budgetInputText = (amount,currency) => amount==null?'':String(Math.round(amount*moneyUnits(currency))/moneyUnits(currency));
const budgetInputStep = currency => String(1/moneyUnits(currency));
const formatMinor = (amount,currency) => currencyAmount(major(amount,currency),currency);
const recordMoney = (record,amount) => formatMinor(amount,recordCurrency(record));
const storeLabel = record => esc(record.store.trim() || '未填店家');
function minorAmount(form,name,currency){
  const n=num(form,name);
  if(n===null)return null;
  const units=n*moneyUnits(currency), rounded=Math.round(units);
  return Math.abs(units-rounded)<0.00001?rounded:NaN;
}

function overviewView(){
  const t=state.trip;
  app.innerHTML=`<h1>${esc(t.title)}</h1><section class="card">
    <p>${t.archived?'已結案（唯讀）':travelerCount(t)+' 人旅程'}</p>
    <p class="muted">${rateText(fixedRate(t),baseCurrency(t))}</p>
    <div class="actions">${t.archived?button('重新啟用','reopen:'+esc(t.id)):button('新增記帳','new','primary')+button('編輯旅程','trip-edit:'+esc(t.id))}
    ${button('返回旅程專案','trip-cancel')}</div></section>`;
}

function quickView(){
  app.innerHTML=`<h1>快速分攤</h1><form id="quick-form" class="card grid">
    ${label('消費總金額',input('total','','type="number" min="0" step="any" inputmode="decimal"'))}
    ${label('結算幣別',currencySelect('currency','TWD'))}
    ${label('分攤總人數',input('count',2,'type="number" min="1" step="1" inputmode="numeric"'))}
    <div class="full"><output id="quick-result" aria-live="polite"></output>${check('roundHundred','無條件進位至百位數')}</div>
    </form>`;
  const f=$('#quick-form');
  const update=()=>{
    const total=num(f,'total'), count=num(f,'count'), currency=value(f,'currency');
    const raw=total!==null && total>=0 && Number.isSafeInteger(count) && count>=1?total/count:NaN;
    const rounded=roundShare(raw,marked(f,'roundHundred'),moneyUnits(currency));
    $('#quick-result').textContent=Number.isFinite(raw)?`每人應付 ${currencyAmount(rounded,currency)} · 原始 ${currencyAmount(raw,currency,2)} · 差額 ${currencyAmount(rounded-raw,currency,2)}`:'請輸入金額及分攤人數。';
  };
  f.onsubmit=e=>e.preventDefault();
  f.oninput=update;
  update();
}

function tripsView() {
  const group=archived=>state.trips.filter(t=>t.archived===archived).map(t=>`<article class="trip-item">
    <div><small>${t.id===state.trip?.id?'目前旅程 · ':''}${travelerCount(t)>1?'同行 '+travelerCount(t)+' 人':'獨旅'}</small>
    <h3>${esc(t.title)}</h3><span class="muted">${t.start||t.end?'日期備註 '+esc(t.start||'未填')+' ～ '+esc(t.end||'未填'):''}</span></div>
    <div class="actions">${button(archived?'查閱':'進入','switch:'+esc(t.id))}
    ${archived?button('重新啟用','reopen:'+esc(t.id)):button('編輯','trip-edit:'+esc(t.id))+button('結案','close:'+esc(t.id))}</div></article>`).join('');
  app.innerHTML=`<div class="row"><h1>我的旅程</h1>${button('＋ 新增旅程','trip-new','primary')}</div>
    <h2 class="trip-group">進行中</h2>${group(false)||empty('目前沒有進行中的旅程。')}
    <h2 class="trip-group">已結案</h2>${group(true)||'<p class="muted">目前沒有已結案的旅程。</p>'}`;
}
function tripEditor(id,openBudget=false) {
  const t=state.trips.find(t=>t.id===id);
  if(t?.archived)return;
  const base=t?baseCurrency(t):'JPY';
  const members=t?t.names.map((name,i)=>({name,retired:t.retired[i],id:t.memberIds?.[i]})):[];
  app.innerHTML=`<h1>${t?'編輯':'新增'}旅程</h1><form id="trip-form" class="card grid">
    ${label('旅程專案名稱',input('title',t?.title,'required maxlength="100" placeholder="例如：2026 關西旅誌"'),'full')}
    ${label('同行人數（含自己）',input('count',travelerCount(t),'type="number" min="1" step="1" inputmode="numeric"'),'full')}
    <div class="full grid" id="party-fields"></div>
    ${label('旅程預設幣別',t?`<span>${currencyNames[base]}</span>`:currencySelect('baseCurrency',base),'full')}
    <div class="full" id="trip-rate">${label('預設幣別匯率（1 單位折合台幣）',input('fixedRate',t?.fixedRate,rateInput))}
    <small class="muted">整趟旅程的新記帳自動套用；既有收據匯率不變。</small></div>
    ${label('分攤結算幣別',currencySelect('currency',t?.currency),'full')}
    ${label('固定換算：1 單位旅程預設幣別等於多少結算幣',input('foreignRate',t?.foreignRate,rateInput.replace('max="100"','max="1000000"')),'full')}
    <details class="full" id="extra-rates"><summary>其他消費幣別固定匯率（選填）</summary>
    <p class="muted">混用其他幣別時，在此統一設定 1 單位外幣折合台幣的匯率。</p><div class="grid">
    ${currencies.filter(c=>c!=='TWD').map(c=>label(currencyNames[c],input('projectRate_'+c,t?.currencyRates?.[c],rateInput))).join('')}
    </div></details>
    <details class="full"${openBudget?' open':''}><summary>日期備註與預算（選填）</summary><div class="grid">
    ${label('出發日期',input('start',t?.start,'type="date"'))}${label('回國日期',input('end',t?.end,'type="date"'))}
    ${label('備用總預算幣別',select('totalBudgetCurrency',base==='TWD'?['TWD']:[base,'TWD'],base))}
    ${label('備用總預算（未設定分類預算時適用）',input('budget',major(t?.budget,base),amountInput))}
    ${label('初始現金（旅程預設幣別，留空自動使用零用金預算）',input('opening',major(t?.opening,base),amountInput+` placeholder="${t&&effectiveOpening(t).source==='budget'?major(effectiveOpening(t).amount,base):'自動帶入零用金預算'}"`))}
    <small class="full muted">分類預算設定後，旅程總預算自動加總。若初始現金與零用金預算不同，可在此輸入實際攜帶現金。</small></div></details>
    ${errorBox}<div class="full actions"><button class="primary" type="submit">${t?'儲存旅程':'建立並啟用'}</button>${button('取消','trip-cancel')}</div></form>
    ${t?`<details class="card"><summary>管理旅程</summary>${button('永久刪除旅程','trip-delete:'+esc(t.id),'danger')}</details>`:''}`;
  const f=$('#trip-form'), count=field(f,'count'), party=$('#party-fields');
  const active=()=>members.filter(m=>!m.retired);
  function draw() {
    const n=count.valueAsNumber||1;
    party.hidden=n<2;
    if(n<2){party.replaceChildren();return;}
    while(active().length>n)active().at(-1).retired=true;
    let missing=n-active().length;
    for(const m of members)if(m.retired && missing>0){m.retired=false;missing--;}
    for(let i=0;i<missing;i++)members.push({name:'旅伴 '+(members.length+1),retired:false,id:crypto.randomUUID()});
    party.innerHTML=members.map((m,i)=>m.retired?'':label('旅伴 '+(i+1),input('person'+i,m.name,'maxlength="100"'))).join('');
  }
  draw();
  count.onchange=draw;
  const showForeign=()=>{
    const currency=t?base:value(f,'baseCurrency');
    const optional=[currency,'TWD'].includes(value(f,'currency'));
    $('#trip-rate').hidden=currency==='TWD';
    field(f,'fixedRate').disabled=currency==='TWD';
    field(f,'foreignRate').closest('label').hidden=optional;
    field(f,'foreignRate').disabled=optional;
    for(const c of currencies.filter(c=>c!=='TWD')){
      const el=field(f,'projectRate_'+c);
      el.closest('label').hidden=c===currency || c===value(f,'currency');
      el.disabled=el.closest('label').hidden;
    }
  };
  field(f,'currency').onchange=showForeign;
  if(!t)field(f,'baseCurrency').onchange=()=>{
    field(f,'currency').value=value(f,'baseCurrency');
    showForeign();
  };
  showForeign();
  const totalCurrency=field(f,'totalBudgetCurrency'), totalField=field(f,'budget');
  let previousBudgetCurrency=base;
  let originalTotalBudget=t?.budget??null, shownTotalBudget=totalField.value;
  totalField.step=budgetInputStep(base);
  const budgetContext=()=>({baseCurrency:t?base:value(f,'baseCurrency'),fixedRate:num(f,'fixedRate')});
  const refreshBudgetCurrency=()=>{
    const ctx=budgetContext(), b=baseCurrency(ctx);
    const options=b==='TWD'?['TWD']:[b,'TWD'];
    if(!options.includes(totalCurrency.value)){
      totalCurrency.innerHTML=options.map(c=>option(c,b)).join('');
      previousBudgetCurrency=b;
      totalField.step=budgetInputStep(b);
      originalTotalBudget=budgetToBase(ctx,num(f,'budget'),b); shownTotalBudget=totalField.value;
    }else if(Array.from(totalCurrency.options).map(o=>o.value).join()!==options.join()){
      totalCurrency.innerHTML=options.map(c=>option(c,b)).join('');
      previousBudgetCurrency=b;
      totalField.step=budgetInputStep(b);
      originalTotalBudget=budgetToBase(ctx,num(f,'budget'),b); shownTotalBudget=totalField.value;
    }
  };
  if(!t)field(f,'baseCurrency').addEventListener('change',refreshBudgetCurrency);
  totalCurrency.onchange=()=>{
    const ctx=budgetContext(), raw=num(f,'budget'), converted=totalField.value===shownTotalBudget?originalTotalBudget:budgetToBase(ctx,raw,previousBudgetCurrency);
    if(raw!==null&&!yen(converted)){totalCurrency.value=previousBudgetCurrency;setError(f,'請先設定有效的旅程固定匯率。');return;}
    totalField.value=budgetInputText(budgetInCurrency(ctx,converted,totalCurrency.value),totalCurrency.value);
    totalField.step=budgetInputStep(totalCurrency.value);
    originalTotalBudget=converted; shownTotalBudget=totalField.value;
    previousBudgetCurrency=totalCurrency.value;
  };
  f.oninput=e=>{
    if(e.target.name.startsWith('person'))members[Number(e.target.name.slice(6))].name=e.target.value;
  };
  f.onsubmit=async e=>{
    e.preventDefault();
    if(pending)return;
    const peopleCount=count.value===''?1:count.valueAsNumber;
    if(!Number.isSafeInteger(peopleCount)||peopleCount<1){setError(f,'請輸入有效的同行人數。');return;}
    draw();
    const split=peopleCount>1;
    const currency=t?base:value(f,'baseCurrency');
    const currencyRates={...t?.currencyRates};
    for(const c of currencies.filter(c=>c!=='TWD')){
      const el=field(f,'projectRate_'+c);
      if(el.disabled)continue;
      const rate=num(f,'projectRate_'+c);
      if(rate===null)delete currencyRates[c];
      else if(!rateOK(rate)){setError(f,'請輸入有效的旅程固定匯率。');return;}
      else currencyRates[c]=rate;
    }
    const trip={...t,currencyRates,baseCurrency:currency,memberIds:members.map(m=>m.id??crypto.randomUUID()),budget:(totalField.value===shownTotalBudget?originalTotalBudget:budgetToBase({baseCurrency:currency,fixedRate:num(f,'fixedRate')},num(f,'budget'),value(f,'totalBudgetCurrency'))),opening:minorAmount(f,'opening',currency),fixedRate:currency==='TWD'?null:num(f,'fixedRate'),currency:value(f,'currency'),foreignRate:num(f,'foreignRate'),id:t?.id??crypto.randomUUID(),title:value(f,'title'),start:value(f,'start'),end:value(f,'end'),
      split,archived:t?.archived??false,names:members.map((m,i)=>m.name.trim()||'旅伴 '+(i+1)),retired:members.map(m=>m.retired)};
    if(!validTrip(trip)){setError(f,'請檢查名稱、人數及選填資料。');return;}
    pending=true;
    try {await commit(state,{trip,createTrip:!t,active:trip.id});go('overview');toast('已儲存旅程');}
    catch {setError(f,'儲存失敗，請重試。');}
    finally {pending=false;}
  };
}

function tripDeleteForm(trip){
  app.innerHTML=`<h1>永久刪除旅程</h1><form id="trip-delete-form" class="card">
    <p>將永久刪除「${esc(trip.title)}」及其帳目、照片、退稅和分攤資料。刪除後無法復原。</p>
    ${label('請輸入完整旅程名稱以確認',input('tripName','','required autocomplete="off"'))}
    ${errorBox}<div class="actions">
    ${button('取消','trip-edit:'+esc(trip.id))}
    <button type="submit" class="danger" disabled>永久刪除</button></div></form>`;
  const form=$('#trip-delete-form'), name=field(form,'tripName'), submit=$('button[type="submit"]',form);
  name.oninput=()=>{submit.disabled=name.value!==trip.title;};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(pending || name.value!==trip.title)return;
    pending=true;
    submit.disabled=true;
    try {
      await deleteTrip(database,trip.id);
      if(state.trip?.id===trip.id)selectedTrip=null;
      state=await readState();
      go('trips');
      toast('已刪除旅程');
    } catch {setError(form,'無法刪除旅程，請重新開啟帳本後再試。');}
    finally {
      pending=false;
      submit.disabled=name.value!==trip.title;
    }
  };
  scrollTo(0,0);
}

function recoveryCode(){
  return [...crypto.getRandomValues(new Uint8Array(8))].map(byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
}
async function lockDigest(id,kind,value){
  const data=new TextEncoder().encode(JSON.stringify([id,kind,value]));
  const hash=await crypto.subtle.digest('SHA-256',data);
  return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function tripLockForm(trip,operation){
  page='trips';
  const closing=operation==='close', recovering=operation==='recover';
  const setup=!trip.lock || recovering;
  const code=setup?recoveryCode():null;
  const title=closing?'確認結案':recovering?'重設 PIN':'重新啟用';
  const pinInput='type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required';
  app.innerHTML=`<h1>${title}</h1><p>${esc(trip.title)}</p>
    <form id="lock-form" class="card">
      <p class="muted">${closing?'結案後可查閱歷史資料。若要追加或更改紀錄，請先重新啟用。':'重新啟用後可繼續記帳和補登退稅。'}</p>
      ${!trip.lock && !closing?'<p class="muted">此旅程由舊版結案，請先設定 PIN 後重新啟用。</p>':''}
      ${recovering?label('原復原碼',input('proof','','autocapitalize="characters" autocomplete="off" required')):''}
      ${setup||!closing?label(setup?'設定四位數 PIN':'輸入四位數 PIN',input('pin','',pinInput)):''}
      ${setup?`<div class="divider">${label('再輸入一次 PIN',input('confirmPin','',pinInput))}
        <p>忘記 PIN 時，可用以下復原碼重設，旅程及帳本資料會保留。請先抄下或複製。</p>
        <p class="recovery-code">${code}</p>${check('saved','我已保存復原碼')}
        <p class="muted">PIN 用於防止誤觸，帳本資料仍可匯出，並未加密。</p></div>`:''}
      ${errorBox}<div class="actions">
        <button class="primary" type="submit">${title}</button>${button('取消','trip-cancel')}
        ${!closing&&!setup?button('忘記 PIN','recover:'+esc(trip.id)):''}
      </div>
    </form>`;
  const f=$('#lock-form');
  if(setup)field(f,'saved').required=true;
  f.onsubmit=async event=>{
    event.preventDefault();
    if(pending)return;
    if(setup && value(f,'pin')!==value(f,'confirmPin')){setError(f,'兩次 PIN 不一致。');return;}
    pending=true;
    try {
      const proof=recovering?await lockDigest(trip.id,'recovery',value(f,'proof').replace(/[\s-]/g,'').toUpperCase()):
        !closing&&!setup?await lockDigest(trip.id,'pin',value(f,'pin')):null;
      if(trip.lock && !closing && proof!==trip.lock[recovering?'recovery':'pin']){
        setError(f,recovering?'復原碼不正確。':'PIN 不正確。');return;
      }
      const newLock=setup?{pin:await lockDigest(trip.id,'pin',value(f,'pin')),recovery:await lockDigest(trip.id,'recovery',code)}:undefined;
      await transitionTrip(database,trip.id,operation,proof,newLock);
      if(closing)state=await readState();
      else await commit(state,{active:trip.id});
      go(closing?'trips':'overview');
      toast(closing?'旅程已結案':'旅程已重新啟用');
    } catch {setError(f,'未能更新旅程，請返回列表後重試。');}
    finally {pending=false;}
  };
}

function entryView() {
  const r=state.records.find(r=>r.id===editing);
  const shared=travelerCount(state.trip)>1;
  const currency=r?recordCurrency(r):baseCurrency(state.trip);
  const hasRefund=Boolean(r && historicalRefund(r));
  const isJapan=r?japanPurchase(r):currency==='JPY';
  app.innerHTML=`<h1>${r?'修改記帳':'新增記帳'}</h1><p class="muted">按收據幣別記帳，自動套用旅程固定匯率。</p>
    <form id="entry-form">
      <section class="card grid">
        ${label('日期',input('date',r?.date??dateNow(),'type="date" required'))}
        ${label('付款方式',select('payment',paymentMethods,r?.payment))}
        ${label('店家（選填）',input('store',r?.store,'list="shop-list" maxlength="100" placeholder="可留白或輸入店家"')+`<datalist id="shop-list">${state.stores.map(s=>option(s.name)).join('')}</datalist>`)}
        ${label('科目',select('category',entryCategories,r?entryCategoryOf(r):'零用金'))}
        ${label('備註（選填）',input('note',r?.note,'maxlength="500" placeholder="可留白，例如午餐、伴手禮"'), 'full')}
        <details class="full"${r?.branch?' open':''}><summary>分店（選填）</summary><div class="grid">${label('分店',input('branch',r?.branch,'maxlength="100" placeholder="例：道頓堀店"'),'full')}</div></details>
      </section>
      <section class="card grid">
        <h2 class="full">支出金額</h2>
        ${label('消費幣別',currencySelect('entryCurrency',currency))}
        <div class="full" id="japan-purchase">${check('japanPurchase','在日本消費',isJapan)}</div>
        <div id="tax-toggle" class="full">${check('taxRequested','是否申請退稅',Boolean(r && !r.food && (refundRequested(r)||historicalRefund(r))))}<small class="muted">僅限符合退稅資格的商品；在日本當地享用的餐飲不適用。</small></div>
        <details class="full amount-mode-advanced"${r?.input&&r.input!=='total'?' open':''}><summary>進階金額輸入（未稅）</summary>
          ${label('輸入方式','<select name="amountMode"><option value="total">實際含稅總額</option><option value="auto">未稅＋自算稅金</option><option value="tax">未稅＋收據稅金</option></select>')}
        </details>
        ${label('未稅金額（必填）',input('net',major(r?.net,currency),amountInput))}
        ${label('含稅總額（必填）',input('total',major(r?.total,currency),amountInput))}
        <div class="full grid" id="tax-settings">
          ${label('日本消費稅率','<select name="taxRate"><option value="10">10%｜一般購物、餐廳內用</option><option value="8">8%｜食品、符合規定的外帶餐飲</option><option value="0">0%｜免稅／無消費稅</option></select>')}
          ${check('manualTax','手動修正收據稅金')}
        </div>
        ${label('<span id="tax-field-label">收據稅金</span>',input('tax',r?.tax===0&&!isJapan?'':major(r?.tax,currency),amountInput))}
        <p class="full muted" id="entry-rate-hint"></p>
      </section>
      <div class="hero" aria-live="polite"><div><small>含稅支出</small><strong id="yen-preview">¥0</strong></div><div class="right"><small id="conversion-label"></small><strong id="nt-preview">—</strong></div></div>
      <p id="tax-hint" class="muted"></p>
      ${shared ? `<section class="card">
        ${check('shared','是否需要分攤',Boolean(r?.mode && r.mode!==modes[0]))}
        <div class="grid" id="share-options">
          ${label('分攤總人數（含本人）',input('splitCount',r?.splitCount??(r?.members?.filter(Boolean).length||travelerCount(state.trip)),'type="number" min="2" max="'+travelerCount(state.trip)+'" step="1" inputmode="numeric"'))}
          ${label('誰付款',people('payer',r?.payer??state.trip.retired.indexOf(false)))}
          <details class="full"><summary>指定分攤旅伴</summary><div class="grid" id="participants">
          ${state.names.map((n,i)=>state.trip.retired[i]?'':check('member'+i,esc(n),false)).join('')}
          </div></details>
          <output class="full muted" id="split-preview" aria-live="polite"></output>
          <div class="full">${check('roundHundred','無條件進位至百位數',r?.roundHundred)}</div>
        </div>
      </section>` : ''}
      <section class="card">
        <h2>收據照片 <small>選填一張</small></h2>
        <div class="photo-actions">
          ${label('📷　拍攝收據','<input type="file" name="camera" accept="image/*" capture="environment">')}
          ${label('▧　相簿選取','<input type="file" name="album" accept="image/*">')}
        </div>
        <div id="photo-preview"></div>
      </section>
      ${errorBox}
      <div class="actions"><button class="primary wide" type="submit">${r?'儲存修改':'儲存記帳'}</button>${r?button('取消修改','show-list'):''}</div>
    </form>`;
  const form=$('#entry-form');
  field(form,'amountMode').value=r?.input??'total';
  const taxDefaults=entryTaxDefaults(r,isJapan);
  field(form,'taxRate').value=String(taxDefaults.rate);
  field(form,'manualTax').checked=taxDefaults.manual;
  field(form,'entryCurrency').disabled=hasRefund || Boolean(r?.reconciliation);
  field(form,'japanPurchase').disabled=hasRefund;
  form.record=r;
  form.refundLocked=hasRefund;
  if(shared)selectParticipants(form,true);
  form.photo=r?.photo??null;
  form.photoReady=Promise.resolve();
  showPhoto(form);
  previewEntry(form);
  form.addEventListener('input',event=>{
    const name=event.target.name;
    if(name==='entryCurrency'){
      field(form,'tax').value='';
      field(form,'manualTax').checked=false;
      field(form,'japanPurchase').checked=value(form,'entryCurrency')==='JPY';
      field(form,'amountMode').value='total';
      form.currencyChanged=true;
    }
    if(name==='japanPurchase'){
      field(form,'tax').value='';
      field(form,'manualTax').checked=false;
    }
    if(name==='store' && !form.refundLocked){
      const store=state.stores.find(s=>s.name===value(form,'store'));
      if(store)field(form,'category').value=entryCategoryOf(store);
    }
    if(!form.refundLocked && !canRequestEntryRefund(value(form,'category'),
      value(form,'entryCurrency')==='JPY' && marked(form,'japanPurchase'),Boolean(r?.food))){
      field(form,'taxRequested').checked=false;
    }
    if(name==='splitCount')selectParticipants(form,false);
    if(name.startsWith('member') || ['shared','splitCount','payer','roundHundred'].includes(name))form.splitChanged=true;
    previewEntry(form);
  });
  form.addEventListener('change',event=>{
    if (!['camera','album'].includes(event.target.name) || !event.target.files[0]) return;
    const file=event.target.files[0];
    setError(form,'');
    const job=compress(file).then(photo=>{
      if(form.photoReady===job){form.photo=photo;showPhoto(form);}
    }).catch(()=>{
      if(form.photoReady===job)setError(form,'照片無法讀取，請重新選取 JPEG 或 PNG。');
    });
    form.photoReady=job;
  });
  form.onsubmit=e=>{e.preventDefault();saveEntry(form,r);};
}
function entryRates(form,currency){
  return projectEntryRates(state.trip,currency,form.record);
}
function amounts(f) {
  const currency=value(f,'entryCurrency'), japanese=currency==='JPY' && marked(f,'japanPurchase');
  return calculateEntryAmounts(value(f,'amountMode'),minorAmount(f,'net',currency),minorAmount(f,'total',currency),
    minorAmount(f,'tax',currency),japanese,num(f,'taxRate'),marked(f,'manualTax'));
}
function selectedMembers(f){
  return state.names.map((_,i)=>marked(f,'member'+i));
}
function selectParticipants(f,initial){
  const count=num(f,'splitCount');
  const active=state.names.map((_,i)=>i).filter(i=>field(f,'member'+i));
  const old=f.record;
  const preferred=initial&&old?.mode?active.filter(i=>old.members?.[i]??old.shares?.[i]>0):[];
  const order=[...new Set([active[0],...preferred,...active])].slice(0,count);
  for(const i of active)field(f,'member'+i).checked=order.includes(i);
}
function previewEntry(f) {
  const currency=value(f,'entryCurrency'), japanese=currency==='JPY' && marked(f,'japanPurchase');
  const mode=field(f,'amountMode');
  const autoOption=mode.querySelector('option[value=auto]');
  autoOption.disabled=!japanese;
  autoOption.hidden=!japanese;
  if(!japanese && mode.value==='auto')mode.value='total';
  const a=amounts(f), {rate,baseFx}=entryRates(f,currency);
  $('#japan-purchase').hidden=currency!=='JPY';
  const needsRate=currency!==baseCurrency(state.trip) && baseFx===undefined;
  const historical=f.record && recordCurrency(f.record)===currency;
  $('#entry-rate-hint').textContent=needsRate?'請至「專案首頁 → 編輯旅程」設定此消費幣別的固定匯率。':
    (historical?'原記帳匯率：':'旅程固定匯率：')+rateText(rate,currency);
  const tax=$('#tax-toggle');
  tax.hidden=!canRequestEntryRefund(value(f,'category'),japanese,Boolean(f.record?.food));
  field(f,'taxRequested').disabled=tax.hidden || Boolean(f.refundLocked);
  field(f,'net').closest('label').hidden=a.input==='total';
  field(f,'net').required=a.input!=='total';
  field(f,'total').closest('label').hidden=a.input!=='total';
  field(f,'total').required=a.input==='total';
  for(const name of ['net','total']){
    field(f,name).min=String(1/moneyUnits(currency));
    field(f,name).disabled=field(f,name).closest('label').hidden;
  }
  const taxSettings=japanese && a.input!=='tax';
  const automatic=taxSettings && !marked(f,'manualTax');
  $('#tax-settings').hidden=!taxSettings;
  field(f,'taxRate').disabled=!taxSettings || !automatic;
  field(f,'manualTax').disabled=!taxSettings;
  const taxField=field(f,'tax');
  taxField.readOnly=automatic;
  taxField.required=japanese && !automatic;
  if(automatic)taxField.value=yen(a.tax)?String(major(a.tax,currency)):'';
  $('#tax-field-label').textContent=automatic?'收據稅金（自動計算）':japanese?'收據稅金（手動修正）':'收據稅金（選填）';
  $('#conversion-label').textContent='折合台幣';
  $('#yen-preview').textContent=Number.isFinite(a.total)?formatMinor(a.total,currency):'—';
  $('#nt-preview').textContent=rate&&Number.isFinite(a.total)?nt(major(a.total,currency)*rate.value):'—';
  $('#tax-hint').textContent=`未稅 ${formatMinor(a.net,currency)} · 稅金 ${formatMinor(a.tax,currency)}`+
    (automatic?` · 按 ${num(f,'taxRate')}% 自動估算；若與收據不同，可勾選手動修正。`:japanese?' · 依收據輸入實際稅金。':'');
  if(!field(f,'shared'))return;
  const on=marked(f,'shared'), controls=$('#share-options');
  controls.hidden=!on;
  controls.querySelectorAll('input,select').forEach(el=>el.disabled=!on);
  if(!on)return;
  const count=num(f,'splitCount');
  const settlementCurrency=state.trip.currency??'JPY';
  const fx=needsRate?NaN:settlementRate(state.trip,{entryCurrency:currency,baseFx});
  const raw=count>=2 && Number.isFinite(fx) && fx>0 && Number.isFinite(a.total)?a.total/count*fx:null;
  const amount=raw===null?null:roundShare(raw,marked(f,'roundHundred'),moneyUnits(settlementCurrency));
  const legacy=f.record?.mode && f.record.mode!==modes[0] && !f.record.splitCount && !f.splitChanged;
  $('#split-preview').textContent=legacy?'原分攤紀錄保留。調整分攤選項後，本筆會改為均分。':
    amount===null?'每人應付 —（請確認人數及旅程匯率）':
    `每人應付 ${currencyAmount(amount,settlementCurrency)} · 原始 ${currencyAmount(raw,settlementCurrency,2)} · 差額 ${currencyAmount(amount-raw,settlementCurrency,2)}`;
}
async function compress(file) {
  if(file.size>35*1024*1024)throw Error();
  const url=URL.createObjectURL(file);
  try {
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url;});
    const canvas=document.createElement('canvas'), scale=Math.min(1,1440/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.78);
  } finally { URL.revokeObjectURL(url); }
}
function showPhoto(f) {
  $('#photo-preview',f).innerHTML=f.photo?`<img class="receipt" alt="收據照片" src="${f.photo}">${button('移除照片','remove-photo','danger')}`:'';
}
async function saveEntry(f,old) {
  if(pending)return;
  pending=true;
  const submit=$('[type=submit]',f);
  submit.disabled=true;
  try {
    await f.photoReady;
    const a=amounts(f), store=value(f,'store'), category=value(f,'category');
    const currency=value(f,'entryCurrency');
    const inJapan=currency==='JPY' && marked(f,'japanPurchase');
    const entered=minorAmount(f,a.input==='total'?'total':'net',currency);
    if(!yen(entered) || entered<=0 || !yen(a.total) || !yen(a.net) || !yen(a.tax) || a.total<=0){
      setError(f,'請輸入大於 0 的有效消費金額，稅金不得超過總額，並確認幣別小數位數。');return;
    }
    if(inJapan && (a.input==='tax'||marked(f,'manualTax')) && minorAmount(f,'tax',currency)===null){
      setError(f,'請輸入收據稅金（無稅請填 0）。');return;
    }
    if(!entryCategories.includes(category)){
      setError(f,'請選擇有效的記帳科目。');return;
    }
    const food=Boolean(old?.food);
    if(f.refundLocked && category!==entryCategoryOf(old)){
      setError(f,'此筆已登記退稅，請先在退稅頁調整退稅狀態，再變更科目。');return;
    }
    const taxRequested=canRequestEntryRefund(category,inJapan,food) && marked(f,'taxRequested');
    if(taxRequested && a.tax===0 && !f.refundLocked){
      setError(f,'此筆收據稅金為 0，沒有消費稅可退；請確認收據或取消申請退稅。');return;
    }
    const {rate,baseFx}=entryRates(f,currency);
    if(currency!==baseCurrency(state.trip) && baseFx===undefined){
      setError(f,'請至專案首頁的編輯旅程設定消費幣別固定匯率，再記帳。');return;
    }
    const oldShared=old?.mode && old.mode!==modes[0];
    const keepShares=oldShared && !f.splitChanged;
    const members=selectedMembers(f);
    const count=numIfPresent(f,'splitCount');
    const payer=numIfPresent(f,'payer');
    let shareFields={};
    if(keepShares && (a.total!==old.total || currency!==recordCurrency(old))){
      if(!field(f,'shared') || old.mode===modes[2]){
        setError(f,'請在多人旅程調整分攤選項，再修改這筆分攤支出的金額。');return;
      }
      const original=state.names.map((_,i)=>old.members?.[i]??old.shares[i]>0);
      shareFields={members:original,shares:even(a.total,original)};
    }else if(!keepShares && marked(f,'shared')){
      if(!Number.isSafeInteger(count) || count<2 || count>travelerCount(state.trip) || members.filter(Boolean).length!==count || !members[state.trip.retired.indexOf(false)]){
        setError(f,'分攤人數須符合已選旅伴數，並包含本人（第一位旅伴）。');return;
      }
      shareFields={mode:modes[1],payer,receiver:old?.receiver??payer,members,shares:even(a.total,members),splitCount:count,roundHundred:marked(f,'roundHundred'),include:Boolean(old?.include)};
    }else if(!keepShares && old?.mode){
      shareFields={mode:modes[0],shares:state.names.map(()=>0),members:state.names.map(()=>false),splitCount:undefined,roundHundred:false,include:false};
    }
    const profile=state.stores.find(p=>p.name===store);
    const r={...old,...a,...shareFields,tripId:state.trip.id,id:old?.id??crypto.randomUUID(),date:value(f,'date'),
      store,branch:value(f,'branch'),note:value(f,'note'),category,payment:value(f,'payment'),
      food,entryCurrency:currency,japanPurchase:inJapan,baseFx,taxRequested,rate:rate??null,photo:f.photo,
      taxRate:inJapan&&a.input!=='tax'?num(f,'taxRate'):undefined,
      taxManual:inJapan&&a.input!=='tax'?marked(f,'manualTax'):undefined,
      legacyCategory:old?.legacyCategory??(old && old.category!==category?old.category:undefined),
      status:f.refundLocked?old.status:taxRequested?statuses[0]:statuses[3],
      method:old?.method??profile?.method??'',agency:old?.agency??profile?.agency??'',
      fee:old?old.fee:profile?.fee??null,basis:old?.basis??profile?.basis??'tax',actual:old?.actual??null
    };
    if(!validRecord(r,state.names.length)){
      setError(f,'請檢查金額及分攤。已入帳退稅須小於或等於本筆稅金。');return;
    }
    await commit(state,{record:r});
    go('list');toast(old?'已儲存修改':'已新增記帳');
  } catch { setError(f,'儲存失敗，請檢查裝置可用空間後重試。'); }
  finally {pending=false;submit.disabled=false;}
}

// Subtotals use the same recorded exchange-rate calculation as the existing ledger.
function expenseGroups(records){
  const groups=new Map();
  for(const r of records){
    if(!groups.has(r.date))groups.set(r.date,[]);
    groups.get(r.date).push(r);
  }
  return groups;
}
function subtotalDates(trip,groups){
  const dates=[...groups.keys()].sort();
  const start=trip.start||dates[0]||trip.end;
  const end=trip.end||dates.at(-1)||start;
  const all=new Set(dates);
  const from=Date.parse(start+'T00:00:00Z'),to=Date.parse(end+'T00:00:00Z');
  const days=(to-from)/86400000+1;
  // Invalid/reversed/exceptionally long date ranges still show every recorded date.
  if(Number.isFinite(days)&&days>0&&days<=3660){
    for(let i=0;i<days;i++)all.add(new Date(from+i*86400000).toISOString().slice(0,10));
  }
  return [...all].sort();
}
const dayLabel=date=>{
  const day=new Date(date+'T00:00:00Z').getUTCDay();
  return date.slice(5).replace('-','/')+'（'+'日一二三四五六'[day]+'）';
};
const subtotalMoney=(total,currency)=>formatMinor(total,currency);
function subtotalHero(trip,records,label='旅程累計消費'){
  const {total,twd}=expenseSubtotal(trip,records),currency=baseCurrency(trip);
  return `<div class="hero subtotal-hero" aria-label="${label}"><div><small>${label}</small><strong class="single-money">${subtotalMoney(total,currency)}</strong></div>
    ${currency==='TWD'?'':`<div class="right"><small>折合台幣</small><strong class="single-money">${twd===null?'—':nt(twd)}</strong>${twd===null?'<small>尚有支出未設定匯率</small>':''}</div>`}</div>`;
}
// Payment subtotals include all categories, including flights and accommodation.
const paymentTotals=(trip,records)=>paymentMethods.map(payment=>({
  label:payment,...expenseSubtotal(trip,records.filter(r=>r.payment===payment))
}));
const dailyPaymentTotals=(trip,records)=>[
  {label:'現金',...expenseSubtotal(trip,records.filter(r=>r.payment==='現金'))},
  {label:'非現金',...expenseSubtotal(trip,records.filter(r=>r.payment!=='現金'))}
];
function dailyPaymentMarkup(trip,records,currency){
  return `<div class="daily-payment-grid">${dailyPaymentTotals(trip,records).map(({label,total})=>{
    const amount=subtotalMoney(total,currency);
    return `<div class="daily-payment"><small>${label}</small><strong class="single-money" style="--amount-width:${Math.max(1,Array.from(amount).length*.73).toFixed(2)}">${amount}</strong></div>`;
  }).join('')}</div>`;
}
function paymentSubtotalTable(trip,records,currency){
  const rows=paymentTotals(trip,records).map(row=>({...row,label:row.label+'小計'}));
  rows.push({label:'消費總計',...expenseSubtotal(trip,records)});
  return `<section class="card payment-subtotals"><h2>全旅程付款小計</h2><div class="budget-table-scroll"><table class="budget-table"><thead><tr><th scope="col">付款方式</th><th scope="col">${currency}</th>${currency==='TWD'?'':'<th scope="col">折合台幣</th>'}</tr></thead><tbody>
    ${rows.map((row,i)=>`<tr class="${i===rows.length-1?'budget-total':''}"><th scope="row">${row.label}</th><td>${subtotalMoney(row.total,currency)}</td>${currency==='TWD'?'':`<td>${row.twd===null?'—':nt(row.twd)}</td>`}</tr>`).join('')}
    </tbody></table></div></section>`;
}
function refundSettlementTable(trip,records,currency){
  const totals=refundSettlement(trip,records);
  const rows=[
    {label:'原始消費總計',...totals.gross},
    {label:'現金退稅',...totals.cash,subtract:true},
    {label:'信用卡退稅',...totals.card,subtract:true},
    ...(totals.unknown.total?[{label:'方式待確認',...totals.unknown,subtract:true}]:[]),
    {label:'實際退稅合計',...totals.all,subtract:true},
    {label:'旅遊淨支出',...totals.net}
  ];
  const fmt=(n,format,subtract)=>n===null?'—':(subtract&&n>0?'−':'')+format(n);
  return `<section class="card payment-subtotals refund-settlement"><h2>全旅程最終結算</h2><div class="budget-table-scroll"><table class="budget-table"><thead><tr><th scope="col">項目</th><th scope="col">${currency}</th>${currency==='TWD'?'':'<th scope="col">折合台幣</th>'}</tr></thead><tbody>
    ${rows.map((r,i)=>`<tr class="${i===rows.length-1?'budget-total':r.subtract?'under':''}"><th scope="row">${r.label}</th><td>${fmt(r.total,n=>subtotalMoney(n,currency),r.subtract)}</td>${currency==='TWD'?'':`<td>${fmt(r.twd,nt,r.subtract)}</td>`}</tr>`).join('')}
    </tbody></table></div><p class="budget-footnote muted">僅扣除已退稅入帳金額；台幣依原記帳匯率換算。現金退款自動增加現金，不需另記現金異動。</p></section>`;
}
function subtotalView(){
  const trip=state.trip,records=state.records,currency=baseCurrency(trip),groups=expenseGroups(records);
  const dates=subtotalDates(trip,groups);
  const categoryRows=budgetCategories.map(category=>{
    const totals=expenseSubtotal(trip,records.filter(r=>budgetCategoryOf(r)===category));
    return {label:category==='零用金'?'零用金（現金）':category==='信用卡'?'零用金（非現金）':category,...totals};
  });
  categoryRows.push({label:'合計',...expenseSubtotal(trip,records)});
  app.innerHTML=`<h1>旅程小計</h1><p class="muted">${esc(trip.title)} · ${records.length} 筆紀錄</p>
    ${subtotalHero(trip,records)}
    <h2>每日消費小計</h2>
    <div class="daily-grid">${dates.map(date=>{
      const items=groups.get(date)||[],{total,twd}=expenseSubtotal(trip,items);
      return `<article class="card daily-card"><h3><time datetime="${esc(date)}">${dayLabel(date)}</time></h3>
        ${dailyPaymentMarkup(trip,items,currency)}
        <div class="daily-total"><small>當日合計</small><strong class="single-money">${subtotalMoney(total,currency)}</strong>
        ${currency==='TWD'?'':`<small class="single-money">${twd===null?'—':nt(twd)}</small>`}</div>
        ${items.length?'':'<small class="muted">尚未記帳</small>'}</article>`;
    }).join('')||empty('尚未設定旅程日期或新增記帳。')}</div>
    <section class="card category-subtotals"><h2>全旅程分類小計</h2><div class="budget-table-scroll"><table class="budget-table"><thead><tr><th scope="col">科目</th><th scope="col">${currency}</th>${currency==='TWD'?'':'<th scope="col">折合台幣</th>'}</tr></thead><tbody>
    ${categoryRows.map((row,i)=>`<tr class="${i===categoryRows.length-1?'budget-total':''}"><th scope="row">${row.label}</th><td>${subtotalMoney(row.total,currency)}</td>${currency==='TWD'?'':`<td>${row.twd===null?'—':nt(row.twd)}</td>`}</tr>`).join('')}
    </tbody></table></div></section>
    ${paymentSubtotalTable(trip,records,currency)}
    ${refundSettlementTable(trip,records,currency)}`;
}
function listView() {
  const trip=state.trip,currency=baseCurrency(trip),groups=expenseGroups(order(state.records));
  app.innerHTML=`<div class="row"><div><h1>記帳明細</h1><p class="muted">${state.records.length} 筆紀錄</p></div>${trip.archived?'':button('新增記帳','new','primary')}</div>
    ${subtotalHero(trip,state.records,'累計消費小計')}<div id="records"></div>`;
  $('#records').innerHTML=groups.size?[...groups.entries()].map(([date,records])=>{
    const {total,twd}=expenseSubtotal(trip,records);
    const cash=expenseSubtotal(trip,records.filter(r=>r.payment==='現金')).total;
    const nonCash=expenseSubtotal(trip,records.filter(r=>r.payment!=='現金')).total;
    return `<details class="card daily-details"${date===dateNow()?' open':''}><summary class="day-heading">
      <div><strong>${esc(date)}（${'日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()]}）</strong><small>${records.length} 筆紀錄</small></div>
      <div class="right"><strong class="single-money">${subtotalMoney(total,currency)}</strong>${currency==='TWD'?'':`<small class="single-money">${twd===null?'—':nt(twd)}</small>`}</div>
    </summary><div class="day-payments"><div><small>現金支出</small><strong class="single-money">${subtotalMoney(cash,currency)}</strong></div><div><small>非現金支出</small><strong class="single-money">${subtotalMoney(nonCash,currency)}</strong></div></div>
      ${records.map(r=>`<article class="card">
      <div class="row"><div><h3>${storeLabel(r)} ${esc(r.branch)}</h3><p class="muted">${r.date} · ${entryCategoryOf(r)} · ${r.payment}</p></div>
      <div class="right"><div class="amount">${recordMoney(r,r.total)}</div><small>${r.rate?'折合 '+nt(major(r.total,recordCurrency(r))*r.rate.value):'台幣 —'}</small></div></div>
      <p class="muted">${travelerCount(state.trip)>1?(r.mode?esc(state.names[r.payer])+'付款 · '+r.mode:'個人支出'):''}${r.note?' · '+esc(r.note):''}</p>
      <details><summary>查看金額與收據</summary>${r.posted!=null?'<p>實際入帳 '+nt(r.posted)+' '+esc(r.postedDate)+'</p>':''}<p class="muted">未稅 ${recordMoney(r,r.net)} · 稅金 ${recordMoney(r,r.tax)} · ${esc(rateText(r.rate,recordCurrency(r)))}</p>${r.photo?`<img class="receipt" loading="lazy" alt="收據照片" src="${r.photo}">`:''}</details>
      <div class="actions divider"> ${state.trip.archived?(refundRequested(r)||historicalRefund(r)?button('查閱退稅','refund:'+esc(r.id)):''):button('修改','edit:'+esc(r.id))+(refundRequested(r)||historicalRefund(r)?button('退稅','refund:'+esc(r.id)):'')+button('刪除','delete:'+esc(r.id),'danger')}</div>
    </article>`).join('')}</details>`;
  }).join(''):empty('帳本目前沒有支出。');
}
const official=`<details class="card refund-guide"><summary>關西國際機場退稅圖解</summary>
  <div class="guide-alert"><strong>⚠️ 機場現場僅領取日圓現金</strong><p>信用卡／電子退款請依店家或退稅業者指引登記，不在 Cash Japan 機台辦理。</p></div>
  <div class="guide-steps">
    <section class="guide-step"><strong>1｜托運前・海關確認</strong>
      <img class="guide-illustration" src="https://www.cashjapan.com/wp-content/uploads/2026/10/customs-step-1.webp" alt="旅客在海關機台掃描護照" loading="lazy" referrerpolicy="no-referrer">
      <p>掃描購物時使用的護照，備妥所有退稅商品。綠燈通過；紅燈請找海關查驗。</p><small>第一航廈 4F／第二航廈 1F 出發大廳</small>
    </section>
    <section class="guide-step"><strong>2｜出境後・領取現金</strong>
      <img class="guide-illustration" src="https://www.cashjapan.com/wp-content/uploads/2026/10/customs-step-2.webp" alt="旅客在 Cash Japan 機台領取日圓" loading="lazy" referrerpolicy="no-referrer">
      <p>前往 Cash Japan，掃描護照並確認金額，領取日圓現金。</p><small>第一航廈 3F／第二航廈 1F 出境管制區</small>
    </section>
  </div>
  <section class="guide-partners"><h3>只有這三家合作業者支援 Cash Japan 現金退款</h3>
    <div class="guide-logos">
      <div><img src="https://www.cashjapan.com/wp-content/uploads/2026/10/partner-global-blue.webp" alt="" loading="lazy" referrerpolicy="no-referrer"><strong>Global Blue</strong></div>
      <div><img src="https://www.cashjapan.com/wp-content/uploads/2026/10/partner-j-taxrefund-horizontal.webp" alt="" loading="lazy" referrerpolicy="no-referrer"><strong>J-TaxRefund</strong></div>
      <div><img src="https://www.cashjapan.com/wp-content/uploads/2026/10/JPrefund_logo_b-1.png" alt="" loading="lazy" referrerpolicy="no-referrer"><strong>JPrefund</strong></div>
    </div><p>其他業者不能在 Cash Japan 領現金。請看收據或店家通知，依指定方式退款；即使海關已通過，也不代表能領現金。</p>
  </section>
  <section class="guide-sample"><h3>退稅成功後，怎麼記帳？</h3>
    <div class="guide-example">
      <div class="guide-receipt"><small>模擬收據・非真實交易</small><strong>退稅金額</strong><span>¥1,000</span><strong>手續費</strong><span>¥100</span><hr><strong>實收現金</strong><b>¥900</b></div>
      <div class="guide-arrow" aria-hidden="true">→</div>
      <div class="guide-entry"><small>記帳示例</small><span>已退稅・現金</span><span>實際入帳（日圓）</span><b>900</b><span class="guide-save">儲存退稅</span></div>
    </div><p>只填實際收到的金額，不必自己計算手續費百分比。信用卡等實際入帳才登記已退稅。</p>
  </section>
  <details class="guide-extra"><summary>購物退稅條件與官方地圖</summary><p>同店同日合格商品未稅滿 ¥5,000，購買日起 90 天內出境。日本當地享用的餐飲不適用。購物時確認業者及退款方式。</p>
  <div class="actions"><a href="https://www.taxfree.jp/en/_assets/media/kix-t1-4f-map.png" target="_blank" rel="noopener noreferrer">T1 海關地圖</a><a href="https://www.taxfree.jp/en/_assets/media/kix-t1-3f-map.png" target="_blank" rel="noopener noreferrer">T1 領現金地圖</a><a href="https://www.taxfree.jp/en/_assets/media/kix-t2-map.png" target="_blank" rel="noopener noreferrer">T2 地圖</a><a href="https://www.customs.go.jp/kaigairyoko/taxrefund.htm" target="_blank" rel="noopener noreferrer">日本海關</a></div></details>
  <small>查核：2027-01-01 · 圖示及業者標誌來源：<a href="https://www.cashjapan.com/zh-tw/get-your-refund/" target="_blank" rel="noopener noreferrer">Cash Japan 官方</a> · <a href="https://www.taxfree.jp/en/customs/kix/" target="_blank" rel="noopener noreferrer">關西機場退稅指南</a>。示例為虛構資料，非實際收據。</small>
</details>`;
const basisSelect = v => `<select name="basis"><option value="tax" ${v==='tax'?'selected':''}>按稅金</option><option value="total" ${v==='total'?'selected':''}>按含稅支出</option></select>`;
const historicalRefund = r=>japanPurchase(r) && (r.actual!==null || r.status===statuses[1] || (r.taxRequested===undefined && refundRequested(r)));
const refundAmount = (amount,rate)=>money(amount)+(rate?' · 約 '+nt(amount*rate.value):'');
function recordedConversion(records,amountOf){
  const amounts=records.map(r=>({yen:major(amountOf(r),recordCurrency(r)),rate:r.rate?.value})).filter(x=>x.yen!==0);
  if(!amounts.length || amounts.some(x=>!rateOK(x.rate)))return '';
  return '約 '+nt(sum(amounts.map(x=>x.yen*x.rate)));
}
function refundView() {
  const r=state.records.find(r=>r.id===refundID);
  if(r && (refundRequested(r)||historicalRefund(r))){refundForm(r);return;}
  const listed=state.records.filter(r=>refundRequested(r) || historicalRefund(r));
  // Trip totals include qualifying purchases even after their refund arrives.
  // Eligibility is a reference only; the original receipt/status remains unchanged.
  const qualifying=listed.filter(r=>r.status!==statuses[3] && r.tax>0 && threshold(r,state.records)>=5000);
  const grossSpent=sum(qualifying.map(r=>r.total));
  const grossRefund=sum(qualifying.map(r=>r.tax));
  const jpyRate=projectEntryRates(state.trip,'JPY').rate?.value;
  const convertTotal=amount=>rateOK(jpyRate)?nt(amount*jpyRate):amount===0?nt(0):'未設定日圓匯率';
  const refundMetric=(title,amount,right=false)=>{
    const jpy=money(amount), twd=convertTotal(amount);
    return `<div class="refund-metric${right?' right':''}"><small>${title}</small><strong style="--amount-width:${Math.max(1,jpy.length)*.72}">${jpy}</strong><small class="refund-twd" style="--amount-width:${Math.max(1,twd.length)*.72}">${twd}</small></div>`;
  };
  const active=state.records.filter(r=>r.status===statuses[1] && r.fee!==null && threshold(r,state.records)>=5000);
  const receivedRecords=state.records.filter(r=>r.status===statuses[2]);
  const received=sum(receivedRecords.map(r=>r.actual??0));
  const estimateOf=r=>Math.max(0,r.tax-feeAmount(r));
  app.innerHTML=`<h1>退稅</h1><section class="hero refund-summary" aria-label="全旅程退稅統計">
    ${refundMetric('可退稅消費總計',grossSpent)}
    ${refundMetric('預計可退稅金額',grossRefund,true)}
    <small class="refund-note">※ 預估退稅金額尚未扣除手續費，實際金額依退稅方式而異。</small>
    </section><div class="hero"><div><small>預計淨退稅 · 已知費率</small><strong>${money(sum(active.map(estimateOf)))}</strong><small>${recordedConversion(active,estimateOf)}</small></div><div class="right"><small>實際已入帳</small><strong>${money(received)}</strong><small>${recordedConversion(receivedRecords,r=>r.actual??0)}</small></div></div>
    ${official}
    ${listed.length?order(listed).map(r=>{
      const subtotal=threshold(r,state.records);
      const fee=feeAmount(r);
      const qualified=subtotal!==null && subtotal>=5000;
      return `<article class="card"><div class="row"><div><h3>${storeLabel(r)} ${esc(r.branch)}</h3><small>${r.date} · ${r.method||'退稅方式待選'}</small></div><span class="pill">${r.status}</span></div>
        ${r.status===statuses[3]?'':`<p class="muted divider">${qualified?'達金額門檻參考':'資格待確認'} · 估計稅額 ${money(r.tax)} · 手續費 ${fee===null?'待確認':money(fee)} · 預估淨額 ${fee===null||!qualified?'待確認':refundAmount(Math.max(0,r.tax-fee),r.rate)}</p>`}
        ${r.actual===null?'':`<p class="amount">已入帳 ${refundAmount(r.actual,r.rate)}</p>`}
        ${button(state.trip.archived?'查閱退稅':'編輯退稅','refund:'+esc(r.id))}</article>`;
    }).join(''):empty('記帳選擇零用金，符合退稅資格的商品勾選申請退稅，即可在此登記。')}`;
}
function refundForm(r) {
  const readonly=state.trip.archived;
  const subtotal=threshold(r,state.records);
  const eligible=subtotal!==null && subtotal>=5000;
  const options=state.agencies.filter(a=>a.fee!==null && a.method && (a.name!=='PPIH（唐吉訶德）'||r.store==='唐吉訶德'));
  const cashOperators=['Global Blue','J-TaxRefund','JPrefund'];
  const otherOperators=['PIE VAT','Ocean Tax Refund','Arrivo','Smaregi','WAmazing Shop','JapanRefund','Global Tax Free-Planet','SAMURAI TAX','PPIH（唐吉訶德）'];
  const knownOperators=['Cash Japan',...cashOperators,...otherOperators];
  const savedOperators=[...new Set([...state.agencies.map(a=>a.name),r.agency].filter(n=>n&&!knownOperators.includes(n)&&n!=='其他／未列出'))];
  const agencyOption=(name,title=name)=>`<option value="${esc(name)}"${name===r.agency?' selected':''}>${esc(title)}</option>`;
  const agencySelect=`<select name="agency">${agencyOption('','未確認／稍後選擇')}<optgroup label="機場現金領取服務">${agencyOption('Cash Japan','Cash Japan（現金機台）')}</optgroup><optgroup label="Cash Japan 合作退稅業者">${cashOperators.map(n=>agencyOption(n)).join('')}</optgroup><optgroup label="其他退稅業者（不支援 Cash Japan 現金）">${otherOperators.map(n=>agencyOption(n)).join('')}</optgroup>${savedOperators.length?`<optgroup label="已儲存的其他機構">${savedOperators.map(n=>agencyOption(n)).join('')}</optgroup>`:''}${agencyOption('其他／未列出')}</select>`;
  app.innerHTML=`<div class="row"><div><h1>${readonly?'查閱退稅':'編輯退稅'}</h1><p>${storeLabel(r)} ${esc(r.branch)} · ${r.date}</p></div>${button('返回','show-refunds')}</div>
    <p class="muted">${r.food?'餐飲或在日消費，不適用。':subtotal===null?'此筆日期不在新制適用範圍。':`未稅合計參考 ${money(subtotal)} · ${eligible?'達金額門檻，資格以店家及海關確認為準':'門檻待確認'}`}</p>
    <form id="refund-form"><fieldset class="card grid" ${readonly?'disabled':''}>
      ${label('退稅狀態',select('status',r.food?[statuses[3]]:statuses,r.status))}
      ${label('退稅方式',select('method',['',...methods],r.method))}
      ${label('退稅機構（選填）',agencySelect,'full')}
      <div id="received" class="grid full">
        ${label('退稅入帳日',input('receivedDate',r.receivedDate??dateNow(),'type="date"'))}
        ${label('實際入帳（日圓）',input('actual',r.actual,number))}
        ${r.mode && travelerCount(state.trip)>1?label('誰收到退款',people('receiver',r.receiver)):''}
        ${travelerCount(state.trip)>1 && r.mode && r.mode!==modes[0]?check('include','納入原分攤',r.include):''}
      </div>
      <div class="full muted" id="refund-estimate" aria-live="polite"></div>
      <details class="full refund-advanced"><summary>進階設定（選填手續費）</summary><div class="grid">
        <div class="full muted" id="refund-calculated-rate" aria-live="polite"></div>
        ${label('已知手續費率（%，選填）',input('fee',r.fee,percent+' placeholder="留空＝未確認"'))}
        ${label('手續費基準',basisSelect(r.basis))}
      </div></details>
      ${eligible && !r.food && options.length>=2?'<div class="full" id="recommendation"></div>':''}
    </fieldset>${readonly?'':errorBox+'<button type="submit" class="primary wide">儲存退稅</button>'}</form>`;
  const f=$('#refund-form');
  const update=()=>{
    const received=value(f,'status')===statuses[2];
    $('#received').hidden=!received;
    field(f,'actual').required=received;
    field(f,'actual').disabled=!received;
    const fee=feeAmount(r,num(f,'fee'),value(f,'basis'));
    const actual=num(f,'actual');
    const comparable=received&&Number.isFinite(actual)&&actual>=0&&actual<=r.tax&&r.tax>0;
    const differenceRate=comparable?((r.tax-actual)/r.tax*100).toFixed(2)+'%':null;
    $('#refund-estimate').textContent=r.food?'':comparable?`原預估稅額 ${money(r.tax)} · 退稅差額 ${money(r.tax-actual)}（${differenceRate}，不一定全為手續費）`:`估計稅額 ${money(r.tax)}${fee===null?'':` · 預估淨額 ${money(Math.max(0,r.tax-fee))}`}`;
    $('#refund-calculated-rate').textContent=differenceRate?`自動推算差額率：${differenceRate}（以原預估稅額為基準；非已確認手續費率）`:'輸入實際入帳金額後，自動推算差額率。';
    field(f,'fee').placeholder=differenceRate?`差額率 ${differenceRate}（參考）`:'留空＝未確認';
    const recommendation=$('#recommendation');
    if(recommendation) {
      recommendation.hidden=received;
      const compare=[...options].sort((a,b)=>feeAmount(r,a.fee,a.basis)-feeAmount(r,b.fee,b.basis));
      const best=compare[0];
      recommendation.textContent=`若本店接受這些方案，預估淨額最高：${best.name}／${best.method} ${money(Math.max(0,r.tax-feeAmount(r,best.fee,best.basis)))}。請依收據確認可用選項。`;
    }
  };
  let lastMethod=value(f,'method'),lastAgency=value(f,'agency');
  const handleRefundInput=e=>{
    if(e.target.name==='agency' && value(f,'agency')!==lastAgency){
      lastAgency=value(f,'agency');
      const agency=state.agencies.find(a=>a.name===value(f,'agency') && (a.name!=='PPIH（唐吉訶德）'||r.store==='唐吉訶德'));
      if(agency?.method && !value(f,'method')){field(f,'method').value=agency.method;lastMethod=agency.method;}
      if(agency?.method===value(f,'method') && agency.fee!==null && num(f,'fee')===null){
        field(f,'fee').value=agency.fee;field(f,'basis').value=agency.basis??'tax';
      }
    } else if(e.target.name==='method' && value(f,'method')!==lastMethod) {
      lastMethod=value(f,'method');
      const match=state.agencies.find(a=>a.name===value(f,'agency') && a.method===value(f,'method') && (a.name!=='PPIH（唐吉訶德）'||r.store==='唐吉訶德'));
      field(f,'fee').value=match?.fee??'';
      field(f,'basis').value=match?.basis??'tax';
    }
    update();
  };
  f.addEventListener('input',handleRefundInput);
  f.addEventListener('change',handleRefundInput);
  update();
  f.onsubmit=async e=>{
    e.preventDefault();
    if(pending||readonly)return;
    pending=true;
    try {
      const status=value(f,'status'), paid=status===statuses[2];
      const updated={...r,status,method:value(f,'method'),agency:value(f,'agency'),fee:num(f,'fee'),basis:value(f,'basis'),
        receivedDate:paid?(value(f,'receivedDate')||dateNow()):null,actual:paid?num(f,'actual'):null,...(r.mode?{receiver:field(f,'receiver')?num(f,'receiver'):r.receiver,include:paid && (field(f,'include')?marked(f,'include'):r.include)}:{})};
      if(paid&&!methods.includes(updated.method)){setError(f,'請選擇實際退稅方式（現金或信用卡）。');return;}
      if(!validRecord(updated,state.names.length)) {setError(f,'實際入帳須為日圓整數，並在 0 至本筆稅金之間。');return;}
      await commit(state,{record:updated});go('refund');toast('已儲存退稅');
    } catch {setError(f,'儲存失敗，請重試。');}
    finally {pending=false;}
  };
}
function splitView(){
  const t=state.trip, currency=t.currency??'JPY', rate=r=>settlementRate(t,r);
  const grouped=order(state.records).filter(r=>r.mode && r.mode!==modes[0]);
  const hasRate=grouped.every(r=>Number.isFinite(rate(r)) && rate(r)>0), fmt=n=>currencyAmount(n,currency);
  const result=hasRate?settlement(grouped,state.names.length,rate,moneyUnits(currency)):null;
  app.innerHTML=`<h1>旅遊分攤</h1><p>結算幣別 ${currencyNames[currency]}</p>
    ${t.archived?'':button('編輯旅伴與結算幣別','trip-edit:'+esc(t.id))}
    ${!hasRate?'<p class="card">尚未設定此結算幣別的固定匯率。</p>':`<section class="card"><h2>每位旅伴</h2>
      ${state.names.map((n,i)=>`<div class="divider"><strong>${esc(n)}${t.retired[i]?'（已退出）':''}</strong>
      <p class="muted">應付 ${fmt(result.due[i])} · 已付（扣退款）${fmt(result.paid[i])} · 原代墊 ${fmt(result.advances[i])}<br>
      結算${result.net[i]>=0?'應收':'應付'} ${fmt(Math.abs(result.net[i]))}</p></div>`).join('')}</section>
      <section class="card"><h2>應付金額</h2>${result.transfers.length?result.transfers.map(x=>
        `<div class="row divider"><strong>${esc(state.names[x.from])} 付給 ${esc(state.names[x.to])}</strong><div class="amount">${fmt(x.amount)}</div></div>`).join(''):'<p class="muted">目前沒有待結算金額。</p>'}</section>`}
    <h2>分攤明細</h2>${grouped.map(r=>{
      const refund=r.include && r.status===statuses[2]?r.actual:0;
      const parts=hasRate?settlementParts(r,rate(r),moneyUnits(currency)):null;
      return `<details class="card"><summary>${storeLabel(r)} · ${r.date} · ${recordMoney(r,r.total-refund)}</summary>
        <p>原支出 ${recordMoney(r,r.total)} · 納入已退 ${recordMoney(r,refund)}</p>
        <p>付款人 ${esc(state.names[r.payer])}</p>
        ${r.shares.map((n,i)=>n||r.members?.[i]?`<p class="muted">${esc(state.names[i])} · 記帳分攤 ${recordMoney(r,n)}
          ${parts?` · 原始 ${currencyAmount(parts[i].original,currency,2)} · 結算 ${fmt(parts[i].amount)} · 差額 ${currencyAmount(parts[i].difference,currency,2)}`:''}</p>`:'').join('')}
        ${t.archived?'':button('修改記帳','edit:'+esc(r.id))}
      </details>`;
    }).join('')||empty('記帳時可勾選「是否需要分攤」。')}`;
}
function settingsView() {
  app.innerHTML=`<h1>設定與備份</h1>
    <section class="card"><h2>店家與退稅機構</h2>
      <details><summary>預建店家</summary><div class="actions">${state.stores.map((p,i)=>button(esc(p.name),'profile:stores:'+i)).join('')}${button('新增店家','profile:stores:-1')}</div></details>
      <details class="divider"><summary>退稅機構（${state.agencies.length} 家）</summary><div class="actions">${state.agencies.map((p,i)=>button(esc(p.name),'profile:agencies:'+i)).join('')}${button('新增機構','profile:agencies:-1')}</div></details>
      <div id="profile-editor"></div>
    </section>
    <section class="card"><h2>帳本備份與還原</h2><p class="muted">備份包含支出、收據照片、旅伴、分攤及設定。換裝置或更換網站網址前，可先匯出備份。</p>
      <div class="actions">${button('匯出 JSON 備份','export','primary')}${button('匯出升級前備份','prior')}</div>
      <div class="divider">${label('選取備份檔以檢查還原內容','<input id="import" type="file" accept=".json,application/json">')}<div id="import-result" role="status"></div></div>
    </section>
    <section class="card"><h2>加入 iPhone 主畫面</h2><p>在 Safari 開啟本頁，點「分享」→「加入主畫面」。有網路時先開啟一次，等頁面完成載入再離線使用。</p><small id="offline-ready">正在確認離線功能…</small></section>`;
  $('#import').onchange=()=>previewImport($('#import').files[0]);
  showOffline();
}
function profileEditor(group,index) {
  const record=state[group][index], store=group==='stores';
  const container=$('#profile-editor');
  container.innerHTML=`<form class="grid divider" id="profile-form">
    ${label(store?'店家名稱':'機構名稱',input('name',record?.name,'required maxlength="100"'))}
    ${store?label('分類',select('category',entryCategories,record?entryCategoryOf(record):'零用金')):''}
    ${label('退稅方式',select('method',['',...methods],record?.method))}
    ${store?label('退稅機構',select('agency',['',...state.agencies.map(a=>a.name)],record?.agency)) : ''}
    ${label('手續費（%）',input('fee',record?.fee,percent+' placeholder="留空＝待確認"'))}
    ${label('手續費基準',basisSelect(record?.basis??'tax'))}
    <div class="full">${errorBox}<div class="actions"><button type="submit" class="primary">儲存${store?'店家':'機構'}</button>${button('取消','cancel-profile')}</div></div>
  </form>`;
  const f=$('#profile-form');
  if(store)field(f,'agency').onchange=()=>{
    const found=state.agencies.find(a=>a.name===value(f,'agency'));
    field(f,'method').value=found?.method??'';
    field(f,'fee').value=found?.fee??'';
    field(f,'basis').value=found?.basis??'tax';
  };
  f.onsubmit=async e=>{
    e.preventDefault();
    const next={name:value(f,'name'),method:value(f,'method'),fee:num(f,'fee'),basis:value(f,'basis')};
    if(store)Object.assign(next,{category:value(f,'category'),agency:value(f,'agency')});
    if(!next.name){setError(f,'請填寫名稱。');return;}
    try {
      const current=await readState(), items=[...current[group]];
      const at=record?items.findIndex(p=>p.name===record.name):-1;
      if(items.some((p,i)=>i!==at && p.name===next.name)){setError(f,'此名稱已存在。');return;}
      if(at>=0)items[at]=next;else items.push(next);
      if(group==='agencies' && record && record.name!==next.name)current.stores=current.stores.map(p=>p.agency===record.name?{...p,agency:next.name}:p);
      await commit({...current,[group]:items},{settings:group==='agencies'?['agencies','stores']:['stores']});render();toast('已儲存設定');
    } catch {setError(f,'儲存失敗，請重試。');}
  };
  f.scrollIntoView({block:'nearest'});
}
async function exportBackup(prior=false) {
  const fresh=await readBook(database);
  const data=prior?await priorBackup(database):{format:'japan-taxfree-ledger',version:3,data:fresh};
  if(!data){toast('此裝置沒有升級前的帳本');return;}
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='japan-taxfree-ledger-'+dateNow()+'.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
let importAttempt=0;
async function previewImport(file) {
  const result=$('#import-result'), attempt=++importAttempt;
  result.replaceChildren();
  if(!file)return;
  try {
    if(file.size>150*1024*1024)throw Error();
    const backup=JSON.parse(await file.text());
    if(backup?.format!=='japan-taxfree-ledger')throw Error();
    let s=backup.data;
    if(backup.version===1 && s?.names?.length===4 && validState(s)){
      const t=legacyTrip(s);
      s={...s,active:t.id,trips:[t],records:s.records.map(r=>({...r,tripId:t.id}))};
    }else if(![2,3].includes(backup.version))throw Error();
    if(!validBook(s))throw Error();
    if(importAttempt!==attempt||!result.isConnected)return;
    const existing=await readBook(database);
    result.innerHTML=`<p class="muted">還原會用備份中的 ${s.records.length} 筆支出與 ${s.records.filter(r=>r.photo).length} 張照片，取代目前全部 ${existing.trips.length} 個旅程及 ${existing.records.length} 筆支出，還原 ${s.trips.length} 個旅程。旅伴、分攤、預算、現金異動、每日清點、匯率及店家設定也會一併取代。</p><button type="button" class="danger">確認取代並還原</button>`;
    $('button',result).onclick=async e=>{
      if(pending)return;
      if(!confirm('確定以這份備份取代現有帳本與設定？'))return;
      pending=true;e.currentTarget.disabled=true;
      try {await commit(s,{restore:true});go('list');toast('備份已還原');}
      catch {result.textContent='還原失敗。資料交易已取消，請檢查可用空間後重試。';}
      finally {pending=false;}
    };
  } catch {if(importAttempt===attempt)result.textContent='備份格式或資料內容有誤，現有帳本已保留。';}
}
let offlineReady=false;
function showOffline() {
  if($('#offline-ready'))$('#offline-ready').textContent=offlineReady?'離線功能已就緒。':'離線功能尚未就緒，請連上網路重新開啟網站。';
}
async function action(raw) {
  if(!state || pending)return;
  const first=raw.indexOf(':');
  const name=first<0?raw:raw.slice(0,first);
  const id=first<0?'':raw.slice(first+1);
  const trip=state.trips.find(t=>t.id===id);
  if(state.trip?.archived && ['new','edit','delete'].includes(name)){toast('請先重新啟用旅程再修改。');return;}
  switch(name) {
    case 'prior':await exportBackup(true);break;
    case 'trip-new':page='trips';tripEditor();break;
    case 'trip-edit':if(trip && !trip.archived){page='trips';tripEditor(id);}break;
    case 'trip-budget-edit':if(trip && !trip.archived){page='trips';tripEditor(id,true);}break;
    case 'confirm-opening':{
      if(!trip || trip.archived || effectiveOpening(trip).source!=='budget')break;
      const amount=effectiveOpening(trip).amount;
      if(!confirm('確認出發時實際攜帶現金為 '+formatMinor(amount,baseCurrency(trip))+'？確認後可進行每日現金核對。'))break;
      pending=true;
      try{await commit(state,{confirmOpening:{tripId:trip.id,amount}});go('budget');toast('已確認初始現金');}
      finally{pending=false;}
      break;
    }
    case 'trip-delete':if(trip && !trip.archived)tripDeleteForm(trip);break;
    case 'trip-cancel':go('trips');break;
    case 'switch':await commit(state,{active:id});go('overview');break;
    case 'close':if(trip && !trip.archived)tripLockForm(trip,'close');break;
    case 'reopen':if(trip?.archived)tripLockForm(trip,'reopen');break;
    case 'recover':if(trip?.archived && trip.lock)tripLockForm(trip,'recover');break;
    case 'new':go('entry');break;
    case 'show-list':go('list');break;
    case 'show-refunds':go('refund');break;
    case 'open-settings':go('settings');break;
    case 'edit':go('entry',id);break;
    case 'refund':go('refund',id);break;
    case 'remove-photo':{
      const f=$('#entry-form');
      f.photo=null;f.photoReady=Promise.resolve();
      field(f,'camera').value='';field(f,'album').value='';showPhoto(f);break;
    }
    case 'delete': {
      const r=state.records.find(r=>r.id===id);
      if(!r || !confirm(`確定刪除「${r.store || '未填店家'}」${recordMoney(r,r.total)} 的記帳、照片與分攤？`))break;
      pending=true;
      try {await commit(state,{remove:id});render();toast('已刪除紀錄');}
      finally {pending=false;}
      break;
    }
    case 'profile': {const [group,index]=id.split(':');profileEditor(group,Number(index));break;}
    case 'cancel-profile':$('#profile-editor').replaceChildren();break;
    case 'export':await exportBackup();break;
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b || !state || pending)return;
  if(b.dataset.page)go(b.dataset.page);
  if(b.id==='settings')go('settings');
  if(b.dataset.action)action(b.dataset.action).catch(()=>toast('操作未完成，請重試。'));
});
try {
  database=await openDB();
  state=await readState();
  selectedTrip=state.trip?.id??null;

  app.removeAttribute('aria-busy');
  render();
  if('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>{
      offlineReady=true;showOffline();
    }).catch(showOffline);
  }
} catch (error) {
  app.removeAttribute('aria-busy');
  app.innerHTML='<h1>帳本無法開啟</h1><p>'+esc(error.message.includes('舊版')?error.message:'請確認瀏覽器允許本機儲存，再重新開啟網站。')+'</p>';
}

// Keep the original stored budget key so existing credit-card allocations are preserved.
const budgetLabel=category=>category==='信用卡'?'非現金':category;
function categoryBudgetTable(trip,records,currency=baseCurrency(trip)){
  const display=n=>budgetInCurrency(trip,n,currency).toLocaleString('zh-TW',{maximumFractionDigits:moneyUnits(currency)===100?2:0});
  const actual=budgetActuals(records), budgets=groupedBudgets(trip.categoryBudgets);
  const totalBudget=sum(Object.values(budgets)), totalSpent=sum(Object.values(actual));
  const hasBudget=Object.keys(budgets).length>0;
  const unbudgeted=budgetCategories.some(c=>budgets[c]==null&&actual[c]>0);
  const remaining=(budget,spent)=>{
    if(budget==null)return '<td>—</td>';
    const value=budget-spent;
    return `<td class="${value<0?'over':value>0?'under':'equal'}">${display(value)}</td>`;
  };
  const pocket=budgets['零用金'], pocketSpent=actual['零用金'];
  const percent=n=>n.toLocaleString('zh-TW',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
  const usage=pocket>0?pocketSpent/pocket*100:null;
  return `<section class="card"><h2>分類預算比較（${currency}）</h2>
    <div class="budget-table-scroll"><table class="budget-table"><thead><tr><th scope="col">科目</th><th scope="col">預算</th><th scope="col">已支出</th><th scope="col">剩餘</th></tr></thead><tbody>
      ${budgetCategories.map(c=>`<tr><th scope="row">${budgetLabel(c)}</th><td>${budgets[c]==null?'—':display(budgets[c])}</td><td>${display(actual[c])}</td>${remaining(budgets[c],actual[c])}</tr>`).join('')}
      <tr class="budget-total"><th scope="row">合計</th><td>${hasBudget?display(totalBudget):'—'}</td><td>${display(totalSpent)}</td>${remaining(hasBudget&&!unbudgeted?totalBudget:null,totalSpent)}</tr>
    </tbody></table></div>
    ${hasBudget&&unbudgeted?'<p class="budget-footnote muted">部分支出尚未設定分類預算，暫不顯示合計剩餘。</p>':''}
    <p class="budget-footnote muted">零用金計入現金日常支出；非現金計入信用卡與行動支付日常支出。機票、住宿、網路通訊各自統計。${currency!==baseCurrency(trip)?' 台幣按旅程固定匯率換算。':''}</p>
    ${usage!==null?`<div class="pocket-usage ${usage>100?'over':''}">
      <div class="pocket-usage-row"><span>零用金使用率</span><strong>${percent(usage)}</strong></div>
      <progress aria-label="零用金使用率" max="100" value="${Math.min(100,usage)}"></progress>
      <small>${usage>100?'超出預算 '+percent(usage-100):'剩餘預算 '+percent(100-usage)}</small>
    </div>`:''}
    </section>`;
}
function categoryBudgetForm(trip,currency=budgetCurrencyOptions(trip)[0]){
  const options=budgetCurrencyOptions(trip);
  return `<details class="card"><summary>設定分類預算（選填）</summary><form id="category-budget-form" class="grid">
    ${label('科目','<select name="category">'+budgetCategories.map(c=>`<option value="${esc(c)}">${esc(budgetLabel(c))}</option>`).join('')+'</select>')}
    ${label('預算幣別',select('budgetCurrency',options,currency))}
    ${label('預算金額',input('amount','',amountInput+' placeholder="留空為未設定"'))}
    <small class="full muted" id="budget-conversion" aria-live="polite"></small>
    <div class="actions full"><button type="submit" class="primary">儲存此科目</button></div>
    ${errorBox}
    </form></details>`;
}
function bindCategoryBudget(trip){
  const form=$('#category-budget-form');
  const currency=()=>value(form,'budgetCurrency');
  let original=null, shown='', convertedDraft=null, draftText='';
  const formatInput=n=>budgetInputText(n,currency());
  const preview=()=>{
    const amount=num(form,'amount'),converted=value(form,'amount')===draftText?convertedDraft:budgetToBase(trip,amount,currency());
    const other=currency()==='TWD'?baseCurrency(trip):'TWD';
    const valueOther=converted===null?null:budgetInCurrency(trip,converted,other);
    $('#budget-conversion').textContent=other===currency()||amount===null?'':Number.isFinite(valueOther)?'約 '+currencyAmount(valueOther,other):'請先設定旅程固定匯率。';
  };
  const load=()=>{
    original=groupedBudgets(trip.categoryBudgets)[value(form,'category')]??null;
    shown=formatInput(budgetInCurrency(trip,original,currency()));
    field(form,'amount').value=shown;
    convertedDraft=original; draftText=shown;
    field(form,'amount').step=budgetInputStep(currency());
    preview();
  };
  let lastCurrency=currency();
  field(form,'category').onchange=()=>{lastCurrency=currency();load();};
  field(form,'budgetCurrency').onchange=()=>{
    const raw=value(form,'amount');
    const amount=raw===draftText?convertedDraft:budgetToBase(trip,num(form,'amount'),lastCurrency);
    if(amount!==null&&!yen(amount)){field(form,'budgetCurrency').value=lastCurrency;setError(form,'請先輸入有效金額。');return;}
    lastCurrency=currency();
    field(form,'amount').value=formatInput(budgetInCurrency(trip,amount,currency()));
    field(form,'amount').step=budgetInputStep(currency());
    shown=formatInput(budgetInCurrency(trip,original,currency()));
    draftText=field(form,'amount').value; convertedDraft=amount;
    budgetViewCurrencies.set(trip.id,currency());
    $('#category-budget-table').innerHTML=categoryBudgetTable(trip,state.records,currency());
    preview();
  };
  field(form,'amount').oninput=preview;
  load();
  form.onsubmit=async e=>{
    e.preventDefault();
    if(pending)return;
    const category=value(form,'category'), amount=value(form,'amount')===draftText?convertedDraft:budgetToBase(trip,num(form,'amount'),currency());
    if(!budgetCategories.includes(category) || (amount!==null && !yen(amount))){setError(form,'請輸入有效預算金額及幣別。');return;}
    pending=true;
    try{
      await commit(state,{categoryBudget:{tripId:trip.id,category,amount}});
      budgetView();
      $('#category-budget-form').closest('details').open=true;
      field($('#category-budget-form'),'category').value=category;
      field($('#category-budget-form'),'category').onchange();
      toast('已儲存分類預算');
    }catch{setError(form,'未能儲存分類預算。');}
    finally{pending=false;}
  };
}
const budgetViewCurrencies=new Map();
function budgetView(){
  const t=state.trip, totals=summary(t,state.records);
  const options=budgetCurrencyOptions(t), selected=budgetViewCurrencies.get(t.id);
  const budgetCurrency=options.includes(selected)?selected:options[0];
  const currency=baseCurrency(t), rate=fixedRate(t)?.value;
  const display=n=>formatMinor(n,currency);
  const line=(name,n,fmt=display)=>`<div class="budget-line"><span>${name}</span><strong>${fmt(n)}</strong></div>`;
  const kinds=['額外換匯','ATM 提款','現金退款','現金補充','現金調整增加','現金調整減少','其他現金移出'];
  const totalBudget=effectiveTripBudget(t), budget=totalBudget.amount;
  const opening=totals.opening;
  const ratio=budget>0?Math.round(totals.spent/budget*100):null;
  app.innerHTML=`<h1>旅程預算</h1><h2>${esc(t.title)}</h2>
    <p class="muted">${rateText(fixedRate(t),baseCurrency(t))}</p>
    <div id="category-budget-table">${categoryBudgetTable(t,state.records,budgetCurrency)}</div>
    ${t.archived?'':categoryBudgetForm(t,budgetCurrency)}
    <section class="card"><div class="row"><h2>累計消費</h2><strong class="amount">${display(totals.spent)}<small>${recordedConversion(state.records,r=>r.total)}</small></strong></div>
    ${budget!=null?line('旅程總預算',budget)+(totalBudget.source==='categories'?'<small class="muted">依已設定的分類預算加總</small>':'')+(rate?'<p class="muted">總預算折合約 '+nt(major(budget,currency)*rate)+'</p>':'')+line(totals.spent>budget?'預算超支':'剩餘預算',Math.abs(budget-totals.spent)):'<p>尚未設定總預算</p>'}
    ${ratio==null?'':`<progress max="100" value="${Math.min(100,ratio)}"></progress> 已使用 ${ratio}%`}
    ${line('現金支出',totals.cash)}${line('非現金支出',totals.nonCash)}${line('信用卡淨支出（扣已入帳退稅）',totals.cardNet)}${line('旅遊淨支出（扣已入帳退稅）',totals.netSpent)}${line('其中雜項支出',totals.misc)}
    ${line('初始現金（'+(opening.source==='budget'?'零用金預算估算':currency)+'）',opening.amount,n=>n===null?'尚未設定':display(n))}
    ${line(opening.source==='budget'?'估計剩餘現金（'+currency+'）':'手上剩餘現金（'+currency+'）',totals.wallet,n=>n===null?'尚未設定':display(n))}
    ${opening.source==='budget'?`<p class="muted">尚未確認實際攜帶現金，暫用零用金預算計算；信用卡與行動支付不扣除現金。</p>${t.archived?'':button('確認初始現金 '+display(opening.amount),'confirm-opening:'+esc(t.id))}`:''}
    ${state.records.some(r=>r.payment==='現金'&&recordCurrency(r)!==currency)?'<p class="muted">現金清點只核對旅程預設幣別，其他幣別現金仍計入總支出。</p>':''}${line('預估可退稅（日圓）',totals.estimate,money)}${line('已收到退稅（日圓）',totals.received,money)}
    ${t.archived?'':button('編輯預算與初始現金','trip-budget-edit:'+esc(t.id))}</section>
    ${t.archived?'':`<form class="card grid" id="count-form"><h2 class="full">每日現金核對</h2>
    ${label('核對日期',input('date',dateNow(),'type="date" required'))}${label('實際清點（'+currency+'）',input('count','',amountInput+' required'))}
    <output id="count-result" class="full"></output><button class="primary full" type="submit">確認核對</button></form>
    <details class="card" id="movement"><summary>新增現金異動</summary><form class="grid" id="flow-form">
    ${label('異動項目',select('kind',kinds))}${label('日期',input('date',dateNow(),'type="date" required'))}${label('金額（'+currency+'）',input('amount','',amountInput+' required'))}
    <button type="submit">儲存異動</button></form></details>`}
    <details class="card"><summary>現金異動與清點紀錄</summary>${state.records.some(r=>r.status==='已退稅'&&r.method==='現金'&&!r.receivedDate)?'<p>舊版現金退稅尚無入帳日，暫按消費日計入；可在退稅明細補登。</p>':''}${(t.movements??[]).slice().reverse().map(m=>`<p>${esc(m.date)} · ${esc(m.kind)}　${display(m.amount)}</p>`).join('')}${(t.checks??[]).slice().reverse().map(c=>`<p>${esc(c.date)} · 清點 ${display(c.amount)} · 補記 ${display(c.diff)}</p>`).join('')}</details>`;
  if(t.archived)return;
  bindCategoryBudget(t);
  const f=$('#count-form'), flow=$('#flow-form');
  function preview(){
    const counted=minorAmount(f,'count',currency),day=value(f,'date'),wallet=summary(t,state.records,day).wallet;
    if(t.opening==null){
      $('#count-result').textContent='請先確認實際初始現金，再進行每日現金核對。';
      f.querySelector('button').disabled=true;
      return;
    }
    const diff=wallet-counted;
    $('#count-result').textContent='帳面 '+display(wallet)+(counted===null?'':diff>0?' · 今日有 '+display(diff)+' 未記錄現金支出，是否列入雜項支出？':diff<0?' · 多出 '+display(-diff)+'，請確認退款、補充現金或記帳錯誤。':' · 清點相符');
    f.querySelector('button').disabled=!yen(counted)||diff<0;
    if(counted!==null&&diff<0){$('#movement').open=true;field(flow,'date').value=day;field(flow,'kind').value='現金調整增加';field(flow,'amount').value=major(-diff,currency);}
  }
  f.oninput=preview;preview();
  async function submit(e){
    e.preventDefault();if(pending)return;pending=true;
    try{
      const count=e.target===f,form=e.target,amount=minorAmount(form,count?'count':'amount',currency);
      if(count && t.opening==null){toast('請先確認實際初始現金。');return;}
      if(!yen(amount) || (!count&&!amount)){toast('請輸入符合幣別的小數位數及有效金額。');return;}
      await updateCash(database,t.id,value(form,'date'),amount,count?'清點':value(form,'kind'),fixedRate(t));
      state=await readState();budgetView();toast('已儲存');
    }catch{toast('未能儲存，請確認匯率與旅程狀態。');}finally{pending=false;}
  }
  f.onsubmit=flow.onsubmit=submit;
}
function fitKeyboard(){
  const viewport=window.visualViewport;
  if(viewport)document.documentElement.style.setProperty('--keyboard',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
}
window.visualViewport?.addEventListener('resize',fitKeyboard);
window.visualViewport?.addEventListener('scroll',fitKeyboard);

