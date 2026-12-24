using System.Security.Claims;
using System.Text.Json.Nodes;
namespace DmaPortal.Api;
public sealed record PortalUser(string Id, string Email, string Role, string[] Desks, bool CanRevealNin, string DisplayName, bool IsSuperAdmin = false, MarketAccess? Access=null)
{
    public static readonly PortalUser[] DemoUsers = [
        new("u-admin", "admin@dma.local", "admin", ["egypt", "saudi", "gcc"], true, "DMA Admin"),
        new("u-et-member", "et.member@dma.local", "et_member", ["egypt", "gcc"], false, "ET Member"),
        new("u-brokerage-support", "brokerage.support@dma.local", "brokerage_support", ["egypt", "saudi", "gcc"], true, "Brokerage Support"),
        new("u-saudi-desk", "saudi.desk@dma.local", "brokerage_support", ["saudi"], true, "Saudi Desk Support")];
    public static PortalUser From(ClaimsPrincipal principal) => new(
        principal.FindFirstValue("sub") ?? throw new ApiException(401, "Missing subject."),
        principal.FindFirstValue("email") ?? "", principal.FindFirstValue("role") ?? "",
        principal.FindAll("desk").Select(c => c.Value).ToArray(),
        principal.HasClaim("canRevealNin", "true"), principal.FindFirstValue("name") ?? "", principal.HasClaim("portalSuperAdmin","true"), System.Text.Json.JsonSerializer.Deserialize<MarketAccess>(principal.FindFirstValue("marketAccess")??"null"));
    [System.Text.Json.Serialization.JsonIgnore]
    public object Scope => new { role = Role, desks = Desks, saudiIb12Visible = Desks.Contains("saudi"), canRevealNin = CanRevealNin };
    [System.Text.Json.Serialization.JsonIgnore]
    public ClaimsPrincipal Principal => new(new ClaimsIdentity(new[] {
        new Claim("portalSuperAdmin", IsSuperAdmin ? "true" : "false"), new Claim("sub", Id), new Claim("email", Email), new Claim("role", Role), new Claim("name", DisplayName),
        new Claim("marketAccess",System.Text.Json.JsonSerializer.Serialize(Access)),new Claim("canRevealNin", CanRevealNin ? "true" : "false") }.Concat(Desks.Select(d => new Claim("desk", d))), "Demo"));
}
public sealed class ApiException(int status, string message) : Exception(message) { public int Status { get; } = status; }
public static class Responses
{
    public static object Envelope(object data, PortalUser user, long? total = null, bool more = false, string[]? warnings = null) =>
        new { data, lastUpdatedUtc = DateTimeOffset.UtcNow, nextCursor = (string?)null, hasMore = more, totalCount = total, appliedScope = user.Scope, warnings = warnings ?? [] };
    public static JsonObject SettingsDefaults() => new() {
        ["autoRefresh"] = new JsonObject(), ["monitoringView"] = new JsonObject { ["search"] = "", ["severity"] = "all", ["state"] = "all", ["resultFilters"] = new JsonArray() },
        ["savedViews"] = new JsonArray(), ["investigationItems"] = new JsonArray(), ["updatedAtUtc"] = null };
}

public sealed record MarketAccess(string[] screens,int[] markets,int[] cancelMarkets,bool allMarkets=false);
