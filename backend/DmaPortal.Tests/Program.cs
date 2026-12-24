using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using DmaPortal.Api;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Http;
using System.Text.Json.Nodes;
void Check(bool value,string message){if(!value)throw new Exception(message);}
void Reject(Action action){try{action();}catch(ApiException e) when(e.Status==400){return;}throw new Exception("Expected rejection.");}
var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:DemoSecret"]=new string('a',64)}).Build();
var tokens=new DemoTokens(config);var token=tokens.Issue("u-admin");Check(tokens.Verify(token)?.Id=="u-admin","valid token");
Check(LdapSignIn.DecodeSid(new byte[]{1,2,0,0,0,0,0,5,21,0,0,0,255,255,255,255})=="S-1-5-21-4294967295","portable binary SID decoding preserves unsigned subauthorities");
SqlDatabase.ValidateKerberosConnectionString("Server=sql.corp.test;Database=Portal;Integrated Security=true;Encrypt=true;TrustServerCertificate=false");
foreach(var unsafeSql in new[]{"Server=sql;User ID=user;Password=private;Encrypt=true","Server=sql;Integrated Security=true;TrustServerCertificate=true","Server=sql;Integrated Security=true;Encrypt=false"}){try{SqlDatabase.ValidateKerberosConnectionString(unsafeSql);throw new Exception("Unsafe Kerberos SQL accepted");}catch(ApiException error) when(error.Status==503){}}
foreach(var invalid in new[]{Array.Empty<byte>(),new byte[]{1,2,0,0,0,0,0,5},new byte[]{2,0,0,0,0,0,0,5}}){try{LdapSignIn.DecodeSid(invalid);throw new Exception("Malformed SID accepted");}catch(ApiException error) when(error.Status==401){}}
Check(tokens.Verify(token+"0")==null,"tampered signature");Check(tokens.Verify("bad")==null,"malformed token");Check(tokens.Verify(tokens.Issue("unknown"))==null,"unknown identity");
var other=new DemoTokens(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:DemoSecret"]=new string('b',64)}).Build());
Check(other.Verify(token)==null,"different signing key");
Check(OrdersService.SortSql("price","asc")=="[price] ASC, o.OrderID DESC","sort direction and tie breaker");
Check(OrdersService.SortSql("price; DROP TABLE Orders","asc")=="o.OrderID ASC","injected column rejected");
Check(OrdersService.SortSql("security","DESC; DROP TABLE Orders")=="[bloombergCode] DESC, o.OrderID DESC","injected direction rejected");
Reject(()=>OrdersService.Range(new QueryCollection(new Dictionary<string,Microsoft.Extensions.Primitives.StringValues>{["fromUtc"]="2026-10-01",["toUtc"]="2026-10-09"})));
var demoOrders=new OrdersService(new SqlDatabase(new ConfigurationBuilder().Build()),null!);
QueryCollection CsvQuery(string columns)=>new(new Dictionary<string,Microsoft.Extensions.Primitives.StringValues>{{"columns",columns}});
var selectedCsv=await demoOrders.Export(CsvQuery("orderId,quantity"),tokens.Verify(token)!,CancellationToken.None);
Check(selectedCsv.StartsWith("orderId,quantity\r\n",StringComparison.Ordinal),"native selected export columns");
Check(!selectedCsv.Contains("DEMO",StringComparison.Ordinal),"unselected native export fields omitted");
try{await demoOrders.Export(CsvQuery("orderId,totalCount"),tokens.Verify(token)!,CancellationToken.None);throw new Exception("Expected export column rejection.");}catch(ApiException e) when(e.Status==400){}
var latePage=System.Text.Json.JsonSerializer.SerializeToNode(await demoOrders.Page(new QueryCollection(new Dictionary<string,Microsoft.Extensions.Primitives.StringValues>{{"page","999"}}),tokens.Verify(token)!,CancellationToken.None))!;
Check(latePage["data"]!.AsArray().Count==0 && latePage["summary"]!["matchingOrders"]!.GetValue<int>()==240 && latePage["summary"]!["orderedQuantity"]!.GetValue<long>()>0,"native empty later page keeps all-match totals");
Console.WriteLine("Passed: native selected CSV fields, internal column rejection and full-match totals on empty later pages.");
Check(ResponseProtection.ErrorCategory(new Exception("private diagnostic details"))=="INTERNAL_ERROR","exception classification omits raw message");
var responseContext=new DefaultHttpContext();responseContext.Request.Path="/api/screens/orders";ResponseProtection.Apply(responseContext);
Check(responseContext.Response.Headers["X-Content-Type-Options"]=="nosniff" && responseContext.Response.Headers.CacheControl=="no-store" && responseContext.Response.Headers["Referrer-Policy"]=="no-referrer" && responseContext.Response.Headers["Permissions-Policy"].ToString().Contains("camera=()",StringComparison.Ordinal),"native response protections");
var defaults=Responses.SettingsDefaults();var valid=SettingsStore.Merge(defaults,JsonNode.Parse("{\"savedViews\":[{\"path\":\"/orders\"}]}")!.AsObject());Check(valid["savedViews"]!.AsArray().Count==1,"internal saved view");
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),JsonNode.Parse("{\"savedViews\":[{\"path\":\"//evil.test\"}]}")!.AsObject()));
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),JsonNode.Parse("{\"savedViews\":[{\"path\":\"/\\\\evil.test\"}]}")!.AsObject()));
Reject(()=>SettingsStore.Merge(Responses.SettingsDefaults(),new JsonObject{["role"]="admin"}));
Console.WriteLine("Passed: authentication tampering, signing-key separation, SQL sort injection guards, UTC range limit, saved-link validation and privilege-field rejection.");

Check(OrdersService.Markets[9]=="NASDAQ" && OrdersService.Markets[10]=="OMAN","market ID mappings");
Reject(()=>MarketReadiness.Validate(9,new("fake","pass","pass","pass","","0")));
Reject(()=>MarketReadiness.Validate(10,new("open","fake","pass","pass","","0")));
Reject(()=>MarketReadiness.Validate(999,new("open","pass","pass","pass","","0")));
Console.WriteLine("Passed: Nasdaq/Oman mappings and readiness input guards.");

foreach(var id in MarketSchedules.MarketIds) MarketSchedules.Validate(id,MarketSchedules.Default(id));
var schedule=MarketSchedules.Default(1);
Reject(()=>MarketSchedules.Validate(1,schedule with {Phases=[new("open","10:00:00","12:00:00","",false),new("tal","11:00:00","13:00:00","",false)]}));
Reject(()=>MarketSchedules.Validate(1,schedule with {Exceptions=[new("2026-10-10","2026-10-12",true,"Holiday",[]),new("2026-10-12","2026-10-13",true,"Overlap",[])]}));
Reject(()=>MarketSchedules.Validate(1,schedule with {Exceptions=[new("2026-02-30","2026-03-01",true,"Invalid date",[])]}));
var editorConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["MarketSchedules:EditorSubjects:0"]="u-brokerage-support"}).Build();
var service=new MarketSchedules(new SqlDatabase(editorConfig),editorConfig);
Check(service.CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="admin")),"Admin schedule editor");
Check(service.CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="brokerage_support")),"Explicit named schedule editor");
Check(!new MarketSchedules(new SqlDatabase(config),config).CanEdit(PortalUser.DemoUsers.First(u=>u.Role=="brokerage_support")),"Brokerage read only by default");
Console.WriteLine("Passed: all published schedule defaults and interval/date validation.");

async Task RejectAsync(Func<Task> action,int status){try{await action();}catch(ApiException e) when(e.Status==status){return;}throw new Exception($"Expected {status} rejection.");}
CredentialTransport.Validate(true,false,"https://portal.test","https://portal.test","1");
CredentialTransport.Validate(false,true,"http://localhost:5173","http://localhost:5173","1");
await RejectAsync(()=>Task.Run(()=>CredentialTransport.Validate(false,false,"http://portal.test","http://portal.test","1")),403);
await RejectAsync(()=>Task.Run(()=>CredentialTransport.Validate(true,false,"https://evil.test","https://portal.test","1")),403);
await RejectAsync(()=>Task.Run(()=>CredentialTransport.Validate(true,false,"https://portal.test","https://portal.test",null)),403);
LegacyBridge.ValidateProductionTarget("http://127.0.0.1:4001");
LegacyBridge.ValidateProductionTarget("https://localhost:4001");
try{LegacyBridge.ValidateProductionTarget("https://private-api.company.test");throw new Exception("Expected remote compatibility target rejection.");}catch(InvalidOperationException){}
var authConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:SuperAdmin:InitialPassword"]="Test-only-long-passphrase!",["Authentication:SuperAdmin:Username"]="admin"}).Build();
var accounts=new PortalAccounts(new SqlDatabase(authConfig),authConfig);var ct=CancellationToken.None;
await accounts.Bootstrap(ct);
await RejectAsync(async()=>await accounts.Login(new("admin","wrong-password"),ct),401);
var localToken=await accounts.Login(new("admin","Test-only-long-passphrase!"),ct);
Check((await accounts.Verify(localToken,ct))?.IsSuperAdmin==true,"local super admin session");
Check(await accounts.Verify(localToken+"x",ct)==null,"malformed session");
await RejectAsync(async()=>await accounts.List(PortalUser.DemoUsers[0],ct),403);
var directory=await accounts.Save(null,new("alice@company.test","Alice","et_member",["egypt"],false,true,""),PortalAccounts.SuperAdmin,ct);
await RejectAsync(async()=>await accounts.Save(null,new("ALICE@company.test","Duplicate","et_member",["egypt"],false,true,""),PortalAccounts.SuperAdmin,ct),409);
await RejectAsync(async()=>await accounts.Save(null,new("bob@company.test","Bob","admin",["egypt"],true,true,""),PortalAccounts.SuperAdmin,ct),400);
System.Security.Claims.ClaimsPrincipal DirectoryIdentity(string sub,string username,string issuer="https://directory.test")=>new(new System.Security.Claims.ClaimsIdentity(new[]{new System.Security.Claims.Claim("sub",sub),new System.Security.Claims.Claim("iss",issuer),new System.Security.Claims.Claim("preferred_username",username),new System.Security.Claims.Claim("role","admin"),new System.Security.Claims.Claim("portalSuperAdmin","true")},"ValidatedJwt"));
await RejectAsync(async()=>await accounts.ResolveDirectory(DirectoryIdentity("alice-id","alice@company.test"),ct),403);
var pending=(await accounts.List(PortalAccounts.SuperAdmin,ct)).Single();Check(pending.PendingSubject=="alice-id"&&pending.Subject==null,"username does not automatically authorize");
await RejectAsync(async()=>await accounts.Approve(pending.Id,"old-revision",PortalAccounts.SuperAdmin,ct),409);
var approved=await accounts.Approve(pending.Id,pending.Revision,PortalAccounts.SuperAdmin,ct);
var resolved=await accounts.ResolveDirectory(DirectoryIdentity("alice-id","new-name@company.test"),ct);
Check(resolved.Id==directory.Id&&resolved.Role=="et_member"&&!resolved.IsSuperAdmin&&!resolved.CanRevealNin,"stable directory binding overrides supplied privilege claims");
await RejectAsync(async()=>await accounts.ResolveDirectory(DirectoryIdentity("another-id","alice@company.test"),ct),403);
await RejectAsync(async()=>await accounts.ResolveDirectory(DirectoryIdentity("alice-id","alice@company.test","https://another-issuer.test"),ct),403);
var disabled=await accounts.Save(approved.Id,new(approved.Username,approved.DisplayName,approved.Role,approved.Desks,false,false,approved.Revision),PortalAccounts.SuperAdmin,ct);
await RejectAsync(async()=>await accounts.ResolveDirectory(DirectoryIdentity("alice-id","alice@company.test"),ct),403);
await accounts.Delete(disabled.Id,disabled.Revision,PortalAccounts.SuperAdmin,ct);
{
    var admin=PortalAccounts.SuperAdmin;
    var localEdit=new AccountEdit("portal:demo","Example","et_member",["egypt"],false,true,"","Test-only-long-passphrase!");
    await RejectAsync(async()=>await accounts.Save(null,localEdit with{PortalPassword="short"},admin,ct),400);
    await RejectAsync(async()=>await accounts.Save(null,localEdit with{Access=new(["orders"],[1],[3])},admin,ct),400);
    localEdit=localEdit with{Access=new(["orders","codes"],[1,3],[3]),Desks=[]};
    var created=await accounts.Save(null,localEdit,admin,ct);
    await RejectAsync(async()=>await accounts.LoginPortal(new(created.Username,"wrong"),ct),401);
    Check(await accounts.HasPortalName("demo",ct),"bare portal username resolved before LDAP");
    var bare=await accounts.LoginPortal(new("DEMO",localEdit.PortalPassword!),ct);
    Check((await accounts.Verify(bare.Token,ct))?.Id==created.Id,"bare portal login restores session");
    Check(PortalUser.From(bare.User.Principal).Access?.cancelMarkets.SequenceEqual(new[]{3})==true,"market grants round trip");
    var signed=await accounts.LoginPortal(new(created.Username,localEdit.PortalPassword!),ct);
    Check((await accounts.Verify(signed.Token,ct))?.Role=="et_member"&&!signed.User.IsSuperAdmin,"portal account role");
    await RejectAsync(async()=>await accounts.Save(null,localEdit,signed.User,ct),403);
    var reset=await accounts.Save(created.Id,localEdit with{Revision=created.Revision,PortalPassword="Different-long-passphrase!"},admin,ct);
    Check(await accounts.Verify(signed.Token,ct) is null,"password reset revokes sessions");
    await RejectAsync(async()=>await accounts.LoginPortal(new(created.Username,localEdit.PortalPassword!),ct),401);
    await accounts.Delete(reset.Id,reset.Revision,admin,ct);
}

await RejectAsync(async()=>await accounts.ResolveDirectory(DirectoryIdentity("alice-id","alice@company.test"),ct),403);
await accounts.ChangePassword(new("Test-only-long-passphrase!","Changed-long-passphrase!"),PortalAccounts.SuperAdmin,ct);
Check(await accounts.Verify(localToken,ct)==null,"password rotation revokes all sessions");
await accounts.Bootstrap(ct);
await RejectAsync(async()=>await accounts.Login(new("admin","Test-only-long-passphrase!"),ct),401);
var changedToken=await accounts.Login(new("admin","Changed-long-passphrase!"),ct);
await accounts.Logout(changedToken,ct);Check(await accounts.Verify(changedToken,ct)==null,"logout revokes token");
for(var i=0;i<5;i++)await RejectAsync(async()=>await accounts.Login(new("admin","wrong"),ct),401);
await RejectAsync(async()=>await accounts.Login(new("admin","Changed-long-passphrase!"),ct),401);
Console.WriteLine("Passed: super-admin login, lockout, password rotation, bootstrap idempotence, logout, management isolation, duplicate users, pending approval, immutable issuer/subject binding, privilege-claim rejection and immediate disable/remove enforcement.");

var windowsConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:Windows:AllowedDomains:0"]="CORP"}).Build();
var windowsAccounts=new PortalAccounts(new SqlDatabase(windowsConfig),windowsConfig);
WindowsSignIn.Validate(@"corp\alice","S-1-5-21-100-200-300-1001",["CORP"]);
await RejectAsync(()=>Task.Run(()=>WindowsSignIn.Validate(@"OTHER\alice","S-1-5-21-100-200-300-1001",["CORP"])),403);
await RejectAsync(()=>Task.Run(()=>WindowsSignIn.Validate(@"CORP\alice","S-1-5-18",["CORP"])),403);
await RejectAsync(()=>Task.Run(()=>WindowsSignIn.ValidateOrigin("https://evil.test","https://portal.test","1")),403);
await RejectAsync(()=>Task.Run(()=>WindowsSignIn.ValidateOrigin("https://portal.test","https://portal.test",null)),403);
WindowsSignIn.ValidateOrigin("https://portal.test","https://portal.test","1");
var winUser=await windowsAccounts.Save(null,new(@"CORP\alice","Alice","et_member",["egypt"],false,true,""),PortalAccounts.SuperAdmin,ct);
await RejectAsync(async()=>await windowsAccounts.LoginWindows(@"CORP\alice","S-1-5-21-100-200-300-1001",ct),403);
var winPending=(await windowsAccounts.List(PortalAccounts.SuperAdmin,ct)).Single();
Check(winPending.PendingIssuer==WindowsSignIn.Issuer&&winPending.PendingSubject=="S-1-5-21-100-200-300-1001","Windows SID approval request");
var winApproved=await windowsAccounts.Approve(winPending.Id,winPending.Revision,PortalAccounts.SuperAdmin,ct);
var winSession=await windowsAccounts.LoginWindows(@"CORP\alice","S-1-5-21-100-200-300-1001",ct);
Check((await windowsAccounts.Verify(winSession.Token,ct))?.Id==winUser.Id,"Windows session maps to named user");
Check((await windowsAccounts.Verify(winSession.Token,ct))?.IsSuperAdmin==false,"Windows users cannot become super admin");
await RejectAsync(async()=>await windowsAccounts.LoginWindows(@"CORP\alice","S-1-5-21-100-200-300-9999",ct),403);
var renamed=await windowsAccounts.LoginWindows(@"CORP\renamed","S-1-5-21-100-200-300-1001",ct);
Check(renamed.User.Id==winUser.Id,"Windows account rename retains SID binding");
await windowsAccounts.Logout(renamed.Token,ct,winUser.Id);Check(await windowsAccounts.Verify(renamed.Token,ct)==null,"Windows logout revokes session");
var winDisabled=await windowsAccounts.Save(winApproved.Id,new(winApproved.Username,winApproved.DisplayName,winApproved.Role,winApproved.Desks,false,false,winApproved.Revision),PortalAccounts.SuperAdmin,ct);
Check(await windowsAccounts.Verify(winSession.Token,ct)==null,"Windows disable immediately revokes session");
await windowsAccounts.Save(winDisabled.Id,new(winDisabled.Username,winDisabled.DisplayName,winDisabled.Role,winDisabled.Desks,false,true,winDisabled.Revision),PortalAccounts.SuperAdmin,ct);
Check(await windowsAccounts.Verify(winSession.Token,ct)==null,"Re-enable does not revive revoked sessions");
Console.WriteLine("Passed: Windows domain/SID guards, same-origin login, approval, stable SID identity, local-admin isolation, logout and irreversible session revocation on disable.");

var deskDefaults=await windowsAccounts.ListDesks(PortalAccounts.SuperAdmin,ct);
Check(deskDefaults.Length==3,"existing desks seeded without migration");
var customDesk=await windowsAccounts.SaveDesk(null,new("Regional operations",["egypt","gcc"],""),PortalAccounts.SuperAdmin,ct);
await RejectAsync(()=>windowsAccounts.SaveDesk(null,new("Regional operations",["egypt"],""),PortalAccounts.SuperAdmin,ct),409);
await RejectAsync(()=>windowsAccounts.SaveDesk(null,new("Invalid",["all"],""),PortalAccounts.SuperAdmin,ct),400);
await RejectAsync(()=>windowsAccounts.ListDesks(winSession.User,ct),403);
await RejectAsync(()=>windowsAccounts.SaveDesk(null,new("Unauthorized",["egypt"],""),winSession.User,ct),403);
var deskUser=(await windowsAccounts.List(PortalAccounts.SuperAdmin,ct)).Single();
deskUser=await windowsAccounts.Save(deskUser.Id,new(deskUser.Username,deskUser.DisplayName,deskUser.Role,[customDesk.Id],false,true,deskUser.Revision),PortalAccounts.SuperAdmin,ct);
var deskSession=await windowsAccounts.LoginWindows(@"CORP\alice","S-1-5-21-100-200-300-1001",ct);
Check(deskSession.User.Desks.SequenceEqual(new[]{"egypt","gcc"}),"custom desk resolves only verified scopes for gateway");
await RejectAsync(()=>windowsAccounts.DeleteDesk(customDesk.Id,customDesk.Revision,PortalAccounts.SuperAdmin,ct),409);
var renamedDesk=await windowsAccounts.SaveDesk(customDesk.Id,new("Operations",["egypt"],customDesk.Revision),PortalAccounts.SuperAdmin,ct);
Check((await windowsAccounts.Verify(deskSession.Token,ct))!.Desks.SequenceEqual(new[]{"egypt"}),"desk permission reduction applies to existing sessions");
await RejectAsync(()=>windowsAccounts.SaveDesk(customDesk.Id,new("Stale",["saudi"],customDesk.Revision),PortalAccounts.SuperAdmin,ct),409);
await RejectAsync(()=>windowsAccounts.Save(deskUser.Id,new(deskUser.Username,deskUser.DisplayName,deskUser.Role,["missing"],false,true,deskUser.Revision),PortalAccounts.SuperAdmin,ct),400);
await windowsAccounts.Save(deskUser.Id,new(deskUser.Username,deskUser.DisplayName,deskUser.Role,["egypt"],false,true,deskUser.Revision),PortalAccounts.SuperAdmin,ct);
await windowsAccounts.DeleteDesk(customDesk.Id,renamedDesk.Revision,PortalAccounts.SuperAdmin,ct);
Check(!(await windowsAccounts.ListDesks(PortalAccounts.SuperAdmin,ct)).Any(d=>d.Id==customDesk.Id),"unassigned desk deleted");
Console.WriteLine("Passed: desk CRUD, scope validation, super-admin boundary, duplicate/stale writes, assignment protection and immediate effective-scope changes.");

new LdapSettings("dc01.company.example","CORP","DC=company,DC=example").Validate();
Check(LdapSignIn.AccountName(@"CORP\username","CORP")=="username","AD domain username parsed");
Check(LdapSignIn.AccountName("username","CORP")=="username","short AD username parsed");
Reject(()=>LdapSignIn.AccountName(@"another\username","CORP"));
Reject(()=>LdapSignIn.AccountName("username*)(objectClass=*)","CORP"));
Reject(()=>LdapSignIn.AccountName("","CORP"));
Check(LdapSignIn.EscapeFilter("a*(b)\\\0")==@"a\2a\28b\29\5c\00","LDAP filter escaped");
LdapSignIn.ValidateTransport(true,"https://localhost:7443","https://localhost:7443","1");
await RejectAsync(()=>Task.Run(()=>LdapSignIn.ValidateTransport(false,"http://localhost","http://localhost","1")),403);
await RejectAsync(()=>Task.Run(()=>LdapSignIn.ValidateTransport(true,"https://evil.test","https://localhost:7443","1")),403);
await RejectAsync(()=>Task.Run(()=>LdapSignIn.ValidateTransport(true,"https://localhost:7443","https://localhost:7443",null)),403);
var directoryConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:Ldap:Server"]="dc01.company.example",["Authentication:Ldap:Domain"]="CORP",["Authentication:Ldap:BaseDn"]="DC=company,DC=example"}).Build();
var directoryService=new LdapSignIn(directoryConfig,windowsAccounts);
await RejectAsync(async()=>await directoryService.Login(new("username",""),ct),400);
Console.WriteLine("Passed: LDAPS FQDN settings, domain identity, filter escaping, empty-password rejection, HTTPS and same-origin requirements. Live TLS/bind requires the Windows AD environment.");

void BadFolder(Action action){try{action();}catch(Exception e) when(e is InvalidOperationException or CryptographicException){return;}throw new Exception("Expected invalid certificate-folder rejection.");}
X509Certificate2 TestCertificate(string name,bool ca,bool serverAuth,int expiresDays=30){
    using var key=RSA.Create(2048);
    var request=new CertificateRequest("CN="+name,key,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1);
    request.CertificateExtensions.Add(new X509BasicConstraintsExtension(ca,false,0,true));
    request.CertificateExtensions.Add(new X509KeyUsageExtension(ca?X509KeyUsageFlags.KeyCertSign|X509KeyUsageFlags.DigitalSignature:X509KeyUsageFlags.DigitalSignature,true));
    request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection{new Oid(serverAuth?"1.3.6.1.5.5.7.3.1":"1.3.6.1.5.5.7.3.2")},true));
    var san=new SubjectAlternativeNameBuilder();san.AddDnsName(name);request.CertificateExtensions.Add(san.Build());
    using var signed=request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(expiresDays<0?-30:-1),DateTimeOffset.UtcNow.AddDays(expiresDays));
    return X509CertificateLoader.LoadCertificate(signed.Export(X509ContentType.Cert));
}
var certFolder=Path.Combine(Path.GetTempPath(),"dma-ca-tests-"+Guid.NewGuid());Directory.CreateDirectory(certFolder);
try{
    BadFolder(()=>{using var empty=LdapCertificateTrust.Load(certFolder);});
    using var root=TestCertificate("dc01.example.test",true,true);
    File.WriteAllBytes(Path.Combine(certFolder,"root.cer"),root.RawData);
    using(var trust=LdapCertificateTrust.Load(certFolder)){
        Check(trust.Validate(root,"dc01.example.test"),"Custom root trust validates matching server-auth certificate");
        Check(!trust.Validate(root,"wrong.example.test"),"Wrong hostname rejected");
        using var unknown=TestCertificate("dc01.example.test",true,true);Check(!trust.Validate(unknown,"dc01.example.test"),"Same-name untrusted root rejected");
    }
    using(var clientOnly=TestCertificate("dc01.example.test",true,false)){
        File.WriteAllBytes(Path.Combine(certFolder,"root.cer"),clientOnly.RawData);
        using var trust=LdapCertificateTrust.Load(certFolder);Check(!trust.Validate(clientOnly,"dc01.example.test"),"Server-auth EKU required");
    }
    using(var expired=TestCertificate("dc01.example.test",true,true,-1)){
        File.WriteAllBytes(Path.Combine(certFolder,"root.cer"),expired.RawData);
        using var trust=LdapCertificateTrust.Load(certFolder);Check(!trust.Validate(expired,"dc01.example.test"),"Expired trust certificate rejected");
    }
    File.WriteAllText(Path.Combine(certFolder,"root.cer"),root.ExportCertificatePem());
    using(var trust=LdapCertificateTrust.Load(certFolder))Check(trust.Validate(root,"dc01.example.test"),"PEM CA supported");
    using(var leaf=TestCertificate("dc01.example.test",false,true)){
        File.WriteAllBytes(Path.Combine(certFolder,"root.cer"),leaf.RawData);
        BadFolder(()=>{using var invalid=LdapCertificateTrust.Load(certFolder);});
    }
    File.WriteAllText(Path.Combine(certFolder,"root.cer"),"-----BEGIN PRIVATE KEY-----\ninvalid\n-----END PRIVATE KEY-----");
    BadFolder(()=>{using var invalid=LdapCertificateTrust.Load(certFolder);});
}finally{Directory.Delete(certFolder,true);}
Console.WriteLine("Passed: folder CA trust, DER/PEM loading, empty/leaf/private-key rejection, exact anchor, hostname, expiry and server-auth EKU validation. Live Windows LDAPS and corporate revocation access remain host checks.");

PortalAccounts.ValidateBootstrapPassword("superadmin12",true,true);
Reject(()=>PortalAccounts.ValidateBootstrapPassword("superadmin12",false,true));
Reject(()=>PortalAccounts.ValidateBootstrapPassword("superadmin12",true,false));
Reject(()=>PortalAccounts.ValidateBootstrapPassword("other-short",true,true));
Reject(()=>PortalAccounts.ValidatePassword("superadmin12"));
Console.WriteLine("Passed: explicit development-only bootstrap password; production and password-change policy remain strong.");

var hintConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Authentication:Ldap:LocalUsernameHint"]="CORP\\tester",["Authentication:Ldap:Domain"]="CORP"}).Build();
Check(LocalLdapUsername.ForClient(hintConfig,true,true,System.Net.IPAddress.Loopback)=="CORP\\tester","local LDAP username hint");
Check(LocalLdapUsername.ForClient(hintConfig,false,true,System.Net.IPAddress.Loopback)==null,"no production username hint");
Check(LocalLdapUsername.ForClient(hintConfig,true,true,System.Net.IPAddress.Parse("192.0.2.10"))==null,"no remote username hint");
Check(LocalLdapUsername.ForClient(hintConfig,true,false,System.Net.IPAddress.Loopback)==null,"no non-LDAP username hint");
Console.WriteLine("Passed: LDAP username hint restricted to development loopback clients.");

Check(OrdersService.SortSql("orderId","desc")=="o.OrderID DESC","unique default order sort");
Check(OrdersService.SortSql("market","asc")=="[marketId] ASC, o.OrderID DESC","selected market sort alias");
Console.WriteLine("Passed: unique Orders sort columns and selected market alias.");


var stateFolder=Path.Combine(Path.GetTempPath(),"efg-native-json-"+Guid.NewGuid());
try{
 var jsonConfig=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{["Portal:StateDirectory"]=stateFolder,["Authentication:SuperAdmin:InitialPassword"]="JSON-test-long-passphrase!"}).Build();
 var jsonDb=new SqlDatabase(jsonConfig);var jsonAccounts=new PortalAccounts(jsonDb,jsonConfig);await jsonAccounts.Bootstrap(ct);
 var jsonToken=await jsonAccounts.Login(new("admin","JSON-test-long-passphrase!"),ct);
 var desk=await jsonAccounts.SaveDesk(null,new("Global operations",["egypt","gcc"],""),PortalAccounts.SuperAdmin,ct);
 var restartedAccounts=new PortalAccounts(jsonDb,jsonConfig);Check((await restartedAccounts.Verify(jsonToken,ct))?.IsSuperAdmin==true,"JSON session survives restart");Check((await restartedAccounts.ListDesks(PortalAccounts.SuperAdmin,ct)).Any(item=>item.Id==desk.Id),"JSON desks survive restart");
 Check(!File.ReadAllText(Path.Combine(stateFolder,"accounts.json")).Contains("JSON-test-long-passphrase!"),"JSON never stores plaintext administrator passwords");
 var settings=new SettingsStore(jsonDb,jsonConfig);await settings.Update("user-one",new JsonObject{["monitoringView"]=new JsonObject{["search"]="saved broker"}},ct);Check((await new SettingsStore(jsonDb,jsonConfig).Read("user-one",ct))["monitoringView"]?["search"]?.GetValue<string>()=="saved broker","JSON user settings survive restart");Check((await settings.Read("user-two",ct))["monitoringView"]?["search"]?.GetValue<string>()!="saved broker","JSON preferences remain user isolated");
 var readiness=new MarketReadiness(jsonDb,jsonConfig);var phase=await readiness.Update(1,new("open","pass","pass","pass","operator verified","0"),PortalAccounts.SuperAdmin,ct);Check((await new MarketReadiness(jsonDb,jsonConfig).Read(ct)).Single(item=>item.MarketId==1).Revision==phase.Revision,"JSON readiness survives restart");await RejectAsync(()=>readiness.Update(1,new("closed","pass","pass","pass","stale","0"),PortalAccounts.SuperAdmin,ct),409);
 var jsonScheduleStore=new MarketSchedules(jsonDb,jsonConfig);var marketSchedule=await jsonScheduleStore.Update(1,MarketSchedules.Default(1) with {Notes="Persistent schedule"},PortalAccounts.SuperAdmin,ct);Check((await new MarketSchedules(jsonDb,jsonConfig).Read(ct)).Single(item=>item.MarketId==1).Revision==marketSchedule.Revision,"JSON schedules survive restart");
 var counter1=new NativeJsonState<Dictionary<string,int>>(jsonConfig,"concurrency",()=>new());var counter2=new NativeJsonState<Dictionary<string,int>>(jsonConfig,"concurrency",()=>new());await Task.WhenAll(Enumerable.Range(0,10).Select(i=>(i%2==0?counter1:counter2).Access(true,state=>state["count"]=state.GetValueOrDefault("count")+1,ct)));Check(await counter1.Access(false,state=>state["count"],ct)==10,"JSON serializes independent instances");
 var damaged=Path.Combine(stateFolder,"concurrency.json");File.WriteAllText(damaged,"{}");try{await counter1.Access(false,state=>state.Count,ct);throw new Exception("Corrupt JSON accepted");}catch(KeyNotFoundException){}catch(System.Text.Json.JsonException){}
 Check(File.Exists(Path.Combine(stateFolder,"accounts.json.backup.json")),"JSON previous version backup retained");
 if(!OperatingSystem.IsWindows())Check(File.GetUnixFileMode(Path.Combine(stateFolder,"accounts.json"))==(UnixFileMode.UserRead|UnixFileMode.UserWrite),"JSON state file remains private");
}finally{if(Directory.Exists(stateFolder))Directory.Delete(stateFolder,true);}
PortalAccounts.ValidateBootstrapPassword("admin123",true,true);Reject(()=>PortalAccounts.ValidateBootstrapPassword("admin123",false,true));Reject(()=>PortalAccounts.ValidateBootstrapPassword("admin123",true,false));
Console.WriteLine("Passed: private JSON accounts/desks/sessions/settings/readiness/schedules survive restart, user isolation, concurrent writes, revisions, backups, corruption detection and development-only admin123 policy.");
