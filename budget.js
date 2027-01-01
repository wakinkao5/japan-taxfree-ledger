import {feeAmount,threshold,baseCurrency,recordCurrency,baseAmount,effectiveOpening,refundSettlement} from './model.js?v=3.11';

export function summary(trip,records,date='9999-12-31'){
  let cash=0,walletCash=0,card=0,mobile=0,misc=0,received=0,cashRefund=0,estimate=0,flows=0;
  for(const r of records){
    if(r.tripId!==trip.id)continue;
    if(r.date<=date){
      if(r.payment==='現金'){
        cash+=baseAmount(r);
        if(recordCurrency(r)===baseCurrency(trip))walletCash+=r.total;
      }else if(r.payment==='行動支付')mobile+=baseAmount(r);
      else card+=baseAmount(r);
      if(r.reconciliation)misc+=baseAmount(r);
      if(r.status==='預計退稅' && r.fee!=null && threshold(r,records)>=5000)estimate+=Math.max(0,r.tax-feeAmount(r));
    }
    if(r.status==='已退稅' && (r.receivedDate||r.date)<=date){
      received+=r.actual;
      if(r.method==='現金' && baseCurrency(trip)==='JPY')cashRefund+=r.actual;
    }
  }
  for(const movement of trip.movements||[])if(movement.date<=date)flows+=movement.amount;
  const opening=effectiveOpening(trip);
  const refunds=refundSettlement(trip,records.filter(r=>r.tripId===trip.id),date);
  return {cash,card,mobile,nonCash:card+mobile,misc,spent:cash+card+mobile,received,estimate,opening,
    refunds,cardNet:card-refunds.card.total,netSpent:refunds.net.total,
    wallet:opening.amount===null?null:opening.amount+flows+cashRefund-walletCash};
}

