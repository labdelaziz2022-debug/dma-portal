using System.Net.Http.Headers;
namespace DmaPortal.Api;
public sealed class LegacyBridge(IHttpClientFactory clients,IConfiguration config,DemoTokens tokens,PortalAccounts accounts)
{
    public static void ValidateProductionTarget(string? destination)
    {
        if(!Uri.TryCreate(destination??"http://127.0.0.1:4001",UriKind.Absolute,out var uri)||uri.Scheme is not ("http" or "https")||!uri.IsLoopback)
            throw new InvalidOperationException("Production compatibility service must use a loopback HTTP(S) endpoint.");
    }
    public bool Enabled => config.GetValue<bool>("Legacy:Enabled");
    public async Task Forward(HttpContext context)
    {
        if(!Enabled)throw new ApiException(503,"This endpoint is awaiting native migration. Enable the documented compatibility server to preserve it.");
        var user=PortalUser.From(context.User);
        var managed=user.IsSuperAdmin || user.Id.StartsWith("ad-",StringComparison.Ordinal);
        var legacyId=managed?user.Id:config["Legacy:IdentityMap:"+user.Id] ?? (config.GetValue<bool>("Authentication:DemoEnabled") ? user.Id : null);
        if(legacyId is null)throw new ApiException(403,"No approved legacy identity mapping exists for this account.");
        var destination=config["Legacy:BaseUrl"]??"http://127.0.0.1:4001";
        if(!Uri.TryCreate(destination,UriKind.Absolute,out var baseUri)||baseUri.Scheme is not ("http" or "https"))throw new ApiException(503,"Invalid compatibility service configuration.");
        // Never accept a target URL or forwarded credentials from the caller.
        var url=baseUri.AbsoluteUri.TrimEnd('/')+context.Request.Path+context.Request.QueryString;
        using var request=new HttpRequestMessage(new HttpMethod(context.Request.Method),url);
        string? reminderTarget=null;
        if(managed && context.Request.Path.StartsWithSegments("/api/screens/tasks") && context.Request.Method is "POST" or "PUT" && context.Request.ContentLength is >0) {
            context.Request.EnableBuffering();
            var body=await context.Request.ReadFromJsonAsync<System.Text.Json.Nodes.JsonObject>(context.RequestAborted);
            context.Request.Body.Position=0;
            if(body?["followUp"] is System.Text.Json.Nodes.JsonObject follow && follow["audience"]?.ToString()=="user") {
                var target=follow["userId"]?.ToString();
                if(!(await accounts.Team(context.RequestAborted)).Any(u=>u.Id==target))throw new ApiException(400,"Choose an enabled approved portal user for this reminder.");
                reminderTarget=target;
            }
        }
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",managed?GatewayToken(user,reminderTarget):tokens.Issue(legacyId));
        if(context.Request.ContentLength is > 0 || context.Request.Headers.ContainsKey("Transfer-Encoding")) {
            request.Content=new StreamContent(context.Request.Body);
            if(context.Request.ContentType is { } type)request.Content.Headers.ContentType=MediaTypeHeaderValue.Parse(type);
        }
        var report=context.Request.Query["source"]=="historical" || context.Request.Path.StartsWithSegments("/api/screens/analysis") || context.Request.Path.StartsWithSegments("/api/screens/broker-client-analysis") || context.Request.Path.StartsWithSegments("/api/screens/atdl-analysis") || context.Request.Path.StartsWithSegments("/api/screens/performance/reference");
        using var response=await clients.CreateClient(report?"legacy-analysis":"legacy").SendAsync(request,HttpCompletionOption.ResponseHeadersRead,context.RequestAborted);
        context.Response.StatusCode=(int)response.StatusCode;
        context.Response.ContentType=response.Content.Headers.ContentType?.ToString()??"application/json";
        if(response.Headers.TryGetValues("X-Warnings",out var warnings))context.Response.Headers["X-Warnings"]=string.Join('|',warnings);
        await response.Content.CopyToAsync(context.Response.Body,context.RequestAborted);
    }
    public async Task EnsureNativeScreen(PortalUser user,string screen,CancellationToken ct)
    {
        if(user.Access is {} access){
            if(!access.screens.Contains(screen))throw new ApiException(403,"Screen access denied.");
            return;
        }
        if(!Enabled || user.IsSuperAdmin)return;
        var destination=(config["Legacy:BaseUrl"]??"http://127.0.0.1:4001").TrimEnd('/');
        using var request=new HttpRequestMessage(HttpMethod.Get,destination+"/api/screens/access-control/role-matrix");
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",tokens.Issue("u-admin"));
        using var response=await clients.CreateClient("legacy").SendAsync(request,ct);
        if(!response.IsSuccessStatusCode)throw new ApiException(503,"Unable to verify compatibility permissions.");
        var payload=System.Text.Json.Nodes.JsonNode.Parse(await response.Content.ReadAsStringAsync(ct));
        var allowed=payload?["data"]?[0]?[user.Role]?[screen]?.GetValue<bool>()??false;
        if(!allowed)throw new ApiException(403,"This role does not have access to this screen.");
    }
    private string GatewayToken(PortalUser user,string? reminderTarget) {
        var secret=config["Legacy:GatewaySecret"];
        if(secret is null || secret.Length<32)throw new ApiException(503,"Configure the compatibility gateway signing secret.");
        var bytes=System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new{aud="dma-legacy",access=user.Access,reminderTarget,userId=user.Id,email=user.Email,displayName=user.DisplayName,role=user.Role,desks=user.Desks,canRevealNin=user.CanRevealNin,isSuperAdmin=user.IsSuperAdmin,issuedAtUtc=DateTimeOffset.UtcNow.ToString("O")});
        var payload=Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
        return "gateway_"+payload+"."+Convert.ToHexString(System.Security.Cryptography.HMACSHA256.HashData(System.Text.Encoding.UTF8.GetBytes(secret),System.Text.Encoding.UTF8.GetBytes("gateway:"+payload))).ToLowerInvariant();
    }
    public async Task<bool> Ready(CancellationToken ct)
    {
        if(!Enabled)return true;
        using var response=await clients.CreateClient("legacy").GetAsync((config["Legacy:BaseUrl"]??"http://127.0.0.1:4001").TrimEnd('/')+"/api/health",ct);
        return response.IsSuccessStatusCode;
    }
}
