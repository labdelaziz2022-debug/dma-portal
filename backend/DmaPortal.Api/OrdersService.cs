using System.Globalization;
using System.Text;
namespace DmaPortal.Api;
public sealed class OrdersService(SqlDatabase database, IWebHostEnvironment environment)
{
    public static readonly Dictionary<string, string> SortColumns = new(StringComparer.Ordinal) {
        ["orderId"]="orderId", ["orderTime"]="orderTime", ["security"]="bloombergCode", ["bloombergCode"]="bloombergCode",
        ["market"]="marketId", ["side"]="orderType", ["quantity"]="quantity", ["executedQuantity"]="executedQuantity",
        ["price"]="price", ["account"]="account", ["broker"]="b2bBroker", ["localBroker"]="localBrokerCode", ["status"]="orderStatus" };
    public static string SortSql(string key, string direction) {
        var column=SortColumns.TryGetValue(key,out var selected)?selected:"orderId";
        var sortDirection=direction=="asc"?"ASC":"DESC";
        return column=="orderId"?$"o.OrderID {sortDirection}":$"[{column}] {sortDirection}, o.OrderID DESC";
    }
    public static (DateTimeOffset From, DateTimeOffset To, string Source) Range(IQueryCollection query)
    {
        var source = Get(query,"source","today");
        if (source is not ("today" or "historical")) throw new ApiException(400,"Invalid orders source.");
        var from = DateTimeOffset.UtcNow.Date; var to = from.AddDays(1);
        DateTimeOffset parse(string value) => DateTimeOffset.TryParse(value,CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out var parsed) ? parsed.ToUniversalTime() : throw new ApiException(400,"Invalid UTC date range.");
        var start = query.ContainsKey("fromUtc") ? parse(query["fromUtc"].ToString()) : new DateTimeOffset(from,TimeSpan.Zero);
        var end = query.ContainsKey("toUtc") ? parse(query["toUtc"].ToString()) : new DateTimeOffset(to,TimeSpan.Zero);
        if (end<=start || end-start>TimeSpan.FromDays(7)) throw new ApiException(400,"Interactive order range must be positive and cannot exceed seven days.");
        return (start,end,source);
    }
    public static string Get(IQueryCollection q,string key,string fallback="") => q.TryGetValue(key,out var value) ? value.ToString() : fallback;
    public async Task<object> Page(IQueryCollection query, PortalUser user, CancellationToken ct)
    {
        var page = Number(query,"page",1,1,1_000_000); var size = Number(query,"pageSize",25,1,100);
        var rows = await Find(query,user,size,(page-1)*size,ct);
        var first = rows.FirstOrDefault();
        if(first is null && page>1)first=(await Find(query,user,1,0,ct)).FirstOrDefault();
        long total = Convert.ToInt64(first?.GetValueOrDefault("totalCount") ?? 0);
        var summary = new {
            matchingOrders=total, orderedQuantity=Convert.ToInt64(first?.GetValueOrDefault("totalOrderedQuantity")??0),
            executedQuantity=Convert.ToInt64(first?.GetValueOrDefault("totalExecutedQuantity")??0), executionCount=Convert.ToInt64(first?.GetValueOrDefault("totalExecutionCount")??0),
            completedOrders=Convert.ToInt64(first?.GetValueOrDefault("totalCompletedOrders")??0) };
        foreach(var row in rows) Normalize(row);
        return new { data=rows,lastUpdatedUtc=DateTimeOffset.UtcNow,nextCursor=(string?)null,hasMore=(page-1)*size+rows.Count<total,totalCount=total,appliedScope=user.Scope,warnings=Array.Empty<string>(),summary };
    }
    public async Task<string> Export(IQueryCollection query, PortalUser user, CancellationToken ct)
    {
        var rows=await Find(query,user,5000,0,ct);foreach(var row in rows) Normalize(row);
        string[] keys=["orderId","orderTime","b2bBroker","market","bloombergCode","orderType","account","quantity","executedQuantity","price","orderStatus","rejectReason"];
        if(query.ContainsKey("columns")) {
            var allowed=new HashSet<string>(new[]{"orderId","marketId","securityId","orderType","hubName","b2bBroker","localBrokerCode","account","clientName","internationalBrokerName","adviserName","market","stock","quantity","price","executedQuantity","executionCount","orderStatus","fixStatus","orderExpiryTerm","expiryDate","executionTerm","orderTime","bloombergCode","reutersId","sedol","isin","exchangeSymbol","rejectReason"},StringComparer.Ordinal);
            var selected=Get(query,"columns").Split(',');
            if(selected.Length==0 || selected.Distinct().Count()!=selected.Length || selected.Any(key=>!allowed.Contains(key)))throw new ApiException(400,"Choose valid export columns.");
            keys=selected;
        }
        string cell(object? value) { var text=Convert.ToString(value,CultureInfo.InvariantCulture)??"";if(text.Length>0 && "=+-@\t\r".Contains(text[0]))text="'"+text;return "\""+text.Replace("\"","\"\"")+"\""; }
        return string.Join(",",keys)+"\r\n"+string.Join("\r\n",rows.Select(row=>string.Join(",",keys.Select(k=>cell(row.GetValueOrDefault(k))))));
    }
    public async Task<List<Dictionary<string,object?>>> Find(IQueryCollection q,PortalUser user,int limit,int offset,CancellationToken ct)
    {
        var range=Range(q);
        if(!database.Enabled) return Demo(q,user,limit,offset,range);
        var parameters=new Dictionary<string,object?> { ["FromUtc"]=range.From,["ToUtc"]=range.To,["FetchLimit"]=limit,["Offset"]=offset,["ShowClientNames"]=user.CanRevealNin?1:0 };
        var predicates=new List<string> { "o.OrderDateTime>=@FromUtc", "o.OrderDateTime<@ToUtc" };
        if(!user.Desks.Contains("saudi")) predicates.Add("s.MarketID<>14");
        string bind(object value) { var name="Filter"+parameters.Count;parameters[name]=value;return "@"+name; }
        foreach(var (key,col) in new Dictionary<string,string>{["hubId"]="b.B2BHubID",["b2bBrokerId"]="o.B2BBrokerID",["orderStatusId"]="o.OrderStatusID",["marketId"]="s.MarketID",["orderSideId"]="o.OrderSideID",["securityId"]="o.SecurityID"}) {
            if(!q.ContainsKey(key)||Get(q,key)=="")continue;
            if(!int.TryParse(Get(q,key),out var id)||id<0)throw new ApiException(400,"Invalid "+key);
            var modeKey=key=="marketId"?"marketMode":key=="orderSideId"?"orderSideMode":"";
            predicates.Add(col+(Get(q,modeKey)=="exclude"?"<>":"=")+bind(id));
        }
        foreach(var (key,col) in new Dictionary<string,string>{["orderId"]="CONVERT(varchar(30),o.OrderID)",["account"]="o.RequestAccountCode",["securitySearch"]="codes.bloombergCode",["b2bBrokerSearch"]="b.Code",["localBrokerSearch"]="localBroker.Code",["fixStatusSearch"]="f.NameE",["rejectionReasonSearch"]="o.RejectReason"}) {
            var value=Get(q,key);if(value=="")continue;if(value.Length>2000)throw new ApiException(400,"Filter too long.");
            var mode=Get(q,key+"Mode","contains");if(mode is not ("contains" or "in" or "exclude"))throw new ApiException(400,"Invalid text filter mode.");
            var values=(mode=="contains"?new[]{value}:value.Split(',').Select(v=>v.Trim()).Where(v=>v!="").Take(50).ToArray());
            var ps=values.Select(v=>bind(mode=="in"?v:"%"+v+"%")).ToArray();if(ps.Length==0)continue;
            predicates.Add(mode=="in"?$"{col} IN ({string.Join(',',ps)})":mode=="exclude"?$"({col} IS NULL OR ({string.Join(" AND ",ps.Select(p=>$"{col} NOT LIKE {p}"))}))":$"{(key=="b2bBrokerSearch"?"CONCAT(b.Code,N' ',etBroker.internationalBrokerName,N' ',etBroker.adviserName)":col)} LIKE {ps[0]}");
        }
        foreach(var(key,col) in new Dictionary<string,string>{["quantity"]="o.Quantity",["executedQuantity"]="ISNULL(executions.executedQuantity,0)",["price"]="o.Price"}) {
            var value=Get(q,key);if(value=="")continue;var mode=Get(q,key+"Mode","equals");
            var values=value.Split(',').Take(50).Select(v=>decimal.TryParse(v,CultureInfo.InvariantCulture,out var n)?n:throw new ApiException(400,"Invalid numeric filter.")).ToArray();
            var ps=values.Select(v=>bind(v)).ToArray();predicates.Add(mode switch {"gte"=>$"{col}>={ps[0]}","lte"=>$"{col}<={ps[0]}","in"=>$"{col} IN ({string.Join(',',ps)})","exclude"=>$"{col} NOT IN ({string.Join(',',ps)})","equals"=>$"{col}={ps[0]}",_=>throw new ApiException(400,"Invalid numeric mode.")});
        }
        var completed="(o.Quantity>0 AND ISNULL(executions.executedQuantity,0)>=o.Quantity)";
        if(Get(q,"status") is {Length:>0} status) {
            var p=bind(status);var predicate=status.Equals("Completed",StringComparison.OrdinalIgnoreCase)?$"({completed} OR os.NameE={p})":$"(os.NameE={p} AND NOT {completed})";
            predicates.Add(Get(q,"statusMode")=="exclude"?"NOT "+predicate:predicate);
        }
        var execution=Get(q,"executionState");if(execution!="")predicates.Add(execution switch {"unexecuted"=>"ISNULL(executions.executedQuantity,0)=0","partial"=>"ISNULL(executions.executedQuantity,0)>0 AND ISNULL(executions.executedQuantity,0)<o.Quantity","completed"=>completed,_=>throw new ApiException(400,"Invalid execution state.")});
        if(Get(q,"orderDate") is {Length:>0} date) {
            if(!DateOnly.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var day))throw new ApiException(400,"Invalid order date.");
            var p=bind(day.ToDateTime(TimeOnly.MinValue));predicates.Add(Get(q,"orderDateMode","on") switch {"before"=>$"o.OrderDateTime<{p}","after"=>$"o.OrderDateTime>=DATEADD(day,1,{p})","on"=>$"o.OrderDateTime>={p} AND o.OrderDateTime<DATEADD(day,1,{p})",_=>throw new ApiException(400,"Invalid date mode.")});
        }
        if(Get(q,"search") is {Length:>0} search) {var p=bind("%"+search+"%");predicates.Add("("+string.Join(" OR ",new[]{"CONVERT(varchar(30),o.OrderID)","b.Code","o.RequestAccountCode","codes.bloombergCode","codes.exchangeSymbol","codes.isin","codes.sedol","localBroker.Code","f.NameE","o.RejectReason"}.Select(c=>$"{c} LIKE {p}"))+")");}
        var template=await File.ReadAllTextAsync(Path.Combine(environment.ContentRootPath,"Sql","Orders.sql"),ct);
        var sql=template.Replace("{{REFERENCE_DATABASE}}",database.ReferenceDatabase).Replace("{{ET_DATABASE}}",IdentityDatabase()).Replace("{{PREDICATES}}",string.Join(" AND ",predicates)).Replace("{{SORT}}",SortSql(Get(q,"sortKey",Get(q,"sortBy","orderId")),Get(q,"sortDirection",Get(q,"sortDir","desc"))));
        return await database.Query(range.Source=="historical"?"Archive":"Reporting",sql,parameters,ct);
    }
    public static string IdentityDatabase(){var configured=Environment.GetEnvironmentVariable("SQL_CLIENTS_LOCAL_DATABASE");var name=string.IsNullOrWhiteSpace(configured)?"BS":configured.Trim();if(!System.Text.RegularExpressions.Regex.IsMatch(name,"^[A-Za-z0-9_]+$"))throw new ApiException(503,"Invalid local identity database identifier.");return "["+name+"]";}
    public static int Number(IQueryCollection q,string key,int fallback,int min,int max) => int.TryParse(Get(q,key),out var n)?Math.Clamp(n,min,max):fallback;
    private static void Normalize(Dictionary<string,object?> row) {
        row["orderId"]=Convert.ToString(row["orderId"],CultureInfo.InvariantCulture);
        var marketId=Convert.ToInt32(row.GetValueOrDefault("marketId")??0);row["market"]=Markets.GetValueOrDefault(marketId,marketId.ToString(CultureInfo.InvariantCulture));
        if(row.GetValueOrDefault("clientName") is null)row["clientName"]="";row["stock"]=row.GetValueOrDefault("bloombergCode")??row.GetValueOrDefault("exchangeSymbol")??"";row["ib"]="";
        foreach(var key in row.Keys.Where(k=>k.StartsWith("total",StringComparison.Ordinal)).ToArray())row.Remove(key);
    }
    public static readonly Dictionary<int,string> Markets=new(){[1]="EGX",[2]="GDR",[3]="ADX",[4]="DFM",[7]="KWT",[9]="NASDAQ",[10]="OMAN",[11]="QSE",[14]="KSA",[18]="Nile"};
    private static List<Dictionary<string,object?>> Demo(IQueryCollection q,PortalUser user,int limit,int offset,(DateTimeOffset From,DateTimeOffset To,string Source) range) {
        IEnumerable<Dictionary<string,object?>> rows=Enumerable.Range(1,240).Select(i=>new Dictionary<string,object?> {
            ["orderId"]=i,["marketId"]=1,["market"]="EGX",["securityId"]=1,["orderType"]=i%2==0?"Buy":"Sell",["hubName"]="Demo Hub",["b2bBroker"]="DEMO",["localBrokerCode"]="DEMO",
            ["account"]="DEMO-001",["quantity"]=(i*37)%1000+1,["price"]=10m,["executedQuantity"]=0,["executionCount"]=0,["orderStatus"]="New",["fixStatus"]="New",["orderExpiryTerm"]="Day",["expiryDate"]=null,["executionTerm"]="DMA",["orderTime"]=range.From.AddMinutes(i),["bloombergCode"]="DEMO EY Equity",["reutersId"]=null,["sedol"]=null,["isin"]=null,["exchangeSymbol"]="DEMO",["rejectReason"]=null });
        // Demo fixtures are synthetic. Production uses the parameterized SQL path.
        var key=Get(q,"sortKey",Get(q,"sortBy","orderId"));var column=SortColumns.GetValueOrDefault(key,"orderId");var asc=Get(q,"sortDirection",Get(q,"sortDir","desc"))=="asc";
        if(q.Count>0 && q.Keys.Any(k=> k is not ("source" or "fromUtc" or "toUtc" or "page" or "pageSize" or "sortKey" or "sortDirection" or "sortBy" or "sortDir" or "refresh" or "columns"))) throw new ApiException(400,"Filtered demo Orders use the compatibility server; enable Legacy:Enabled or use SQL Server.");
        var all=(asc?rows.OrderBy(r=>r.GetValueOrDefault(column)):rows.OrderByDescending(r=>r.GetValueOrDefault(column))).ThenByDescending(r=>r["orderId"]).ToArray();
        foreach(var row in all){row["totalCount"]=all.Length;row["totalOrderedQuantity"]=all.Sum(r=>Convert.ToInt64(r["quantity"]));row["totalExecutedQuantity"]=0;row["totalExecutionCount"]=0;row["totalCompletedOrders"]=0;}
        return all.Skip(offset).Take(limit).ToList();
    }
}
