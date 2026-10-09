using System.Net.Http.Headers;
namespace DmaPortal.Api;
public sealed class LegacyBridge(IHttpClientFactory clients,IConfiguration config,DemoTokens tokens)
{
    public bool Enabled => config.GetValue<bool>("Legacy:Enabled");
    public async Task Forward(HttpContext context)
    {
        if(!Enabled)throw new ApiException(503,"This endpoint is awaiting native migration. Enable the documented compatibility server to preserve it.");
        var user=PortalUser.From(context.User);
        var legacyId=config["Legacy:IdentityMap:"+user.Id] ?? (config.GetValue<bool>("Authentication:DemoEnabled") ? user.Id : null);
        if(legacyId is null)throw new ApiException(403,"No approved legacy identity mapping exists for this account.");
        var destination=config["Legacy:BaseUrl"]??"http://127.0.0.1:4001";
        if(!Uri.TryCreate(destination,UriKind.Absolute,out var baseUri)||baseUri.Scheme is not ("http" or "https"))throw new ApiException(503,"Invalid compatibility service configuration.");
        // Never accept a target URL or forwarded credentials from the caller.
        var url=baseUri.AbsoluteUri.TrimEnd('/')+context.Request.Path+context.Request.QueryString;
        using var request=new HttpRequestMessage(new HttpMethod(context.Request.Method),url);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",tokens.Issue(legacyId));
        if(context.Request.ContentLength is > 0 || context.Request.Headers.ContainsKey("Transfer-Encoding")) {
            request.Content=new StreamContent(context.Request.Body);
            if(context.Request.ContentType is { } type)request.Content.Headers.ContentType=MediaTypeHeaderValue.Parse(type);
        }
        using var response=await clients.CreateClient("legacy").SendAsync(request,HttpCompletionOption.ResponseHeadersRead,context.RequestAborted);
        context.Response.StatusCode=(int)response.StatusCode;
        context.Response.ContentType=response.Content.Headers.ContentType?.ToString()??"application/json";
        if(response.Headers.TryGetValues("X-Warnings",out var warnings))context.Response.Headers["X-Warnings"]=string.Join('|',warnings);
        await response.Content.CopyToAsync(context.Response.Body,context.RequestAborted);
    }
    public async Task EnsureNativeScreen(PortalUser user,string screen,CancellationToken ct)
    {
        if(!Enabled)return;
        var destination=(config["Legacy:BaseUrl"]??"http://127.0.0.1:4001").TrimEnd('/');
        using var request=new HttpRequestMessage(HttpMethod.Get,destination+"/api/screens/access-control/role-matrix");
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",tokens.Issue("u-admin"));
        using var response=await clients.CreateClient("legacy").SendAsync(request,ct);
        if(!response.IsSuccessStatusCode)throw new ApiException(503,"Unable to verify compatibility permissions.");
        var payload=System.Text.Json.Nodes.JsonNode.Parse(await response.Content.ReadAsStringAsync(ct));
        var allowed=payload?["data"]?[0]?[user.Role]?[screen]?.GetValue<bool>()??false;
        if(!allowed)throw new ApiException(403,"This role does not have access to this screen.");
    }
    public async Task<bool> Ready(CancellationToken ct)
    {
        if(!Enabled)return true;
        using var response=await clients.CreateClient("legacy").GetAsync((config["Legacy:BaseUrl"]??"http://127.0.0.1:4001").TrimEnd('/')+"/api/health",ct);
        return response.IsSuccessStatusCode;
    }
}
