using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using System.Text;
using System.Text.Encodings.Web;
using System.Security.Cryptography;
using System.Text.Json;
namespace DmaPortal.Api;
public sealed class DemoTokens(IConfiguration config)
{
    private readonly byte[] secret = Encoding.UTF8.GetBytes(config["Authentication:DemoSecret"] ?? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
    public string Issue(string id)
    {
        var payload = Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(new { userId = id, issuedAtUtc = DateTimeOffset.UtcNow.ToString("O") })).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return payload + "." + Convert.ToHexString(HMACSHA256.HashData(secret, Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }
    public PortalUser? Verify(string token)
    {
        try {
            if (token.Length > 4096) return null;
            var parts = token.Split('.'); if (parts.Length != 2) return null;
            var signature = Convert.FromHexString(parts[1]);
            if (!CryptographicOperations.FixedTimeEquals(signature, HMACSHA256.HashData(secret, Encoding.UTF8.GetBytes(parts[0])))) return null;
            var encoded = parts[0].Replace('-', '+').Replace('_', '/'); encoded = encoded.PadRight((encoded.Length + 3) / 4 * 4, '=');
            using var payload = JsonDocument.Parse(Convert.FromBase64String(encoded));
            var issued = payload.RootElement.GetProperty("issuedAtUtc").GetDateTimeOffset();
            var age = DateTimeOffset.UtcNow - issued;
            if (age < TimeSpan.FromMinutes(-1) || age > TimeSpan.FromHours(12)) return null;
            var id = payload.RootElement.GetProperty("userId").GetString();
            return PortalUser.DemoUsers.FirstOrDefault(u => u.Id == id);
        } catch (Exception e) when (e is FormatException or JsonException or InvalidOperationException or KeyNotFoundException) { return null; }
    }
}
public sealed class DemoAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, DemoTokens tokens)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        var user = header.StartsWith("Bearer ", StringComparison.Ordinal) ? tokens.Verify(header[7..]) : null;
        return Task.FromResult(user is null ? AuthenticateResult.NoResult() : AuthenticateResult.Success(new AuthenticationTicket(user.Principal, Scheme.Name)));
    }
}
