export type BrokerAnalysisPeriod='today'|'historical';
/** Reporting calendar is Cairo, matching the portal's business-date presentation. */
export function brokerReportingDay(now=new Date()):string {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part=(type:string)=>parts.find(value=>value.type===type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function brokerPeriodDates(period:BrokerAnalysisPeriod,now=new Date()) {
  const today=brokerReportingDay(now),start=Date.parse(`${today}T00:00:00Z`);
  return period==='today'?{fromDate:today,toDate:today}:{fromDate:new Date(start-7*86400000).toISOString().slice(0,10),toDate:new Date(start-86400000).toISOString().slice(0,10)};
}

/** UTC instants bounding the current Cairo reporting day, including DST transitions. */
export function cairoReportingDayRange(now = new Date()): { fromUtc: string; toUtc: string } {
  const timestamp = now.getTime();
  const day = brokerReportingDay(now);
  const sameDay = (time: number) => brokerReportingDay(new Date(time)) === day;
  const boundary = (start: number, end: number, firstIsInDay: boolean) => {
    while (end - start > 1) {
      const middle = Math.floor((start + end) / 2);
      if (sameDay(middle) === firstIsInDay) start = middle;
      else end = middle;
    }
    return new Date(end).toISOString();
  };
  const span = 27 * 3_600_000;
  return { fromUtc: boundary(timestamp - span, timestamp, false), toUtc: boundary(timestamp, timestamp + span, true) };
}
