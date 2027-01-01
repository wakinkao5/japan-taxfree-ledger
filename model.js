export const categories = ['機票','住宿','交通','餐飲','購物','景點門票','旅遊保險','網路通訊','其他'];
export const entryCategories = ['機票','住宿','網路通訊','零用金'];
export const budgetCategories = [...entryCategories,'信用卡'];
const entryCategory = category => ['機票','住宿','網路通訊'].includes(category)?category:'零用金';
const budgetCategory = category => category==='信用卡'?category:entryCategory(category);
export const entryCategoryOf = record => entryCategory(categoryOf(record));
// Fixed travel expenses remain in their own category regardless of payment method.
export const budgetCategoryOf = record => {
  const category=entryCategoryOf(record);
  return category==='零用金' && record.payment!=='現金'?'信用卡':category;
};
export const canRequestEntryRefund = (category,japanese,food=false) => japanese && category==='零用金' && !food;
// Preserve existing category budgets, combining older detailed entries into the current budget groups.
export function groupedBudgets(budgets={}){
  const grouped={};
  for(const [category,amount] of Object.entries(budgets)){
    const group=budgetCategory(category);
    grouped[group]=(grouped[group]??0)+amount;
  }
  return grouped;
}
export function effectiveTripBudget(trip){
  const budgets=groupedBudgets(trip.categoryBudgets);
  return Object.keys(budgets).length?{amount:sum(Object.values(budgets)),source:'categories'}:
    {amount:trip.budget??null,source:trip.budget==null?'unset':'manual'};
}
export function effectiveOpening(trip){
  if(trip.opening!=null)return {amount:trip.opening,source:'manual'};
  const pocket=groupedBudgets(trip.categoryBudgets)['零用金'];
  return pocket==null?{amount:null,source:'unset'}:{amount:pocket,source:'budget'};
}
export function budgetActuals(records){
  const grouped=Object.fromEntries(budgetCategories.map(category=>[category,0]));
  for(const record of records)grouped[budgetCategoryOf(record)]+=baseAmount(record);
  return grouped;
}
// Only when the user changes a group, replace that group's old budget entries.
export function updatedBudgetGroup(budgets,category,amount){
  if(!budgetCategories.includes(category) || (amount!==null && !yen(amount)))throw Error('Invalid budget group');
  const next=Object.fromEntries(Object.entries(budgets??{}).filter(([key])=>budgetCategory(key)!==category));
  if(amount!==null)next[category]=amount;
  return next;
}
export function expenseSubtotal(trip,records){
  let total=0,twd=0,complete=true;
  for(const record of records){
    const base=baseAmount(record);
    total+=base;
    if(recordCurrency(record)==='TWD')twd+=record.total;
    else if(rateOK(record.rate?.value))twd+=record.total/moneyUnits(recordCurrency(record))*record.rate.value;
    else if(baseCurrency(trip)==='TWD')twd+=base;
    else if(rateOK(trip.fixedRate))twd+=base/moneyUnits(baseCurrency(trip))*trip.fixedRate;
    else if(base!==0)complete=false;
  }
  return {total,twd:complete?twd:null};
}
// Budget storage remains in trip base minor units; input/display may use TWD.
export function budgetCurrencyOptions(trip){
  const base=baseCurrency(trip);
  return base!=='TWD' && rateOK(trip.fixedRate)?['TWD',base]:[base];
}
export function budgetInCurrency(trip,amount,currency){
  if(amount==null)return null;
  if(currency===baseCurrency(trip))return amount/moneyUnits(currency);
  if(currency==='TWD' && rateOK(trip.fixedRate))return amount/moneyUnits(baseCurrency(trip))*trip.fixedRate;
  return NaN;
}
export function budgetToBase(trip,amount,currency){
  if(amount==null)return null;
  if(!Number.isFinite(amount)||amount<0)return NaN;
  const base=baseCurrency(trip);
  if(currency===base){
    const units=amount*moneyUnits(base);
    return Math.abs(units-Math.round(units))<1e-5?Math.round(units):NaN;
  }
  return currency==='TWD' && rateOK(trip.fixedRate)?Math.round(amount/trip.fixedRate*moneyUnits(base)):NaN;
}
// Refunds are counted once, only when actually received. Preserve original receipt rates.
export function refundSettlement(trip,records,date='9999-12-31'){
  const received=records.filter(r=>r.status==='已退稅' && yen(r.actual) && (r.receivedDate||r.date)<=date);
  const totals=items=>expenseSubtotal(trip,items.map(r=>({...r,total:r.actual})));
  const cash=totals(received.filter(r=>r.method==='現金'));
  const card=totals(received.filter(r=>r.method==='信用卡'));
  const unknown=totals(received.filter(r=>!methods.includes(r.method)));
  const all=totals(received);
  const gross=expenseSubtotal(trip,records.filter(r=>r.date<=date));
  return {gross,cash,card,unknown,all,net:{total:gross.total-all.total,twd:gross.twd===null||all.twd===null?null:gross.twd-all.twd}};
}
const oldCategories = ['藥妝','服飾'];
export const categoryOf = r => r.food && r.taxRequested===undefined ? '餐飲' : oldCategories.includes(r.category) ? '購物' : r.category;
export const refundRequested = r => japanPurchase(r) && (r.taxRequested ?? (!r.food && r.status!==statuses[3]));
export const currencies = ['JPY','TWD','USD','EUR','KRW','HKD','CNY'];
export const baseCurrency = trip => trip.baseCurrency??'JPY';
export const recordCurrency = record => record.entryCurrency??'JPY';
export const japanPurchase = record => recordCurrency(record)==='JPY' && record.japanPurchase!==false;
export const moneyUnits = currency => ['USD','EUR','HKD','CNY'].includes(currency)?100:1;
export const baseAmount = (record, amount=record.total) => Math.round(amount*(record.baseFx??1));
export function conversion(trip) {
  const currency=trip.currency??'JPY';
  return currency===baseCurrency(trip)?1:currency==='TWD'?trip.fixedRate:trip.foreignRate;
}
// Snapshot a project rate for each newly saved receipt. Existing receipt rates are never recalculated.
export function projectEntryRates(trip,currency,old,time=new Date().toISOString()){
  if(old && currency===recordCurrency(old))return {rate:old.rate??null,baseFx:old.baseFx};
  const base=baseCurrency(trip), baseRate=base==='TWD'?1:trip.fixedRate;
  const settlement=trip.currency??'JPY';
  const settlementFx=currency===settlement && currency!==base && currency!=='TWD' &&
    Number.isFinite(trip.foreignRate) && trip.foreignRate>0?trip.foreignRate:null;
  let value=currency==='TWD'?1:currency===base?baseRate:
    settlementFx && rateOK(baseRate)?baseRate/settlementFx:trip.currencyRates?.[currency];
  if(!rateOK(value))value=null;
  const rate=value===null?null:{value,time,source:'旅程固定匯率'};
  const baseFx=currency===base?undefined:settlementFx?moneyUnits(base)/(settlementFx*moneyUnits(currency)):
    rate && rateOK(baseRate)?value/baseRate*moneyUnits(base)/moneyUnits(currency):undefined;
  return {rate,baseFx};
}
export function settlementRate(trip,record) {
  const currency=trip.currency??'JPY';
  if(currency===recordCurrency(record))return 1/moneyUnits(currency);
  const fx=conversion(trip);
  return fx>0?(record.baseFx??1)*fx/moneyUnits(baseCurrency(trip)):NaN;
}
export function roundShare(amount,hundreds=false,minorUnits=1){
  const step=hundreds?100:1/minorUnits;
  const units=amount/step;
  const boundary=hundreds?Math.round(units):Math.round(units*2)/2;
  const stable=Math.abs(units-boundary)<=Number.EPSILON*Math.max(1,Math.abs(units))*4?boundary:units;
  return hundreds?Math.ceil(stable)*100:Math.round(stable)/minorUnits;
}

// Refund methods remain unchanged; purchase payment methods additionally support mobile wallets.
export const methods = ['現金','信用卡'];
export const paymentMethods = [...methods,'行動支付'];
export const statuses = ['待確認','預計退稅','已退稅','不適用'];
export const modes = ['不分攤','指定成員均分','自訂金額','全員均分'];
export const initial = () => ({
  names:[],
  stores:[['無印良品','購物'],['Global Work','購物'],['UNIQLO','購物'],['唐吉訶德','購物'],['BicCamera','購物'],['鶴羽','購物'],['多慶屋','購物']].map(([name, category], i) => ({
    name, category, method:i===3?'信用卡':'', agency:i===3?'PPIH（唐吉訶德）':'', fee:i===3?0:null, basis:'tax'
  })),
  agencies:[{name:'PPIH（唐吉訶德）', method:'信用卡', fee:0, basis:'tax'}],
  records:[], rate:null
});
export const yen = n => Number.isSafeInteger(n) && n>=0 && n<=100000000;
// Amounts are stored in minor currency units; tax rounding is to the nearest unit.
export function calculateEntryAmounts(input, netValue, totalValue, receiptTax, japanese, taxRate=10, manualTax=false) {
  const auto = japanese && input!=='tax' && !manualTax;
  const rate = [0,8,10].includes(taxRate)?taxRate:10;
  if(input==='total'){
    const total=totalValue??0;
    const tax=auto?Math.round(total*rate/(100+rate)):receiptTax??0;
    return {input,net:total-tax,tax,total};
  }
  const net=netValue??0;
  const tax=auto?Math.round(net*rate/100):receiptTax??0;
  return {input,net,tax,total:net+tax};
}
export function entryTaxDefaults(record,japanese) {
  const rate=[0,8,10].includes(record?.taxRate)?record.taxRate:10;
  if(!record || !japanese || record.input==='tax')return {rate,manual:false};
  const matches = r => calculateEntryAmounts(record.input,record.net,record.total,null,true,r,false).tax===record.tax;
  // Old receipts have no tax settings; retain their exact recorded tax on editing.
  if(record.taxRate===undefined && !record.taxManual && !matches(10)){
    if(matches(8))return {rate:8,manual:false};
    if(matches(0))return {rate:0,manual:false};
  }
  return {rate,manual:record.taxManual===true || !matches(rate)};
}
export const rateOK = n => Number.isFinite(n) && n>0 && n<=100;
export const feeOK = n => n===null || (Number.isFinite(n) && n>=0 && n<=100);
export const sum = a => a.reduce((x,y)=>x+y,0);
export function even(total, selected) {
  const count = selected.filter(Boolean).length;
  if (!count) return selected.map(()=>0);
  let extra = total % count;
  return selected.map(on => on ? Math.floor(total/count) + (extra-- > 0 ? 1 : 0) : 0);
}
export function refundShares(amount, original) {
  const total = sum(original);
  const divisor = BigInt(total);
  const scaled = original.map(n=>BigInt(n)*BigInt(amount));
  const parts = scaled.map(n=>Number(n/divisor));
  const order = original.map((_,i)=>i).sort((a,b)=>Number(scaled[b]%divisor-scaled[a]%divisor) || a-b);
  order.slice(0,amount-sum(parts)).forEach(i=>parts[i]++);
  return parts;
}
export function settlement(records, count, rate=1, minorUnits=1) {
  const zeros=()=>Array(count).fill(0);
  const balances=zeros(),paid=zeros(),due=zeros(),advances=zeros(),transfers=[];
  const toRate=typeof rate==='function'?rate:()=>rate;
  for(const record of records){
    const fx=toRate(record);
    const refund=record.include && record.status===statuses[2]?record.actual:0;
    const parts=settlementParts(record,fx,minorUnits);
    const refunded=Math.round(refund*fx*minorUnits);
    const own=(parts[record.payer]?.original??0)*minorUnits;
    for(let i=0;i<count;i++){
      const part=parts[i];
      if(i===record.payer){
        paid[i]+=Math.round(record.total*fx*minorUnits);
        advances[i]+=Math.round((record.total-(record.shares[i]??0))*fx*minorUnits);
        balances[i]+=sum(parts.filter((_,index)=>index!==i).map(p=>Math.round(p.amount*minorUnits)));
      }else if(part)balances[i]-=Math.round(part.amount*minorUnits);
      if(i===record.receiver && i!==record.payer){
        paid[i]-=refunded;
        balances[i]-=refunded;
        balances[record.payer]+=refunded;
      }else if(i===record.receiver)paid[i]-=refunded;
      due[i]+=i===record.payer?own:Math.round((part?.amount??0)*minorUnits);
    }
  }
  const net=[...balances];
  balances.forEach((_,from)=>{
    for(let to=0;to<count && balances[from]<0;to++){
      if(balances[to]<=0)continue;
      const amount=Math.min(-balances[from],balances[to]);
      transfers.push({from,to,amount});
      balances[from]+=amount;
      balances[to]-=amount;
    }
  });
  return {paid:paid.map(n=>n/minorUnits),due:due.map(n=>n/minorUnits),advances:advances.map(n=>n/minorUnits),transfers:transfers.map(t=>({...t,amount:t.amount/minorUnits})),net:net.map(n=>n/minorUnits)};
}

export function settlementParts(record,rate,minorUnits=1){
  const refund=record.include && record.status===statuses[2]?record.actual:0;
  const back=refund?refundShares(refund,record.shares):record.shares.map(()=>0);
  return record.shares.map((share,i)=>{
    const participating=record.members?.[i] && record.splitCount;
    const raw=participating?(record.total-refund)/record.splitCount:(share-back[i]);
    const original=raw*rate;
    const amount=roundShare(original, Boolean(record.roundHundred),minorUnits);
    return {original,amount,difference:amount-original};
  });
}
const isText = (v,limit=100) => typeof v==='string' && v.length<=limit;
const nameOK = s => isText(s) && s.trim().length>0;
const timeOK = s => isText(s) && Number.isFinite(Date.parse(s));
const rateData = r => r && rateOK(r.value) && timeOK(r.time) && ['手動','ExchangeRate-API','實際換匯','旅程固定匯率'].includes(r.source) && (r.next===undefined || Number.isFinite(r.next));
const choices = (v, options) => v==='' || options.includes(v);
const profile = p => p && nameOK(p.name) && choices(p.method,methods) && feeOK(p.fee) && ['tax','total'].includes(p.basis);
const unique = items => new Set(items).size===items.length;

const isoDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
export function validRecord(r, count) {
  const person=n=>Number.isInteger(n) && n>=0 && n<count;
  if (!r || !nameOK(r.id) || !isoDate(r.date) || !isText(r.store) || !isText(r.branch) || !isText(r.note,500) || ![...categories,...oldCategories,'零用金'].includes(r.category) || !paymentMethods.includes(r.payment) || typeof r.food!=='boolean') return false;
  if (![r.total,r.net,r.tax].every(yen) || !r.total || r.net+r.tax!==r.total || !['auto','tax','total'].includes(r.input) || (r.rate!=null && !rateData(r.rate))) return false;
  if (!(r.photo===null || (typeof r.photo==='string' && r.photo.length<=2500000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(r.photo)))) return false;
  if(r.posted!=null && !yen(r.posted) || r.postedDate && !isoDate(r.postedDate) || r.receivedDate && !isoDate(r.receivedDate))return false;
  if(r.taxRequested!==undefined && typeof r.taxRequested!=='boolean')return false;
  if(r.taxRate!==undefined && ![0,8,10].includes(r.taxRate))return false;
  if(r.taxManual!==undefined && typeof r.taxManual!=='boolean')return false;
  if(r.roundHundred!==undefined && typeof r.roundHundred!=='boolean')return false;
  if(r.splitCount!==undefined && (!Number.isSafeInteger(r.splitCount) || r.splitCount<2 || r.splitCount!==r.members?.filter(Boolean).length))return false;
  if(r.entryCurrency!==undefined && !currencies.includes(r.entryCurrency))return false;
  if(r.japanPurchase!==undefined && typeof r.japanPurchase!=='boolean')return false;
  if(r.baseFx!==undefined && (!Number.isFinite(r.baseFx) || r.baseFx<=0 || !Number.isSafeInteger(baseAmount(r))))return false;
  if(!japanPurchase(r) && (r.status!==statuses[3] || r.taxRequested || r.input==='auto'))return false;
  const shared = r.mode !== undefined;
  if (shared) {
    if (!modes.includes(r.mode) || !person(r.payer) || !person(r.receiver) || !Array.isArray(r.shares) || r.shares.length>count || r.shares.length===0 || !r.shares.every(yen) || sum(r.shares)!==(r.mode===modes[0]?0:r.total)) return false;
    if (r.members!==undefined && (!Array.isArray(r.members) || r.members.length!==r.shares.length || !r.members.every(n=>typeof n==='boolean') || ([modes[1],modes[3]].includes(r.mode) && even(r.total,r.members).some((n,i)=>n!==r.shares[i])))) return false;
  } else if (['payer','receiver','shares','members','include'].some(k=>k in r)) return false;
  return statuses.includes(r.status) && (!r.food || r.status===statuses[3] || r.taxRequested===false) && choices(r.method,methods) && isText(r.agency) && feeOK(r.fee) && ['tax','total'].includes(r.basis) &&
    (r.status===statuses[2]?yen(r.actual) && r.actual<=r.tax:r.actual===null) &&
    (!shared || (typeof r.include==='boolean' && (!r.include || (r.mode!==modes[0] && r.status===statuses[2]))));
}
export function validState(s) {
  return s && Array.isArray(s.records) && s.records.every(r=>validRecord(r,s.names.length)) && unique(s.records.map(r=>r.id)) &&
    Array.isArray(s.names) && s.names.every(nameOK) &&
    Array.isArray(s.stores) && s.stores.every(p=>profile(p) && [...categories,...oldCategories,'零用金'].includes(p.category)) && unique(s.stores.map(p=>p.name)) &&
    Array.isArray(s.agencies) && s.agencies.every(profile) && unique(s.agencies.map(p=>p.name)) &&
    (s.rate===null || rateData(s.rate));
}
export function legacyTrip(data) {
  const names=data.names?.length?data.names:Array.from({length:4},(_,i)=>'旅伴 '+(i+1));
  const dates=data.records.map(r=>r.date).sort();
  return {id:'legacy',title:'既有旅程',start:dates[0]??'',end:dates.at(-1)??'',split:true,archived:false,names,retired:names.map(()=>false)};
}
export function validTrip(t) {
  return t && nameOK(t.id) && nameOK(t.title) && [t.start,t.end].every(d=>d==='' || isoDate(d)) &&
    (t.lock===undefined || validTripLock(t.lock)) && typeof t.split==='boolean' && typeof t.archived==='boolean' &&
    (t.currency===undefined || currencies.includes(t.currency)) && currencies.includes(baseCurrency(t)) &&
    (t.fixedRate==null||rateOK(t.fixedRate)) && (t.foreignRate==null||(Number.isFinite(t.foreignRate)&&t.foreignRate>0&&t.foreignRate<=1000000)) &&
    (t.currencyRates===undefined || (t.currencyRates && typeof t.currencyRates==='object' && !Array.isArray(t.currencyRates) &&
      Object.entries(t.currencyRates).every(([currency,rate])=>currencies.includes(currency)&&currency!=='TWD'&&rateOK(rate)))) &&
    (t.categoryBudgets===undefined || Object.entries(t.categoryBudgets).every(([category,amount])=>[...categories,'零用金','信用卡'].includes(category)&&yen(amount))) &&
    [t.budget,t.opening].every(v=>v==null||yen(v)) && (t.cashRate==null||rateOK(t.cashRate)) &&
    (t.memberIds===undefined||(Array.isArray(t.memberIds)&&t.memberIds.length===t.names.length&&t.memberIds.every(nameOK)&&unique(t.memberIds))) &&
    (t.movements===undefined||(Array.isArray(t.movements)&&t.movements.every(m=>m&&nameOK(m.id)&&isoDate(m.date)&&yen(Math.abs(m.amount))&&nameOK(m.kind)))) &&
    (t.checks===undefined||(Array.isArray(t.checks)&&t.checks.every(c=>c&&isoDate(c.date)&&yen(c.amount)&&yen(c.diff)))) &&
    Array.isArray(t.names) && t.names.every(nameOK) && Array.isArray(t.retired) && t.names.length===t.retired.length &&
    t.retired.every(n=>typeof n==='boolean') && (!t.split || t.retired.filter(v=>!v).length>=1);
}
export function validBook(book) {
  return book && Array.isArray(book.trips) && book.trips.every(validTrip) && unique(book.trips.map(t=>t.id)) &&
    (book.trips.length ? book.trips.some(t=>t.id===book.active) : book.active===null) &&
    Array.isArray(book.records) && unique(book.records.map(r=>r.id)) &&
    book.records.every(r=>{const trip=book.trips.find(t=>t.id===r.tripId);return trip && validRecord(r,trip.names.length) &&
      (recordCurrency(r)===baseCurrency(trip)?(r.baseFx??1)===1:r.baseFx!==undefined);}) &&
    validState({...book,names:[],records:[]});
}
export function threshold(record, records) {
  if (!refundRequested(record) || record.food || record.date<'2026-11-01') return null;
  const group = record.store.trim() && record.branch.trim()
    ? records.filter(r=>r.date===record.date && r.store===record.store && r.branch===record.branch && refundRequested(r) && !r.food && r.status!==statuses[3])
    : [record];
  return sum(group.map(r=>r.net));
}
export function feeAmount(r, fee=r.fee, basis=r.basis) {
  return fee===null ? null : Math.round((basis==='tax'?r.tax:r.total)*fee/100);
}

export function travelerCount(trip) {
  return trip?.split ? Math.max(1,trip.retired.filter(retired=>!retired).length) : 1;
}

export function validTripLock(lock) {
  return Boolean(lock && [lock.pin,lock.recovery].every(digest=>typeof digest==='string' && /^[a-f0-9]{64}$/.test(digest)));
}

