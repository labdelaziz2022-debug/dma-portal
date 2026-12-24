using System.Data;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Options;
namespace DmaPortal.Api;

public sealed record DirectoryAccount(string Id,string Username,string DisplayName,string Role,string[] Desks,bool CanRevealNin,bool Enabled,string? Issuer,string? Subject,string? PendingIssuer,string? PendingSubject,string? PendingName,string Revision,MarketAccess? Access=null);
public sealed record AccountEdit(string Username,string DisplayName,string Role,string[] Desks,bool CanRevealNin,bool Enabled,string Revision,string? PortalPassword=null,MarketAccess? Access=null);
public sealed record PortalDesk(string Id,string Name,string[] Scopes,string Revision);
public sealed record DeskEdit(string Name,string[] Scopes,string Revision);
public sealed record AdminLogin(string Username,string Password);
public sealed record PasswordChange(string CurrentPassword,string NewPassword);
public sealed record AccountSession(string Hash,DateTimeOffset Expires,string UserId="local-superadmin");
public sealed record AccountAudit(string Actor,string Operation,string Entity,DateTimeOffset AtUtc);
public sealed record PortalCredential(string Hash,int Failures=0,DateTimeOffset? LockedUntil=null);
public sealed class AccountState {
    public Dictionary<string,PortalCredential> Credentials {get;set;}=[];
    public bool LocalTestAdmin {get;set;}
    public List<AccountAudit> Audit {get;set;}=[];
    public string? AdminUsername {get;set;}
    public string? PasswordHash {get;set;}
    public int Failures {get;set;}
    public DateTimeOffset? LockedUntil {get;set;}
    public List<AccountSession> Sessions {get;set;}=[];
    public List<PortalDesk> Desks {get;set;}=DefaultDesks();
    public static List<PortalDesk> DefaultDesks()=>[new("egypt","Egypt",["egypt"],"initial"),new("saudi","Saudi",["saudi"],"initial"),new("gcc","GCC",["gcc"],"initial")];
    public List<DirectoryAccount> Users {get;set;}=[];
}
public sealed class PortalAccounts(SqlDatabase db,IConfiguration config,IHostEnvironment? environment=null) {
    private readonly SemaphoreSlim gate=new(1,1);
    private AccountState memory=new();
    private readonly NativeJsonState<AccountState>? jsonState=NativeJsonState<AccountState>.Configured(config)?new(config,"accounts",()=>new()):null;
    private readonly PasswordHasher<string> hasher=new(Options.Create(new PasswordHasherOptions {IterationCount=210000}));
    private bool SqlEnabled=>!string.IsNullOrWhiteSpace(config.GetConnectionString("Portal"));
    public static readonly PortalUser SuperAdmin=new("local-superadmin","","admin",["egypt","saudi","gcc"],true,"Super administrator",true);
    public static void RequireSuper(PortalUser user) { if(!user.IsSuperAdmin || user.Id!=SuperAdmin.Id) throw new ApiException(403,"Super administrator access required."); }
    // One SQL row serializes account changes across API instances; reads never expose password/session hashes.
    private async Task<T> Access<T>(bool write,Func<AccountState,T> action,string actor,string operation,CancellationToken ct,string entity="accounts") {
        await gate.WaitAsync(ct);
        try {
            if(jsonState is not null){
                if(SqlEnabled)await jsonState.ImportIfMissing(async()=>{var rows=await db.Query("Portal","SELECT Payload FROM portal.AccountRegistry WHERE Id=1",new Dictionary<string,object?>(),ct);return rows.Count==0?new AccountState():JsonSerializer.Deserialize<AccountState>((string)rows[0]["Payload"]!)??throw new InvalidOperationException("Invalid account registry.");},ct);
                return await jsonState.Access(write,state=>{if(state.LocalTestAdmin&&environment?.IsDevelopment()!=true)throw new InvalidOperationException("A local test administrator cannot run in Production. Rotate its password in Development before deploying.");var result=action(state);if(write){state.Audit.Add(new(actor,operation,entity,DateTimeOffset.UtcNow));state.Audit=state.Audit.TakeLast(2000).ToList();}return result;},ct,actor,operation);
            }
            if(!SqlEnabled) {
                var copy=JsonSerializer.Deserialize<AccountState>(JsonSerializer.Serialize(memory))!;
                if(copy.LocalTestAdmin&&environment?.IsDevelopment()!=true)throw new InvalidOperationException("Local test administrator is disabled in Production.");var result=action(copy); if(write) memory=copy; return result;
            }
            await using var connection=await db.Open("Portal",ct);
            using var tx=(SqlTransaction)await connection.BeginTransactionAsync(write?IsolationLevel.Serializable:IsolationLevel.ReadCommitted,ct);
            using var read=new SqlCommand("SELECT Payload FROM portal.AccountRegistry "+(write?"WITH (UPDLOCK,HOLDLOCK) ":"")+"WHERE Id=1",connection,tx);
            var json=await read.ExecuteScalarAsync(ct);
            var state=json is string payload?JsonSerializer.Deserialize<AccountState>(payload)!:new AccountState();
            if(state.LocalTestAdmin&&environment?.IsDevelopment()!=true)throw new InvalidOperationException("Local test administrator is disabled in Production.");var resultSql=action(state);
            if(write) {
                using var save=new SqlCommand("UPDATE portal.AccountRegistry SET Payload=@Payload WHERE Id=1; IF @@ROWCOUNT=0 INSERT portal.AccountRegistry(Id,Payload) VALUES(1,@Payload); INSERT portal.AuditLog(ActorId,Action,EntityKey) VALUES(@Actor,@Action,@Entity);",connection,tx);
                save.Parameters.Add("@Payload",SqlDbType.NVarChar,-1).Value=JsonSerializer.Serialize(state);
                save.Parameters.Add("@Actor",SqlDbType.NVarChar,200).Value=actor;
                save.Parameters.Add("@Action",SqlDbType.NVarChar,100).Value=operation;
                save.Parameters.Add("@Entity",SqlDbType.NVarChar,200).Value=entity;
                await save.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct); return resultSql;
        } finally {gate.Release();}
    }
    public async Task Bootstrap(CancellationToken ct) {
        var password=config["Authentication:SuperAdmin:InitialPassword"];
        if(string.IsNullOrEmpty(password)) return;
        ValidateBootstrapPassword(password,environment?.IsDevelopment()==true,config.GetValue<bool>("Authentication:SuperAdmin:AllowLocalTestPassword"));
        var username=config["Authentication:SuperAdmin:Username"]??"admin";
        if(username.Length is <3 or >100 || username.Any(char.IsWhiteSpace))throw new InvalidOperationException("Invalid super administrator username.");
        await Access(true,state=>{if(state.PasswordHash is null){state.AdminUsername=username;state.PasswordHash=hasher.HashPassword(username,password);state.LocalTestAdmin=environment?.IsDevelopment()==true&&config.GetValue<bool>("Authentication:SuperAdmin:AllowLocalTestPassword")&&(password is "admin123" or "superadmin12");}return true;},"bootstrap","accounts.bootstrap",ct);
    }
    public static void ValidateBootstrapPassword(string? value,bool development,bool allowLocalTestPassword) {
        if(development && allowLocalTestPassword && value is "superadmin12" or "admin123")return;
        ValidatePassword(value);
    }
    public static void ValidatePassword(string? value) { if(value is null || value.Length is <14 or >128)throw new ApiException(400,"Use a password or passphrase of 14–128 characters."); }
    private static string Hash(string token)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    public Task<bool> Ready(CancellationToken ct)=>Access(false,state=>state.PasswordHash is not null,"","",ct);
    public Task<bool> IsAdministratorUsername(string username,CancellationToken ct)=>Access(false,state=>(string.Equals(username.Trim(),state.AdminUsername??config["Authentication:SuperAdmin:Username"]??"admin",StringComparison.OrdinalIgnoreCase)||string.Equals(username.Trim(),"admin",StringComparison.OrdinalIgnoreCase)),"","",ct);
    public async Task<string> Login(AdminLogin login,CancellationToken ct) {
        if(login.Username is null || login.Password is null || login.Username.Length>100 || login.Password.Length>128)throw new ApiException(401,"Invalid credentials or temporarily locked account.");
        var token="local_"+Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var ok=await Access(true,state=>{
            if(state.PasswordHash is null)return false;
            if(state.LockedUntil>DateTimeOffset.UtcNow)return false;
            var valid=hasher.VerifyHashedPassword(state.AdminUsername!,state.PasswordHash,login.Password)!=PasswordVerificationResult.Failed;
            if(!valid || !string.Equals(login.Username,state.AdminUsername,StringComparison.OrdinalIgnoreCase)&&!string.Equals(login.Username,"admin",StringComparison.OrdinalIgnoreCase)) {
                if(++state.Failures>=5){state.LockedUntil=DateTimeOffset.UtcNow.AddMinutes(15);state.Failures=0;}return false;
            }
            state.Failures=0;state.LockedUntil=null;
            state.Sessions=state.Sessions.Where(s=>s.Expires>DateTimeOffset.UtcNow && s.UserId!=SuperAdmin.Id).Concat(state.Sessions.Where(s=>s.Expires>DateTimeOffset.UtcNow&&s.UserId==SuperAdmin.Id).TakeLast(9)).ToList();
            state.Sessions.Add(new(Hash(token),DateTimeOffset.UtcNow.AddHours(8)));return true;
        },"local-superadmin","accounts.login-attempt",ct);
        if(!ok)throw new ApiException(401,"Invalid credentials or temporarily locked account.");return token;
    }
    private const string LocalIssuer="dma:portal-password";
    public Task<bool> HasPortalName(string username,CancellationToken ct)=>Access(false,s=>
        s.Users.Any(u=>u.Issuer==LocalIssuer&&u.Username.Equals("portal:"+username,StringComparison.OrdinalIgnoreCase)),"","",ct);
    public async Task<(string Token,PortalUser User)> LoginPortal(AdminLogin login,CancellationToken ct) {
        if(!login.Username.StartsWith("portal:",StringComparison.OrdinalIgnoreCase))login=login with {Username="portal:"+login.Username};
        var token="local_"+Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var user=await Access<PortalUser?>(true,s=>{
            var u=s.Users.SingleOrDefault(x=>x.Issuer==LocalIssuer&&x.Enabled&&x.Username.Equals(login.Username,StringComparison.OrdinalIgnoreCase));
            var now=DateTimeOffset.UtcNow;
            if(u is null||!s.Credentials.TryGetValue(u.Id,out var credential)||credential.LockedUntil>now)return null;
            if(hasher.VerifyHashedPassword(u.Id,credential.Hash,login.Password)==PasswordVerificationResult.Failed){
                s.Credentials[u.Id]=credential.Failures>=4?new(credential.Hash,0,now.AddMinutes(15)):new(credential.Hash,credential.Failures+1);
                return null;
            }
            s.Credentials[u.Id]=new(credential.Hash);
            s.Sessions=s.Sessions.Where(x=>x.Expires>now&&x.UserId!=u.Id).Concat(s.Sessions.Where(x=>x.Expires>now&&x.UserId==u.Id).TakeLast(4)).ToList();
            s.Sessions.Add(new(Hash(token),now.AddHours(8),u.Id));
            return new PortalUser(u.Id,u.Username,u.Role,EffectiveDesks(s,u.Desks),u.CanRevealNin,u.DisplayName,false,u.Access);
        },"portal-user","accounts.portal-login",ct,login.Username);
        if(user is null)throw new ApiException(401,"Invalid credentials or temporarily locked account.");
        return(token,user);
    }
    public Task<PortalUser?> Verify(string token,CancellationToken ct) {
        if(!((token.Length==70&&token.StartsWith("local_",StringComparison.Ordinal))||(token.Length==72&&token.StartsWith("windows_",StringComparison.Ordinal))))return Task.FromResult<PortalUser?>(null);
        return Access(false,s=>{
            var session=s.Sessions.SingleOrDefault(x=>x.Hash==Hash(token)&&x.Expires>DateTimeOffset.UtcNow);
            if(session is null)return null;
            if(session.UserId==SuperAdmin.Id)return token.StartsWith("local_",StringComparison.Ordinal)?SuperAdmin:null;
            var u=s.Users.SingleOrDefault(u=>u.Id==session.UserId&&u.Enabled&&u.Subject is not null&&(token.StartsWith("local_",StringComparison.Ordinal)?u.Issuer==LocalIssuer&&s.Credentials.ContainsKey(u.Id):u.Issuer==WindowsSignIn.Issuer));
            return u is null?null:new PortalUser(u.Id,u.Username,u.Role,EffectiveDesks(s,u.Desks),u.CanRevealNin,u.DisplayName,false,u.Access);
        },"","",ct);
    }
    public Task<bool> Logout(string token,CancellationToken ct,string actor="local-superadmin")=>Access(true,s=>{s.Sessions.RemoveAll(x=>x.Hash==Hash(token));return true;},actor,"accounts.logout",ct);
    public async Task<(string Token,PortalUser User)> LoginWindows(string name,string sid,CancellationToken ct,string source="windows") {
        WindowsSignIn.Validate(name,sid,config.GetSection("Authentication:Windows:AllowedDomains").Get<string[]>()??[]);
        var user=await ResolveIdentity(WindowsSignIn.Issuer,sid,name,name,ct);
        var token="windows_"+Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await Access(true,s=>{
            if(!s.Users.Any(u=>u.Id==user.Id&&u.Enabled&&u.Subject==sid&&u.Issuer==WindowsSignIn.Issuer))throw new ApiException(403,"Portal access changed. Sign in again.");
            s.Sessions=s.Sessions.Where(x=>x.Expires>DateTimeOffset.UtcNow&&x.UserId!=user.Id).Concat(s.Sessions.Where(x=>x.Expires>DateTimeOffset.UtcNow&&x.UserId==user.Id).TakeLast(4)).ToList();
            s.Sessions.Add(new(Hash(token),DateTimeOffset.UtcNow.AddHours(8),user.Id));return true;
        },user.Id,source=="ldap"?"accounts.ldap-login":"accounts.windows-login",ct);
        return(token,user);
    }
    public async Task ChangePassword(PasswordChange change,PortalUser user,CancellationToken ct) {
        RequireSuper(user);ValidatePassword(change.NewPassword);
        if(change.CurrentPassword is null || change.CurrentPassword.Length>128)throw new ApiException(400,"Current password is required.");
        var ok=await Access(true,s=>{
            if(s.LockedUntil>DateTimeOffset.UtcNow)return false;
            if(s.PasswordHash is null || hasher.VerifyHashedPassword(s.AdminUsername!,s.PasswordHash,change.CurrentPassword)==PasswordVerificationResult.Failed){if(++s.Failures>=5){s.LockedUntil=DateTimeOffset.UtcNow.AddMinutes(15);s.Failures=0;}return false;}
            s.PasswordHash=hasher.HashPassword(s.AdminUsername!,change.NewPassword);s.LocalTestAdmin=false;s.Sessions.RemoveAll(x=>x.UserId==SuperAdmin.Id);s.Failures=0;s.LockedUntil=null;return true;
        },user.Id,"accounts.password-change",ct);
        if(!ok)throw new ApiException(400,"Current password invalid or account temporarily locked.");
    }
    public Task<PortalUser[]> Team(CancellationToken ct)=>Access(false,s=>s.Users.Where(u=>u.Enabled&&u.Subject is not null).Select(u=>new PortalUser(u.Id,u.Username,u.Role,EffectiveDesks(s,u.Desks),u.CanRevealNin,u.DisplayName,false,u.Access)).Prepend(SuperAdmin).ToArray(),"","",ct);
    private static string[] EffectiveDesks(AccountState state,string[] ids)=>ids.SelectMany(id=>state.Desks.SingleOrDefault(d=>d.Id==id)?.Scopes??[]).Distinct().Order().ToArray();
    public Task<PortalDesk[]> ListDesks(PortalUser actor,CancellationToken ct){RequireSuper(actor);return Access(false,s=>s.Desks.ToArray(),"","",ct);}
    public Task<PortalDesk> SaveDesk(string? id,DeskEdit edit,PortalUser actor,CancellationToken ct){
        RequireSuper(actor);
        if(string.IsNullOrWhiteSpace(edit.Name)||edit.Name.Length>80||edit.Scopes is null||edit.Scopes.Length is <1 or >3||edit.Scopes.Any(scope=>scope is not ("egypt" or "saudi" or "gcc"))||edit.Scopes.Distinct().Count()!=edit.Scopes.Length||edit.Revision is null||edit.Revision.Length>50)throw new ApiException(400,"Provide a desk name and valid access scopes.");
        return Access(true,s=>{
            var old=id is null?null:s.Desks.SingleOrDefault(d=>d.Id==id)??throw new ApiException(404,"Desk not found.");
            if(old is not null&&old.Revision!=edit.Revision)throw new ApiException(409,"Desk changed. Refresh before saving.");
            if(s.Desks.Any(d=>d.Id!=id&&d.Name.Equals(edit.Name.Trim(),StringComparison.OrdinalIgnoreCase)))throw new ApiException(409,"Desk name already exists.");
            if(old is null&&s.Desks.Count>=100)throw new ApiException(400,"Desk limit reached.");
            var next=new PortalDesk(old?.Id??"desk-"+Guid.NewGuid(),edit.Name.Trim(),edit.Scopes,Guid.NewGuid().ToString());
            if(old is not null)s.Desks.Remove(old);s.Desks.Add(next);return next;
        },actor.Id,"accounts.desk-save",ct,id??edit.Name);
    }
    public Task<bool> DeleteDesk(string id,string revision,PortalUser actor,CancellationToken ct){
        RequireSuper(actor);return Access(true,s=>{
            var desk=s.Desks.SingleOrDefault(d=>d.Id==id)??throw new ApiException(404,"Desk not found.");
            if(desk.Revision!=revision)throw new ApiException(409,"Desk changed. Refresh before deleting.");
            if(s.Users.Any(u=>u.Desks.Contains(id)))throw new ApiException(409,"Reassign users from this desk before deleting it.");
            s.Desks.Remove(desk);return true;
        },actor.Id,"accounts.desk-delete",ct,id);
    }
    public Task<DirectoryAccount[]> List(PortalUser actor,CancellationToken ct) {RequireSuper(actor);return Access(false,s=>s.Users.ToArray(),"","",ct);}
    public Task<DirectoryAccount> Save(string? id,AccountEdit edit,PortalUser actor,CancellationToken ct) {
        RequireSuper(actor);
        if(edit.Access is {} a){
            if(a.screens is null || a.markets is null || a.cancelMarkets is null || a.screens.Length>40 || a.markets.Length>200 || a.cancelMarkets.Length>200 ||
                a.screens.Any(x=>string.IsNullOrWhiteSpace(x)||x.Length>50||x is "access-control" or "service-management"||(!a.allMarkets && x is not ("orders" or "codes" or "fix-parser" or "tasks"))) ||
                a.markets.Any(x=>x<1)||a.cancelMarkets.Any(x=>x<1||!a.screens.Contains("orders")||(!a.allMarkets&&!a.markets.Contains(x))))throw new ApiException(400,"Invalid screen or market permissions.");
            edit=edit with {Desks=[]};
        }
        if(string.IsNullOrWhiteSpace(edit.Username)||edit.Username.Length>200||edit.Username.Any(char.IsWhiteSpace)||string.IsNullOrWhiteSpace(edit.DisplayName)||edit.DisplayName.Length>200||edit.Role is not ("et_member" or "brokerage_support")||edit.Desks is null||(edit.Access is null&&edit.Desks.Length<1)||edit.Desks.Length>100||edit.Desks.Distinct().Count()!=edit.Desks.Length||edit.Revision is null||edit.Revision.Length>50)throw new ApiException(400,"Provide a name, exact AD username, role and valid desk access.");
        return Access(true,s=>{
            if(edit.Desks.Any(id=>!s.Desks.Any(d=>d.Id==id)))throw new ApiException(400,"Choose desks from the current desk list.");
            var old=id is null?null:s.Users.SingleOrDefault(u=>u.Id==id)??throw new ApiException(404,"User not found.");
            if(old is not null && old.Revision!=edit.Revision)throw new ApiException(409,"User changed. Refresh before saving.");
            if(s.Users.Any(u=>u.Id!=id&&u.Username.Equals(edit.Username,StringComparison.OrdinalIgnoreCase)))throw new ApiException(409,"Username already registered.");
            if(old is null && s.Users.Count>=500)throw new ApiException(400,"Account limit reached.");
            var local=old is null?edit.PortalPassword is not null:old.Issuer==LocalIssuer;
            if(local){
                if(edit.Username.Equals("portal:admin",StringComparison.OrdinalIgnoreCase)||edit.Username.Equals("portal:"+s.AdminUsername,StringComparison.OrdinalIgnoreCase)||!System.Text.RegularExpressions.Regex.IsMatch(edit.Username,@"^portal:[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")||edit.Username.Equals(s.AdminUsername,StringComparison.OrdinalIgnoreCase))
                    throw new ApiException(400,"Choose a portal username with 1–64 letters, numbers, dots, underscores or hyphens.");
                if(edit.PortalPassword is not null){
                    ValidatePassword(edit.PortalPassword);
                    if(string.IsNullOrWhiteSpace(edit.PortalPassword))throw new ApiException(400,"Choose a nonblank password.");
                }
            }else if(edit.PortalPassword is not null||edit.Username.StartsWith("portal:",StringComparison.OrdinalIgnoreCase))
                throw new ApiException(400,"Directory users cannot have portal passwords.");
            // Renaming is display metadata only after binding; disabling revokes access on the next request.
            var next=new DirectoryAccount(old?.Id??"ad-"+Guid.NewGuid(),edit.Username.Trim(),edit.DisplayName.Trim(),edit.Role,edit.Desks,edit.CanRevealNin,edit.Enabled,old?.Issuer,old?.Subject,old?.Username.Equals(edit.Username,StringComparison.OrdinalIgnoreCase)==true?old.PendingIssuer:null,old?.Username.Equals(edit.Username,StringComparison.OrdinalIgnoreCase)==true?old.PendingSubject:null,old?.Username.Equals(edit.Username,StringComparison.OrdinalIgnoreCase)==true?old.PendingName:null,Guid.NewGuid().ToString());
            next=next with {Access=edit.Access};
            if(edit.Access!=null||old?.Access!=null)s.Sessions.RemoveAll(x=>x.UserId==next.Id);
            if(local&&edit.PortalPassword is not null){
                next=next with {Issuer=LocalIssuer,Subject=next.Id};
                s.Credentials[next.Id]=new(hasher.HashPassword(next.Id,edit.PortalPassword));
                s.Sessions.RemoveAll(x=>x.UserId==next.Id);
            }
            if(old is not null)s.Users.Remove(old);if(!next.Enabled)s.Sessions.RemoveAll(x=>x.UserId==next.Id);s.Users.Add(next);return next;
        },actor.Id,"accounts.user-save",ct,id??edit.Username);
    }
    public Task<DirectoryAccount> Approve(string id,string revision,PortalUser actor,CancellationToken ct) {
        RequireSuper(actor);return Access(true,s=>{
            var old=s.Users.SingleOrDefault(u=>u.Id==id)??throw new ApiException(404,"User not found.");
            if(old.Revision!=revision)throw new ApiException(409,"User changed. Refresh before approving.");
            if(old.Subject is not null||old.PendingSubject is null||old.PendingIssuer is null)throw new ApiException(400,"No pending directory identity.");
            if(s.Users.Any(u=>u.Subject==old.PendingSubject&&u.Issuer==old.PendingIssuer))throw new ApiException(409,"Directory identity already registered.");
            var next=old with {Issuer=old.PendingIssuer,Subject=old.PendingSubject,PendingIssuer=null,PendingSubject=null,PendingName=null,Revision=Guid.NewGuid().ToString()};
            s.Users.Remove(old);s.Users.Add(next);return next;
        },actor.Id,"accounts.identity-approve",ct,id);
    }
    public Task<bool> Delete(string id,string revision,PortalUser actor,CancellationToken ct) {
        RequireSuper(actor);return Access(true,s=>{var u=s.Users.SingleOrDefault(x=>x.Id==id)??throw new ApiException(404,"User not found.");if(u.Revision!=revision)throw new ApiException(409,"User changed. Refresh first.");s.Users.Remove(u);s.Credentials.Remove(u.Id);s.Sessions.RemoveAll(x=>x.UserId==u.Id);return true;},actor.Id,"accounts.user-delete",ct,id);
    }
    public Task<PortalUser> ResolveDirectory(ClaimsPrincipal principal,CancellationToken ct) {
        var issuer=principal.FindFirstValue("iss");var subject=principal.FindFirstValue(config["Authentication:DirectorySubjectClaim"]??"sub");
        return ResolveIdentity(issuer,subject,principal.FindFirstValue(config["Authentication:DirectoryUsernameClaim"]??"preferred_username"),principal.FindFirstValue("name"),ct);
    }
    private async Task<PortalUser> ResolveIdentity(string? issuer,string? subject,string? username,string? displayName,CancellationToken ct) {
        if(issuer==LocalIssuer||string.IsNullOrEmpty(issuer)||string.IsNullOrEmpty(subject)||issuer.Length>500||subject.Length>200)throw new ApiException(403,"Directory identity is incomplete.");
        var bound=await Access(false,s=>{var user=s.Users.SingleOrDefault(u=>u.Issuer==issuer&&u.Subject==subject);return user is null?null:user with {Desks=EffectiveDesks(s,user.Desks)};},"","",ct);
        if(bound is not null){if(!bound.Enabled)throw new ApiException(403,"Portal access is disabled.");return new(bound.Id,bound.Username,bound.Role,bound.Desks,bound.CanRevealNin,bound.DisplayName,false,bound.Access);}
        if(!string.IsNullOrEmpty(username)&&username.Length<=200) {
            await Access(true,s=>{
                var pending=s.Users.SingleOrDefault(u=>u.Enabled&&u.Subject is null&&u.Username.Equals(username,StringComparison.OrdinalIgnoreCase));
                if(pending is not null && pending.PendingSubject is null){s.Users.Remove(pending);s.Users.Add(pending with{PendingIssuer=issuer,PendingSubject=subject,PendingName=(displayName??username)[..Math.Min(200,(displayName??username).Length)],Revision=Guid.NewGuid().ToString()});}return true;
            },"directory-signin","accounts.binding-request",ct);
        }
        throw new ApiException(403,"Ask the super administrator to register and approve your directory identity.");
    }
}
