using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using System.Text.Encodings.Web;
namespace DmaPortal.Api;
public sealed class LocalAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options,ILoggerFactory logger,UrlEncoder encoder,PortalAccounts accounts)
    :AuthenticationHandler<AuthenticationSchemeOptions>(options,logger,encoder) {
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync() {
        var header=Request.Headers.Authorization.ToString();
        var user=(header.StartsWith("Bearer local_",StringComparison.Ordinal)||header.StartsWith("Bearer windows_",StringComparison.Ordinal))?await accounts.Verify(header[7..],Context.RequestAborted):null;
        return user is null?AuthenticateResult.NoResult():AuthenticateResult.Success(new AuthenticationTicket(user.Principal,Scheme.Name));
    }
}
