using System.Text.Json;
using System.Security.Claims;
namespace DmaPortal.Api;

// Use only route templates, never URLs, credentials, headers or request bodies.
public sealed class PortalActivityLog(string? dataDirectory) {
    private readonly object gate=new();
    private DateOnly cleaned;
    public void Record(string stream,string action,string? actor=null,int? status=null,string? requestId=null,string? category=null,long? elapsedMs=null,string? name=null){
        if(string.IsNullOrWhiteSpace(dataDirectory))return;
        var utc=DateTimeOffset.UtcNow;
        var folder=Path.Combine(dataDirectory,"Logs");
        var line=JsonSerializer.Serialize(new{utc,action,actor,name,status,requestId,category,elapsedMs});
        lock(gate){
            try{
                Directory.CreateDirectory(folder);
                File.AppendAllText(Path.Combine(folder,$"{stream}-{utc:yyyy-MM-dd}.jsonl"),line+Environment.NewLine);
                var today=DateOnly.FromDateTime(utc.UtcDateTime);
                if(today!=cleaned){
                    cleaned=today;
                    foreach(var prefix in new[]{"service","users"})
                        foreach(var path in Directory.EnumerateFiles(folder,prefix+"-????-??-??.jsonl"))
                            if(File.GetLastWriteTimeUtc(path)<utc.UtcDateTime.AddDays(-30))File.Delete(path);
                }
            }catch(Exception e) when(e is IOException or UnauthorizedAccessException){
                Console.Error.WriteLine("Portal activity log unavailable: "+e.GetType().Name);
            }
        }
    }
    public async Task Track(HttpContext context,RequestDelegate next){
        var started=Environment.TickCount64;
        try{await next(context);}
        finally{
            if(context.Request.Path.StartsWithSegments("/api")||context.Request.Path.StartsWithSegments("/health")){
                var action=context.Request.Method+" "+((context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText??"unmatched");
                if(context.Request.Path.StartsWithSegments("/api/screens",out var rest)){
                    var screen=rest.Value?.Split('/').ElementAtOrDefault(1);
                    if(screen is not null&&System.Text.RegularExpressions.Regex.IsMatch(screen,"^[a-z-]{1,50}$"))
                        action=action.Replace("{**path}",screen+"/…");
                }
                var actor=context.Items["signedInId"] as string??context.User.FindFirstValue("sub");
                var name=context.Items["loginName"] as string??context.User.FindFirstValue("name");
                var code=context.RequestAborted.IsCancellationRequested?499:context.Response.StatusCode;
                var category=context.Items["errorCategory"] as string;
                if(!context.Request.Path.StartsWithSegments("/health"))Record("users",action,actor,code,context.TraceIdentifier,category,Environment.TickCount64-started,name);
                if(code>=400)Record("service",action,actor,code,context.TraceIdentifier,category,Environment.TickCount64-started);
            }
        }
    }
}
