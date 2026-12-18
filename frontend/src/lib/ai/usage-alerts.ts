export type UsageAlertLevel = 'normal' | 'warning' | 'exceeded';
export interface UsageAlert { level: UsageAlertLevel; estimated: number; limit: number; partial: boolean }
export interface UsageAlertNotice extends UsageAlert { tenantId: string }
export function usageAlert(estimated:number, limit:number, priced:number, requests:number): UsageAlert | null {
 if(!Number.isFinite(limit)||limit<=0||!Number.isFinite(estimated)||estimated<0||requests<=0||priced<=0)return null;
 return {level:estimated>=limit?'exceeded':estimated>=limit*.8?'warning':'normal',estimated,limit,partial:priced<requests};
}
