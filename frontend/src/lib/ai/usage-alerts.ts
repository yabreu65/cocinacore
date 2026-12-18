export function usageAlert(estimated:number, limit:number, priced:number, requests:number){
 if(!Number.isFinite(limit)||limit<=0||!Number.isFinite(estimated)||estimated<0||requests<=0||priced<=0)return null;
 return {level:estimated>=limit?'exceeded':estimated>=limit*.8?'warning':'normal',estimated,limit,partial:priced<requests};
}
