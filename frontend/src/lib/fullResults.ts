// Reuse the authenticated, scoped reporting endpoint for every page.
export async function fullResults<T>(size:number,fetchPage:(page:number)=>Promise<{data:T[];totalCount?:number|null;hasMore?:boolean}>){
  const first=await fetchPage(1);
  const rows=first.data.slice();
  let more=first.hasMore;
  for(let page=2;first.totalCount!=null?page<=Math.ceil(first.totalCount/size):more;page++){
    const next=await fetchPage(page);
    if(!next.data.length)throw new Error('The result changed. Refresh and try again.');
    rows.push(...next.data);
    more=next.hasMore;
  }
  return rows;
}
