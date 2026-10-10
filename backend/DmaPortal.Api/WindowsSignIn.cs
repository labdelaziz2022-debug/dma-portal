using System.Security.Claims;
using System.Security.Principal;
using System.Text.RegularExpressions;
namespace DmaPortal.Api;
public static class WindowsSignIn {
    public const string Issuer="urn:dma:windows-ad";
    public static void Validate(string name,string sid,string[] domains) {
        var parts=name.Split('\\');
        if(parts.Length!=2||string.IsNullOrWhiteSpace(parts[1])||name.Length>200||!domains.Contains(parts[0],StringComparer.OrdinalIgnoreCase)||!Regex.IsMatch(sid,@"^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$"))throw new ApiException(403,"Only configured Active Directory domain accounts can sign in.");
    }
    public static (string Name,string Sid) Read(ClaimsPrincipal principal,string[] domains) {
        if(!OperatingSystem.IsWindows())throw new ApiException(503,"Windows sign-in requires the IIS Windows host.");
        // Never accept a username or SID from a request header, body or ordinary claims identity.
        var identity=principal.Identities.OfType<WindowsIdentity>().FirstOrDefault();
        if(identity?.User is null || !identity.IsAuthenticated)throw new ApiException(403,"A verified IIS Windows identity is required.");
        var name=identity.Name;var sid=identity.User.Value;Validate(name,sid,domains);return(name,sid);
    }
    public static void ValidateOrigin(string? origin,string expected,string? marker) {
        if(marker!="1"||!string.Equals(origin,expected,StringComparison.OrdinalIgnoreCase))throw new ApiException(403,"Windows sign-in must originate from this portal.");
    }
}
