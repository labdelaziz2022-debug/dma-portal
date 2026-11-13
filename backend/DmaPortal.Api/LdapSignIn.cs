using System.DirectoryServices.Protocols;
using System.Net;
using System.Buffers.Binary;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
namespace DmaPortal.Api;
public sealed record LdapLogin(string Username,string Password);
public sealed record LdapSettings(string Server,string Domain,string BaseDn) {
    public static LdapSettings From(IConfiguration config)=>new(config["Authentication:Ldap:Server"]??"",config["Authentication:Ldap:Domain"]??"",config["Authentication:Ldap:BaseDn"]??"");
    public void Validate() {
        if(Uri.CheckHostName(Server)!=UriHostNameType.Dns||!Server.Contains('.')||Server.Length>253||!Regex.IsMatch(Domain,@"^[a-zA-Z0-9_-]{1,32}$")||string.IsNullOrWhiteSpace(BaseDn)||BaseDn.Length>2000)throw new InvalidOperationException("Configure the LDAPS server FQDN, NetBIOS domain and base DN.");
    }
}
public sealed class LdapSignIn(IConfiguration config,PortalAccounts accounts) {
    public static string DecodeSid(byte[] raw) {
        if(raw.Length<8||raw[0]!=1||raw[1]>15||raw.Length!=8+raw[1]*4)throw new ApiException(401,"AD identity could not be verified.");
        ulong authority=0;for(var i=2;i<8;i++)authority=(authority<<8)|raw[i];
        var parts=new List<string>{"S","1",authority.ToString(System.Globalization.CultureInfo.InvariantCulture)};
        for(var i=0;i<raw[1];i++)parts.Add(BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(8+i*4,4)).ToString(System.Globalization.CultureInfo.InvariantCulture));
        return string.Join('-',parts);
    }
    public static string AccountName(string? input,string domain) {
        if(string.IsNullOrWhiteSpace(input)||input.Length>200)throw new ApiException(400,"Enter your AD username.");
        var parts=input.Trim().Split('\\');
        var account=parts.Length==1?parts[0]:parts.Length==2&&parts[0].Equals(domain,StringComparison.OrdinalIgnoreCase)?parts[1]:"";
        if(!Regex.IsMatch(account,@"^[a-zA-Z0-9._-]{1,64}$"))throw new ApiException(400,"Use your configured DOMAIN\\username or short AD username.");
        return account;
    }
    public static string EscapeFilter(string value)=>value.Replace("\\",@"\5c").Replace("*",@"\2a").Replace("(",@"\28").Replace(")",@"\29").Replace("\0",@"\00");
    public static void ValidateTransport(bool https,string? origin,string expected,string? marker) {
        if(!https)throw new ApiException(403,"AD password sign-in requires HTTPS.");
        if(marker!="1"||!string.Equals(origin,expected,StringComparison.OrdinalIgnoreCase))throw new ApiException(403,"AD sign-in must originate from this portal.");
    }
    public async Task<(string Token,PortalUser User)> Login(LdapLogin login,CancellationToken ct) {
        var settings=LdapSettings.From(config);settings.Validate();
        var account=AccountName(login.Username,settings.Domain);
        if(string.IsNullOrEmpty(login.Password)||login.Password.Length>256)throw new ApiException(400,"AD password is required.");
        ct.ThrowIfCancellationRequested();
        var folder=config["Authentication:Ldap:CertificateFolder"];
        using var trust=string.IsNullOrWhiteSpace(folder)?null:LdapCertificateTrust.Load(folder);
        var sid=OperatingSystem.IsWindows()
            ?await Task.Run(()=>BindAndReadSid(settings,account,login.Password,trust),ct)
            :await BindAndReadSidManaged(settings,account,login.Password,trust,ct);
        ct.ThrowIfCancellationRequested();
        return await accounts.LoginWindows(settings.Domain+"\\"+account,sid,ct,"ldap");
    }
    private static async Task<string> BindAndReadSidManaged(LdapSettings settings,string account,string password,LdapCertificateTrust? trust,CancellationToken ct) {
        if(trust is null)throw new ApiException(503,"LDAPS CA trust is required on Linux.");
        using var deadline=CancellationTokenSource.CreateLinkedTokenSource(ct);deadline.CancelAfter(TimeSpan.FromSeconds(8));
        var options=new Novell.Directory.Ldap.LdapConnectionOptions().UseSsl().CheckCertificateRevocation().ConfigureRemoteCertificateValidationCallback((_,certificate,_,_)=>{
            if(certificate is null)return false;
            try {using var peer=X509CertificateLoader.LoadCertificate(certificate.GetRawCertData());return trust.Validate(peer,settings.Server);}
            catch(System.Security.Cryptography.CryptographicException){return false;}
        });
        using var connection=new Novell.Directory.Ldap.LdapConnection(options) {ConnectionTimeout=8000};
        connection.Constraints=new Novell.Directory.Ldap.LdapConstraints {ReferralFollowing=false,TimeLimit=8000};
        try {
            await connection.ConnectAsync(settings.Server,636,deadline.Token);
            await connection.BindAsync(settings.Domain+"\\"+account,password,deadline.Token);
            var constraints=new Novell.Directory.Ldap.LdapSearchConstraints {ReferralFollowing=false,TimeLimit=8000,ServerTimeLimit=8,MaxResults=2};
            var results=await connection.SearchAsync(settings.BaseDn,Novell.Directory.Ldap.LdapConnection.ScopeSub,$"(&(objectCategory=person)(objectClass=user)(sAMAccountName={EscapeFilter(account)}))",["objectSid","sAMAccountName","userAccountControl"],false,constraints,deadline.Token);
            if(!await results.HasMoreAsync(deadline.Token))throw new ApiException(401,"AD credentials or account are unavailable.");
            var entry=await results.NextAsync(deadline.Token);
            if(await results.HasMoreAsync(deadline.Token))throw new ApiException(401,"AD identity could not be verified.");
            var sam=entry.GetStringValueOrDefault("sAMAccountName",null);
            var raw=entry.GetBytesValueOrDefault("objectSid",null);
            if(!string.Equals(sam,account,StringComparison.OrdinalIgnoreCase)||raw is null)throw new ApiException(401,"AD identity could not be verified.");
            if(int.TryParse(entry.GetStringValueOrDefault("userAccountControl",null),out var flags)&&(flags&2)!=0)throw new ApiException(401,"AD credentials or account are unavailable.");
            return DecodeSid(raw);
        }catch(Novell.Directory.Ldap.LdapException error) when(error.ResultCode==49){throw new ApiException(401,"AD credentials or account are unavailable.");}
        catch(Novell.Directory.Ldap.LdapException){throw new ApiException(503,"LDAPS bind/search failed. Check network, CA/revocation access and directory permissions.");}
        catch(OperationCanceledException) when(!ct.IsCancellationRequested){throw new ApiException(503,"LDAPS request timed out.");}
        catch(System.Security.Authentication.AuthenticationException){throw new ApiException(503,"LDAPS TLS validation failed.");}
        catch(System.IO.IOException){throw new ApiException(503,"LDAPS connection failed.");}
        catch(System.Net.Sockets.SocketException){throw new ApiException(503,"LDAPS connection failed.");}
    }
    private static string BindAndReadSid(LdapSettings settings,string account,string password,LdapCertificateTrust? trust) {
        try {
            using var connection=new LdapConnection(new LdapDirectoryIdentifier(settings.Server,636,true,false),new NetworkCredential(settings.Domain+"\\"+account,password),AuthType.Basic) {Timeout=TimeSpan.FromSeconds(8)};
            connection.SessionOptions.ProtocolVersion=3;
            connection.SessionOptions.SecureSocketLayer=true;
            connection.SessionOptions.ReferralChasing=ReferralChasingOptions.None;
            if(trust is not null)connection.SessionOptions.VerifyServerCertificate=(_,peer)=>{
                try {using var leaf=X509CertificateLoader.LoadCertificate(peer.GetRawCertData());return trust.Validate(leaf,settings.Server);}
                catch(System.Security.Cryptography.CryptographicException){return false;}
            };
            // With no folder configured, keep native Windows certificate verification.
            connection.Bind();
            var request=new SearchRequest(settings.BaseDn,$"(&(objectCategory=person)(objectClass=user)(sAMAccountName={EscapeFilter(account)}))",SearchScope.Subtree,"objectSid","sAMAccountName","userAccountControl") {SizeLimit=2,TimeLimit=TimeSpan.FromSeconds(8)};
            var response=(SearchResponse)connection.SendRequest(request);
            if(response.Entries.Count!=1)throw new ApiException(401,"AD credentials or account are unavailable.");
            var entry=response.Entries[0];
            var sam=entry.Attributes["sAMAccountName"]?.GetValues(typeof(string)).FirstOrDefault() as string;
            var raw=entry.Attributes["objectSid"]?.GetValues(typeof(byte[])).FirstOrDefault() as byte[];
            if(!string.Equals(sam,account,StringComparison.OrdinalIgnoreCase)||raw is null)throw new ApiException(401,"AD identity could not be verified.");
            if(int.TryParse(entry.Attributes["userAccountControl"]?.GetValues(typeof(string)).FirstOrDefault() as string,out var flags)&&(flags&2)!=0)throw new ApiException(401,"AD credentials or account are unavailable.");
            return DecodeSid(raw);
        }catch(LdapException e) when(e.ErrorCode==49){throw new ApiException(401,"AD credentials or account are unavailable.");}
        catch(LdapException){throw new ApiException(503,"LDAPS connection failed. Check the server, CA folder or Windows root/intermediate trust, certificate/revocation access and company network.");}
        catch(DirectoryOperationException){throw new ApiException(503,"AD identity lookup failed. Check base DN and directory read permissions.");}
    }
}
