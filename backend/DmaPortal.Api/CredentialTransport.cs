namespace DmaPortal.Api;

public static class CredentialTransport
{
    public static void Validate(bool https,bool development,string? origin,string expected,string? marker)
    {
        if(!https&&!development)throw new ApiException(403,"Secure HTTPS transport is required for credentials.");
        if(marker!="1"||string.IsNullOrWhiteSpace(origin)||!string.Equals(origin,expected,StringComparison.OrdinalIgnoreCase))
            throw new ApiException(403,"Credential sign-in must originate from this portal.");
    }
}
