using DmaPortal.Api;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Data.SqlClient;
using System.Security.Claims;
using System.Text.Json.Nodes;
var builder=WebApplication.CreateBuilder(args);
var demo=builder.Configuration.GetValue<bool>("Authentication:DemoEnabled");
var legacy=builder.Configuration.GetValue<bool>("Legacy:Enabled");
if(demo&&!builder.Environment.IsDevelopment())throw new InvalidOperationException("Demo authentication is restricted to Development.");
if(legacy&&(builder.Configuration["Authentication:DemoSecret"]?.Length??0)<32)throw new InvalidOperationException("Compatibility mode requires a shared DemoSecret of at least 32 characters.");
if(!builder.Environment.IsDevelopment()&&string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Portal")))throw new InvalidOperationException("Production requires SQL-backed portal settings.");
if(!demo&&(string.IsNullOrWhiteSpace(builder.Configuration["Authentication:Authority"])||string.IsNullOrWhiteSpace(builder.Configuration["Authentication:Audience"])))throw new InvalidOperationException("Configure company JWT Authority and Audience.");
builder.Services.Configure<FormOptions>(o=>o.MultipartBodyLengthLimit=2*1024*1024);
builder.WebHost.ConfigureKestrel(o=>o.Limits.MaxRequestBodySize=2*1024*1024);
builder.Services.AddSingleton<MarketSchedules>();builder.Services.AddSingleton<MarketReadiness>();builder.Services.AddSingleton<DemoTokens>();builder.Services.AddSingleton<SqlDatabase>();builder.Services.AddSingleton<SettingsStore>();builder.Services.AddSingleton<OrdersService>();builder.Services.AddSingleton<LegacyBridge>();
builder.Services.AddHttpClient("legacy",c=>c.Timeout=TimeSpan.FromSeconds(180));
var auth=builder.Services.AddAuthentication(demo?"Demo":JwtBearerDefaults.AuthenticationScheme);
if(demo)auth.AddScheme<AuthenticationSchemeOptions,DemoAuthentication>("Demo",_=>{});
else auth.AddJwtBearer(o=>{o.Authority=builder.Configuration["Authentication:Authority"];o.Audience=builder.Configuration["Authentication:Audience"];o.RequireHttpsMetadata=true;o.MapInboundClaims=false;o.TokenValidationParameters.RoleClaimType="role";});
builder.Services.AddAuthorization();
builder.Services.AddCors(o=>o.AddDefaultPolicy(p=>p.WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>()??["http://localhost:5173"]).AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("X-Warnings")));
var app=builder.Build();
app.Use(async(context,next)=>{
    context.Response.Headers["X-Content-Type-Options"]="nosniff";context.Response.Headers["X-Frame-Options"]="DENY";
    if(context.Request.Path.StartsWithSegments("/api"))context.Response.Headers.CacheControl="no-store";
    try { await next(); }
    catch(OperationCanceledException) when(context.RequestAborted.IsCancellationRequested) { }
    catch(Exception e) {
        if(context.Response.HasStarted)throw;
        var status=e is ApiException api?api.Status:e is System.Text.Json.JsonException or BadHttpRequestException?400:503;
        if(status>=500)app.Logger.LogError(e,"API request failed: {TraceId}",context.TraceIdentifier);
        context.Response.Clear();context.Response.StatusCode=status;
        await context.Response.WriteAsJsonAsync(new {error=e is ApiException?e.Message:status==400?"Invalid request body.":"Service unavailable. Contact application support.",requestId=context.TraceIdentifier});
    }
});
app.UseCors();app.UseAuthentication();app.UseAuthorization();
app.Use(async(context,next)=>{
    if(context.Request.Path.StartsWithSegments("/api/screens")) {
        if(context.User.Identity?.IsAuthenticated!=true){context.Response.StatusCode=401;await context.Response.WriteAsJsonAsync(new{error="Missing or invalid session token."});return;}
        var user=PortalUser.From(context.User);
        var screen=context.Request.Path.Value!.Split('/').ElementAtOrDefault(3)??"";
        if(screen=="account-codes")screen="codes";
        if(user.Role is not ("admin" or "et_member" or "brokerage_support"))throw new ApiException(403,"Unrecognized portal role.");
        var allowed=user.Role switch {
            "admin"=>true,"et_member"=>screen is not ("access-control" or "codes" or "b2broker"),
            "brokerage_support"=>screen is not ("access-control" or "codes" or "orders"),_=>false};
        // Existing role-matrix updates remain authoritative in compatibility mode.
        // Native Orders are only enabled for administrators during this transition;
        // other roles use legacy routes, retaining their configurable permissions.
        if(!allowed&&!legacy)throw new ApiException(403,"This role does not have access to this screen.");
        if(legacy&&screen=="access-control"&&user.Role!="admin")throw new ApiException(403,"Administrator access required.");
    }
    await next();
});
app.MapGet("/api/health",()=>new {status="ok",service="dma-portal-aspnetcore",timeUtc=DateTimeOffset.UtcNow});
app.MapGet("/health/live",()=>Results.Ok(new{status="ok"}));
app.MapGet("/health/ready",async(SqlDatabase db,LegacyBridge bridge,CancellationToken ct)=>{
    try {
        if(db.Enabled)await db.Query("Reporting","SELECT 1 AS Ready",new Dictionary<string,object?>(),ct);
        if(!string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Portal")))await db.Query("Portal","SELECT TOP (1) UserId FROM portal.UserSettings",new Dictionary<string,object?>(),ct);
        return await bridge.Ready(ct)?Results.Ok(new{status="ready"}):Results.StatusCode(503);
    } catch(Exception e) {app.Logger.LogWarning(e,"Readiness check failed.");return Results.StatusCode(503);}
});
if(demo) {
    app.MapGet("/api/auth/users",()=>new {users=PortalUser.DemoUsers});
    app.MapPost("/api/auth/dev-login",async(HttpContext context,DemoTokens tokens)=>{
        var body=await context.Request.ReadFromJsonAsync<JsonObject>(context.RequestAborted)??throw new ApiException(400,"Login body is required.");
        var id=body["userId"]?.GetValue<string>();var email=body["email"]?.GetValue<string>();
        var user=PortalUser.DemoUsers.FirstOrDefault(u=>u.Id==id||u.Email.Equals(email,StringComparison.OrdinalIgnoreCase))??throw new ApiException(400,"Unknown demo user.");
        return Results.Ok(new{token=tokens.Issue(user.Id),user,appliedScope=user.Scope});
    });
}
app.MapGet("/api/auth/config",()=>new {mode=demo?"demo":"oidc",authority=demo?null:builder.Configuration["Authentication:Authority"],clientId=demo?null:builder.Configuration["Authentication:ClientId"],scopes=builder.Configuration["Authentication:Scopes"]??"openid profile email"});
app.MapGet("/api/auth/me",(ClaimsPrincipal principal)=>{var user=PortalUser.From(principal);return new{user,appliedScope=user.Scope};}).RequireAuthorization();
app.MapGet("/api/screens/market-schedules",async(HttpContext context,MarketSchedules schedules,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User); await bridge.EnsureNativeScreen(user,"overview",context.RequestAborted);
    return Results.Ok(new {data=await schedules.Read(context.RequestAborted),lastUpdatedUtc=DateTimeOffset.UtcNow,canEdit=schedules.CanEdit(user)});
}).RequireAuthorization();
app.MapPut("/api/screens/market-schedules/{marketId:int}",async(int marketId,HttpContext context,MarketSchedules schedules,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User); await bridge.EnsureNativeScreen(user,"overview",context.RequestAborted);
    var update=await context.Request.ReadFromJsonAsync<MarketSchedule>(context.RequestAborted)??throw new ApiException(400,"Schedule body required.");
    return Responses.Envelope(new[]{await schedules.Update(marketId,update,user,context.RequestAborted)},user);
}).RequireAuthorization();
app.MapGet("/api/screens/market-readiness",async(HttpContext context,MarketReadiness readiness,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);await bridge.EnsureNativeScreen(user,"overview",context.RequestAborted);return Responses.Envelope(await readiness.Read(context.RequestAborted),user);
}).RequireAuthorization();
app.MapPut("/api/screens/market-readiness/{marketId:int}",async(int marketId,HttpContext context,MarketReadiness readiness,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);
    await bridge.EnsureNativeScreen(user,"overview",context.RequestAborted);
    var update=await context.Request.ReadFromJsonAsync<MarketStateUpdate>(context.RequestAborted)??throw new ApiException(400,"Readiness body required.");
    return Responses.Envelope(new[]{await readiness.Update(marketId,update,user,context.RequestAborted)},user);
}).RequireAuthorization();
app.MapGet("/api/screens/user-settings",async(HttpContext context,SettingsStore settings)=>{
    var user=PortalUser.From(context.User);return Responses.Envelope(new[]{await settings.Read(user.Id,context.RequestAborted)},user);
}).RequireAuthorization();
app.MapPut("/api/screens/user-settings",async(HttpContext context,SettingsStore settings)=>{
    var user=PortalUser.From(context.User);var patch=await context.Request.ReadFromJsonAsync<JsonObject>(context.RequestAborted)??throw new ApiException(400,"Settings body is required.");
    return Responses.Envelope(new[]{await settings.Update(user.Id,patch,context.RequestAborted)},user);
}).RequireAuthorization();
app.MapGet("/api/screens/orders",async(HttpContext context,OrdersService orders,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);
    if(bridge.Enabled&&(user.Role!="admin"||context.Request.Query.ContainsKey("clientListScope")||!builder.Configuration.GetValue<bool>("Migration:NativeOrders"))) {await bridge.Forward(context);return;}
    await bridge.EnsureNativeScreen(user,"orders",context.RequestAborted);
    await context.Response.WriteAsJsonAsync(await orders.Page(context.Request.Query,user,context.RequestAborted));
}).RequireAuthorization();
app.MapGet("/api/screens/orders/export.csv",async(HttpContext context,OrdersService orders,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);
    if(bridge.Enabled&&(user.Role!="admin"||context.Request.Query.ContainsKey("clientListScope")||!builder.Configuration.GetValue<bool>("Migration:NativeOrders"))) {await bridge.Forward(context);return;}
    await bridge.EnsureNativeScreen(user,"orders",context.RequestAborted);
    context.Response.ContentType="text/csv; charset=utf-8";context.Response.Headers["X-Warnings"]="Export is capped at 5000 rows.";
    await context.Response.WriteAsync(await orders.Export(context.Request.Query,user,context.RequestAborted),context.RequestAborted);
}).RequireAuthorization();
app.MapMethods("/api/screens/{**path}",["GET","POST","PUT","DELETE"],async(HttpContext context,LegacyBridge bridge)=>await bridge.Forward(context)).RequireAuthorization();
app.MapMethods("/api/{**path}",["GET","POST","PUT","DELETE"],()=>Results.NotFound(new{error="API endpoint not found."}));
app.UseDefaultFiles();app.UseStaticFiles();app.MapFallbackToFile("index.html");
app.Run();
public partial class Program;
