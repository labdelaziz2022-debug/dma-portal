using DmaPortal.Api;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Data.SqlClient;
using System.Security.Claims;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Hosting.WindowsServices;
using System.Threading.RateLimiting;
var serviceMode=WindowsServiceHelpers.IsWindowsService();
var builder=WebApplication.CreateBuilder(new WebApplicationOptions {
    Args=args, ContentRootPath=serviceMode?AppContext.BaseDirectory:null
});
var windowsConfig=builder.Configuration["WindowsDeployment:ConfigPath"];
if(!string.IsNullOrWhiteSpace(windowsConfig)) {
    if(!Path.IsPathFullyQualified(windowsConfig))throw new InvalidOperationException("Windows deployment config path must be absolute.");
    builder.Configuration.AddJsonFile(windowsConfig, optional:false, reloadOnChange:false);
    WindowsDeployment.Configure(builder);
}
if(serviceMode) {
    if(string.IsNullOrWhiteSpace(windowsConfig))throw new InvalidOperationException("Set WindowsDeployment:ConfigPath for the service.");
    builder.Host.UseWindowsService(options=>options.ServiceName="DmaPortal");
}

if(!NativeJsonState<AccountState>.Configured(builder.Configuration)&&!string.IsNullOrWhiteSpace(builder.Configuration["PORTAL_DATA_DIR"]))builder.Configuration["Portal:StateDirectory"]=Path.Combine(builder.Configuration["PORTAL_DATA_DIR"]!,"native");
var demo=builder.Configuration.GetValue<bool>("Authentication:DemoEnabled");
var ldap=string.Equals(builder.Configuration["Authentication:Mode"],"Ldap",StringComparison.OrdinalIgnoreCase);
var localOnly=string.Equals(builder.Configuration["Authentication:Mode"],"Local",StringComparison.OrdinalIgnoreCase);
var windows=string.Equals(builder.Configuration["Authentication:Mode"],"Windows",StringComparison.OrdinalIgnoreCase);
var legacy=builder.Configuration.GetValue<bool>("Legacy:Enabled");
if(demo&&!builder.Environment.IsDevelopment())throw new InvalidOperationException("Demo authentication is restricted to Development.");
if(legacy&&(builder.Configuration["Authentication:DemoSecret"]?.Length??0)<32)throw new InvalidOperationException("Compatibility mode requires a shared DemoSecret of at least 32 characters.");
if(legacy&&!builder.Environment.IsDevelopment())LegacyBridge.ValidateProductionTarget(builder.Configuration["Legacy:BaseUrl"]);
if(!builder.Environment.IsDevelopment()&&!NativeJsonState<AccountState>.Configured(builder.Configuration)&&string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Portal")))throw new InvalidOperationException("Production requires persistent portal JSON storage or SQL-backed settings.");
if(!demo&&!windows&&!localOnly&&!ldap&&(string.IsNullOrWhiteSpace(builder.Configuration["Authentication:Authority"])||string.IsNullOrWhiteSpace(builder.Configuration["Authentication:Audience"])))throw new InvalidOperationException("Configure company JWT Authority and Audience.");
if(localOnly && (!builder.Environment.IsDevelopment()||demo))throw new InvalidOperationException("Local-only authentication requires Development with demo login disabled.");
if(ldap) {
    if(demo)throw new InvalidOperationException("Disable demo authentication for LDAPS mode.");
    LdapSettings.From(builder.Configuration).Validate();
    var certificateFolder=builder.Configuration["Authentication:Ldap:CertificateFolder"];
    if(!OperatingSystem.IsWindows()&&string.IsNullOrWhiteSpace(certificateFolder))throw new InvalidOperationException("Linux LDAPS requires an explicit trusted AD CA certificate folder.");
    if(!string.IsNullOrWhiteSpace(certificateFolder)){using var trust=LdapCertificateTrust.Load(certificateFolder);}
    var allowed=builder.Configuration.GetSection("Authentication:Windows:AllowedDomains").Get<string[]>()??[];
    if(!allowed.Contains(builder.Configuration["Authentication:Ldap:Domain"],StringComparer.OrdinalIgnoreCase))throw new InvalidOperationException("Add the LDAPS NetBIOS domain to allowed AD domains.");
}
if(windows) {
    if(demo)throw new InvalidOperationException("Disable demo authentication before enabling Windows mode.");
    if(!OperatingSystem.IsWindows())throw new InvalidOperationException("Windows authentication mode requires domain-joined Windows Server and IIS.");
    if((builder.Configuration.GetSection("Authentication:Windows:AllowedDomains").Get<string[]>()??[]).Length==0)throw new InvalidOperationException("Configure allowed AD domain names.");
    builder.Services.Configure<IISServerOptions>(o=>o.AutomaticAuthentication=false);
    builder.Services.Configure<IISOptions>(o=>o.AutomaticAuthentication=false);
}
builder.Services.Configure<FormOptions>(o=>o.MultipartBodyLengthLimit=2*1024*1024);
builder.WebHost.ConfigureKestrel(o=>o.Limits.MaxRequestBodySize=2*1024*1024);
builder.Services.AddSingleton<LdapSignIn>();builder.Services.AddSingleton<PortalAccounts>();builder.Services.AddSingleton<MarketSchedules>();builder.Services.AddSingleton<MarketReadiness>();builder.Services.AddSingleton<DemoTokens>();builder.Services.AddSingleton<SqlDatabase>();builder.Services.AddSingleton<SettingsStore>();builder.Services.AddSingleton<OrdersService>();builder.Services.AddSingleton<LegacyBridge>();
builder.Services.AddHttpClient("legacy",c=>c.Timeout=TimeSpan.FromSeconds(180));
// Reports have their own client so longer searches do not change other routes.
builder.Services.AddHttpClient("legacy-analysis",c=>c.Timeout=TimeSpan.FromSeconds(300));
var auth=builder.Services.AddAuthentication("Portal").AddPolicyScheme("Portal","Portal",o=>o.ForwardDefaultSelector=context=>(ldap||localOnly||windows||context.Request.Headers.Authorization.ToString().StartsWith("Bearer local_",StringComparison.Ordinal))?"Local":demo?"Demo":JwtBearerDefaults.AuthenticationScheme);
auth.AddScheme<AuthenticationSchemeOptions,LocalAuthentication>("Local",_=>{});
if(demo)auth.AddScheme<AuthenticationSchemeOptions,DemoAuthentication>("Demo",_=>{});
else if(!windows&&!localOnly&&!ldap)auth.AddJwtBearer(o=>{o.Authority=builder.Configuration["Authentication:Authority"];o.Audience=builder.Configuration["Authentication:Audience"];o.RequireHttpsMetadata=true;o.MapInboundClaims=false;o.TokenValidationParameters.RoleClaimType="role";
    o.Events=new JwtBearerEvents {OnTokenValidated=async context=>{var accounts=context.HttpContext.RequestServices.GetRequiredService<PortalAccounts>();var user=await accounts.ResolveDirectory(context.Principal!,context.HttpContext.RequestAborted);context.Principal=user.Principal;}};});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(o=>{o.RejectionStatusCode=429;o.AddFixedWindowLimiter("admin-login",p=>{p.PermitLimit=20;p.Window=TimeSpan.FromMinutes(1);p.QueueLimit=0;});o.AddFixedWindowLimiter("ldap-login",p=>{p.PermitLimit=20;p.Window=TimeSpan.FromMinutes(1);p.QueueLimit=0;});});
builder.Services.AddCors(o=>o.AddDefaultPolicy(p=>p.WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>()??["http://localhost:5173"]).AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("X-Warnings")));
var app=builder.Build();
var activity=new PortalActivityLog(builder.Configuration["WindowsDeployment:DataDirectory"]);
activity.Record("service","initializing");
app.Lifetime.ApplicationStarted.Register(()=>activity.Record("service","started"));
app.Lifetime.ApplicationStopped.Register(()=>activity.Record("service","stopped"));
app.Use(activity.Track);
// Read-only desktop preflight: validate settings and portal schema before starting child services.
if(args.Contains("--check-local-setup",StringComparer.Ordinal)) {
    if(!string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Portal"))) {
        var db=app.Services.GetRequiredService<SqlDatabase>();
        foreach(var table in new[]{"UserSettings","AuditLog","MarketReadiness","MarketSchedules","AccountRegistry"})
            await db.Query("Portal",$"SELECT TOP (0) * FROM portal.{table}",new Dictionary<string,object?>(),CancellationToken.None);
    }
    Console.WriteLine("Native setup OK: authentication configuration, CA folder and configured portal schema.");
    await app.DisposeAsync();return;
}
await app.Services.GetRequiredService<PortalAccounts>().Bootstrap(CancellationToken.None);
app.Use(async(context,next)=>{
    ResponseProtection.Apply(context);
    if(!builder.Environment.IsDevelopment()&&context.Request.IsHttps)context.Response.Headers.StrictTransportSecurity="max-age=31536000";
    if(!builder.Environment.IsDevelopment()&&ldap)context.Response.Headers.ContentSecurityPolicy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
    context.Response.OnStarting(()=>{ResponseProtection.Apply(context);return Task.CompletedTask;});
    try { await next(); }
    catch(OperationCanceledException) when(context.RequestAborted.IsCancellationRequested) { }
    catch(Exception e) {
        if(context.Response.HasStarted)throw;
        var status=e is ApiException api?api.Status:e is System.Text.Json.JsonException or BadHttpRequestException?400:503;
        context.Items["errorCategory"]=ResponseProtection.ErrorCategory(e);
        if(status>=500)app.Logger.LogError("API request failed: {Category} {TraceId}",ResponseProtection.ErrorCategory(e),context.TraceIdentifier);
        context.Response.Clear();context.Response.StatusCode=status;
        await context.Response.WriteAsJsonAsync(new {error=e is ApiException?e.Message:status==400?"Invalid request body.":"Service unavailable. Contact application support.",requestId=context.TraceIdentifier});
    }
});
app.UseCors();app.UseRateLimiter();app.UseAuthentication();app.UseAuthorization();
app.Use(async(context,next)=>{
    if(context.Request.Path.StartsWithSegments("/api/screens")) {
        if(context.User.Identity?.IsAuthenticated!=true){context.Response.StatusCode=401;await context.Response.WriteAsJsonAsync(new{error="Missing or invalid session token."});return;}
        var user=PortalUser.From(context.User);
        var screen=context.Request.Path.Value!.Split('/').ElementAtOrDefault(3)??"";
        if(screen=="account-codes")screen="codes";
        if(user.Role is not ("admin" or "et_member" or "brokerage_support"))throw new ApiException(403,"Unrecognized portal role.");
        if(!legacy&&user.Access is {allMarkets:false}&&screen=="orders")throw new ApiException(403,"Scoped orders require the reporting service.");
        var allowed=user.Access?.screens.Contains(screen)??user.Role switch {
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
app.MapGet("/health/ready",async(SqlDatabase db,LegacyBridge bridge,PortalAccounts accounts,CancellationToken ct)=>{
    try {
        if(NativeJsonState<AccountState>.Configured(builder.Configuration)){NativeJsonState<AccountState>.CheckWritable(builder.Configuration);if(!await accounts.Ready(ct))return Results.StatusCode(503);}
        if(db.Enabled)await db.Query("Reporting","SELECT 1 AS Ready",new Dictionary<string,object?>(),ct);
        if(!NativeJsonState<AccountState>.Configured(builder.Configuration)&&!string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("Portal"))){await db.Query("Portal","SELECT TOP (1) UserId FROM portal.UserSettings",new Dictionary<string,object?>(),ct);await db.Query("Portal","SELECT TOP (1) Id FROM portal.AccountRegistry",new Dictionary<string,object?>(),ct);}
        return await bridge.Ready(ct)?Results.Ok(new{status="ready"}):Results.StatusCode(503);
    } catch(Exception e) {app.Logger.LogWarning("Readiness check failed: {Category}",ResponseProtection.ErrorCategory(e));return Results.StatusCode(503);}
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
if(ldap) app.MapPost("/api/auth/ldap-login",async(HttpContext context,LdapSignIn directory)=>{
    LdapSignIn.ValidateTransport(context.Request.IsHttps,context.Request.Headers.Origin.ToString(),$"{context.Request.Scheme}://{context.Request.Host}",context.Request.Headers["X-DMA-Ldap-Login"].ToString());
    var body=await context.Request.ReadFromJsonAsync<LdapLogin>(context.RequestAborted)??throw new ApiException(400,"AD credentials required.");
    var session=await directory.Login(body,context.RequestAborted);return Results.Ok(new{token=session.Token,user=session.User});
}).RequireRateLimiting("ldap-login");
if(windows) app.MapPost("/api/auth/windows-login",async(HttpContext context,PortalAccounts accounts)=>{
    WindowsSignIn.ValidateOrigin(context.Request.Headers.Origin.ToString(),$"{context.Request.Scheme}://{context.Request.Host}",context.Request.Headers["X-DMA-Windows-Login"].ToString());
    var identity=await context.AuthenticateAsync(Microsoft.AspNetCore.Server.IISIntegration.IISDefaults.AuthenticationScheme);
    if(!identity.Succeeded)return Results.Challenge(authenticationSchemes:[Microsoft.AspNetCore.Server.IISIntegration.IISDefaults.AuthenticationScheme]);
    var verified=WindowsSignIn.Read(identity.Principal!,builder.Configuration.GetSection("Authentication:Windows:AllowedDomains").Get<string[]>()??[]);
    var session=await accounts.LoginWindows(verified.Name,verified.Sid,context.RequestAborted);
    return Results.Ok(new{token=session.Token,user=session.User});
});
app.MapPost("/api/auth/logout",async(HttpContext context,PortalAccounts accounts)=>{
    var user=PortalUser.From(context.User);await accounts.Logout(context.Request.Headers.Authorization.ToString()[7..],context.RequestAborted,user.Id);return Results.NoContent();
}).RequireAuthorization();
app.MapPost("/api/auth/portal-login",async(HttpContext context,PortalAccounts accounts,LdapSignIn directory)=>{
    CredentialTransport.Validate(context.Request.IsHttps,builder.Environment.IsDevelopment(),context.Request.Headers.Origin.ToString(),$"{context.Request.Scheme}://{context.Request.Host}",context.Request.Headers["X-DMA-Portal-Login"].ToString());
    var body=await context.Request.ReadFromJsonAsync<AdminLogin>(context.RequestAborted)??throw new ApiException(400,"Credentials required.");
    if(body.Username is null||body.Password is null||body.Username.Length>200||body.Password.Length>256)throw new ApiException(400,"Invalid credentials.");
    body=body with {Username=body.Username.Trim()};
    context.Items["loginName"]=body.Username;
    if(await accounts.IsAdministratorUsername(body.Username,context.RequestAborted)){
        var token=await accounts.Login(body,context.RequestAborted);
        context.Items["signedInId"]=PortalAccounts.SuperAdmin.Id;
        return Results.Ok(new{token,user=PortalAccounts.SuperAdmin});
    }
    if(body.Username.StartsWith("portal:",StringComparison.OrdinalIgnoreCase)||await accounts.HasPortalName(body.Username,context.RequestAborted)){
        var portal=await accounts.LoginPortal(body,context.RequestAborted);
        context.Items["signedInId"]=portal.User.Id;
        return Results.Ok(new{token=portal.Token,user=portal.User});
    }
    if(!ldap)throw new ApiException(400,"Corporate credential sign-in is not configured for this profile. Use company single sign-on or the portal administrator account.");
    LdapSignIn.ValidateTransport(context.Request.IsHttps,context.Request.Headers.Origin,$"{context.Request.Scheme}://{context.Request.Host}","1");
    var result=await directory.Login(new(body.Username,body.Password),context.RequestAborted);context.Items["signedInId"]=result.User.Id;return Results.Ok(new{token=result.Token,user=result.User});
}).RequireRateLimiting("ldap-login");
app.MapPost("/api/auth/admin-login",async(HttpContext context,PortalAccounts accounts)=>{
    CredentialTransport.Validate(context.Request.IsHttps,builder.Environment.IsDevelopment(),context.Request.Headers.Origin.ToString(),$"{context.Request.Scheme}://{context.Request.Host}",context.Request.Headers["X-DMA-Admin-Login"].ToString());
    var body=await context.Request.ReadFromJsonAsync<AdminLogin>(context.RequestAborted)??throw new ApiException(400,"Credentials required.");
    context.Items["loginName"]=body.Username?.Length<=200?body.Username:null;
    return Results.Ok(new{token=await accounts.Login(body,context.RequestAborted),user=PortalAccounts.SuperAdmin});
}).RequireRateLimiting("admin-login");
app.MapPost("/api/auth/admin-logout",async(HttpContext context,PortalAccounts accounts)=>{
    PortalAccounts.RequireSuper(PortalUser.From(context.User));await accounts.Logout(context.Request.Headers.Authorization.ToString()[7..],context.RequestAborted);return Results.NoContent();
}).RequireAuthorization();
app.MapPost("/api/auth/admin-password",async(HttpContext context,PortalAccounts accounts)=>{
    var body=await context.Request.ReadFromJsonAsync<PasswordChange>(context.RequestAborted)??throw new ApiException(400,"Password change required.");
    await accounts.ChangePassword(body,PortalUser.From(context.User),context.RequestAborted);return Results.NoContent();
}).RequireAuthorization();
app.MapGet("/api/admin/desks",async(HttpContext context,PortalAccounts accounts)=>Results.Ok(new{desks=await accounts.ListDesks(PortalUser.From(context.User),context.RequestAborted)})).RequireAuthorization();
app.MapPost("/api/admin/desks",async(HttpContext context,PortalAccounts accounts)=>{var body=await context.Request.ReadFromJsonAsync<DeskEdit>(context.RequestAborted)??throw new ApiException(400,"Desk required.");return Results.Ok(await accounts.SaveDesk(null,body,PortalUser.From(context.User),context.RequestAborted));}).RequireAuthorization();
app.MapPut("/api/admin/desks/{id}",async(string id,HttpContext context,PortalAccounts accounts)=>{var body=await context.Request.ReadFromJsonAsync<DeskEdit>(context.RequestAborted)??throw new ApiException(400,"Desk required.");return Results.Ok(await accounts.SaveDesk(id,body,PortalUser.From(context.User),context.RequestAborted));}).RequireAuthorization();
app.MapDelete("/api/admin/desks/{id}",async(string id,string revision,HttpContext context,PortalAccounts accounts)=>{await accounts.DeleteDesk(id,revision,PortalUser.From(context.User),context.RequestAborted);return Results.NoContent();}).RequireAuthorization();
app.MapGet("/api/admin/users",async(HttpContext context,PortalAccounts accounts)=>Results.Ok(new{users=await accounts.List(PortalUser.From(context.User),context.RequestAborted)})).RequireAuthorization();
app.MapPost("/api/admin/users",async(HttpContext context,PortalAccounts accounts)=>{
    var body=await context.Request.ReadFromJsonAsync<AccountEdit>(context.RequestAborted)??throw new ApiException(400,"User required.");
    if(body.PortalPassword is not null&&!context.Request.IsHttps&&!builder.Environment.IsDevelopment())throw new ApiException(400,"HTTPS is required.");
    return Results.Ok(await accounts.Save(null,body,PortalUser.From(context.User),context.RequestAborted));
}).RequireAuthorization();
app.MapPut("/api/admin/users/{id}",async(string id,HttpContext context,PortalAccounts accounts)=>{
    var body=await context.Request.ReadFromJsonAsync<AccountEdit>(context.RequestAborted)??throw new ApiException(400,"User required.");
    if(body.PortalPassword is not null&&!context.Request.IsHttps&&!builder.Environment.IsDevelopment())throw new ApiException(400,"HTTPS is required.");
    return Results.Ok(await accounts.Save(id,body,PortalUser.From(context.User),context.RequestAborted));
}).RequireAuthorization();
app.MapPost("/api/admin/users/{id}/approve",async(string id,HttpContext context,PortalAccounts accounts)=>{
    var body=await context.Request.ReadFromJsonAsync<JsonObject>(context.RequestAborted);return Results.Ok(await accounts.Approve(id,body?["revision"]?.GetValue<string>()??"",PortalUser.From(context.User),context.RequestAborted));
}).RequireAuthorization();
app.MapDelete("/api/admin/users/{id}",async(string id,string revision,HttpContext context,PortalAccounts accounts)=>{await accounts.Delete(id,revision,PortalUser.From(context.User),context.RequestAborted);return Results.NoContent();}).RequireAuthorization();
app.MapGet("/api/auth/config",(HttpContext context)=>new {localUsernameHint=LocalLdapUsername.ForClient(builder.Configuration,builder.Environment.IsDevelopment(),ldap,context.Connection.RemoteIpAddress),mode=demo?"demo":ldap?"ldap":windows?"windows":localOnly?"local":"oidc",authority=demo?null:builder.Configuration["Authentication:Authority"],clientId=demo?null:builder.Configuration["Authentication:ClientId"],scopes=builder.Configuration["Authentication:Scopes"]??"openid profile email"});
app.MapGet("/api/auth/me",(ClaimsPrincipal principal)=>{var user=PortalUser.From(principal);return new{user,appliedScope=user.Scope};}).RequireAuthorization();
app.MapGet("/api/screens/tasks/reference",async(HttpContext context,PortalAccounts accounts,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);await bridge.EnsureNativeScreen(user,"tasks",context.RequestAborted);
    var team=user.IsSuperAdmin||user.Id.StartsWith("ad-",StringComparison.Ordinal)?await accounts.Team(context.RequestAborted):PortalUser.DemoUsers;
    return Responses.Envelope(new[]{new{teamMembers=team.Select(u=>new{id=u.Id,name=u.DisplayName,email=u.Email,role=u.Role})}},user);
}).RequireAuthorization();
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
    if(bridge.Enabled&&(user.Role!="admin"||context.Request.Query.ContainsKey("facet")||context.Request.Query.ContainsKey("grid")||context.Request.Query.ContainsKey("clientListScope")||!builder.Configuration.GetValue<bool>("Migration:NativeOrders"))) {await bridge.Forward(context);return;}
    await bridge.EnsureNativeScreen(user,"orders",context.RequestAborted);
    await context.Response.WriteAsJsonAsync(await orders.Page(context.Request.Query,user,context.RequestAborted));
}).RequireAuthorization();
app.MapGet("/api/screens/orders/export.csv",async(HttpContext context,OrdersService orders,LegacyBridge bridge)=>{
    var user=PortalUser.From(context.User);
    if(bridge.Enabled&&(user.Role!="admin"||context.Request.Query.ContainsKey("facet")||context.Request.Query.ContainsKey("grid")||context.Request.Query.ContainsKey("clientListScope")||!builder.Configuration.GetValue<bool>("Migration:NativeOrders"))) {await bridge.Forward(context);return;}
    await bridge.EnsureNativeScreen(user,"orders",context.RequestAborted);
    context.Response.ContentType="text/csv; charset=utf-8";context.Response.Headers["X-Warnings"]="Export is capped at 5000 rows.";
    await context.Response.WriteAsync(await orders.Export(context.Request.Query,user,context.RequestAborted),context.RequestAborted);
}).RequireAuthorization();
app.MapMethods("/api/screens/{**path}",["GET","POST","PUT","DELETE"],async(HttpContext context,LegacyBridge bridge)=>await bridge.Forward(context)).RequireAuthorization();
app.MapMethods("/api/{**path}",["GET","POST","PUT","DELETE"],()=>Results.NotFound(new{error="API endpoint not found."}));
if(builder.Configuration.GetValue<bool?>("Portal:ServeFrontend")??true){app.UseDefaultFiles();app.UseStaticFiles();app.MapFallbackToFile("index.html");}
else app.MapFallback(()=>Results.NotFound());
try{app.Run();}catch(Exception error){activity.Record("service","startup-or-runtime-failure",category:error.GetType().Name);throw;}
public partial class Program;
