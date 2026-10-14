using System.Net;
namespace DmaPortal.Api;
/// <summary>A development workstation hint, never a claim or authentication credential.</summary>
public static class LocalLdapUsername {
    public static string? ForClient(IConfiguration config,bool development,bool ldap,IPAddress? remote) {
        if(!development||!ldap||remote is null||!IPAddress.IsLoopback(remote))return null;
        var hint=config["Authentication:Ldap:LocalUsernameHint"];
        var domain=config["Authentication:Ldap:Domain"];
        if(string.IsNullOrWhiteSpace(hint)||hint.Length>200||hint.Any(char.IsControl))return null;
        var parts=hint.Split('\\');
        return parts.Length==2 && !string.IsNullOrWhiteSpace(parts[1]) && string.Equals(parts[0],domain,StringComparison.OrdinalIgnoreCase)?hint:null;
    }
}
