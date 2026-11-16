using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;

namespace DmaPortal.Api;

public sealed record MarketState(int MarketId, string Phase, string Session, string Reference, string Routing,
    string Notes, string? UpdatedAtUtc, string? UpdatedBy, string Revision);
public sealed record MarketStateUpdate(string Phase, string Session, string Reference, string Routing, string Notes, string Revision);

public sealed class MarketReadiness(SqlDatabase database, IConfiguration config)
{
    public static readonly int[] MarketIds = [1, 3, 4, 9, 14, 7, 11, 10];
    private readonly NativeJsonState<Dictionary<int,MarketState>>? jsonState=NativeJsonState<Dictionary<int,MarketState>>.Configured(config)?new(config,"market-readiness",()=>new()):null;
    private readonly Dictionary<int, MarketState> memory = new();
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool SqlEnabled => !string.IsNullOrWhiteSpace(config.GetConnectionString("Portal"));
    public static MarketState Default(int id) => new(id, "unknown", "pending", "pending", "pending", "", null, null, "0");

    private async Task Import(CancellationToken ct){if(jsonState is not null&&SqlEnabled)await jsonState.ImportIfMissing(async()=>{var rows=await database.Query("Portal","SELECT MarketId,Payload FROM portal.MarketReadiness",new Dictionary<string,object?>(),ct);return rows.ToDictionary(row=>Convert.ToInt32(row["MarketId"]),row=>JsonSerializer.Deserialize<MarketState>((string)row["Payload"]!)!);},ct);}
    public async Task<MarketState[]> Read(CancellationToken ct)
    {
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(false,state=>MarketIds.Select(id=>state.GetValueOrDefault(id)??Default(id)).ToArray(),ct);
        if (!SqlEnabled) {
            await gate.WaitAsync(ct);
            try { return MarketIds.Select(id => memory.GetValueOrDefault(id) ?? Default(id)).ToArray(); }
            finally { gate.Release(); }
        }
        var rows = await database.Query("Portal", "SELECT MarketId, Payload FROM portal.MarketReadiness", new Dictionary<string, object?>(), ct);
        var states = rows.ToDictionary(r => Convert.ToInt32(r["MarketId"]), r => JsonSerializer.Deserialize<MarketState>((string)r["Payload"]!)!);
        return MarketIds.Select(id => states.GetValueOrDefault(id) ?? Default(id)).ToArray();
    }

    public static void Validate(int id, MarketStateUpdate update)
    {
        if (!MarketIds.Contains(id)) throw new ApiException(400, "Unknown readiness market.");
        if (!new[] { "unknown", "pre-open", "auction", "open", "closing", "closed", "halted" }.Contains(update.Phase)) throw new ApiException(400, "Invalid market phase.");
        if (new[] { update.Session, update.Reference, update.Routing }.Any(v => !new[] { "pending", "pass", "fail" }.Contains(v))) throw new ApiException(400, "Invalid readiness check.");
        if (update.Notes is null || update.Notes.Length > 500 || update.Revision is null || update.Revision.Length > 50) throw new ApiException(400, "Invalid readiness update.");
    }

    public async Task<MarketState> Update(int id, MarketStateUpdate update, PortalUser user, CancellationToken ct)
    {
        if (user.Role is not ("admin" or "et_member")) throw new ApiException(403, "Only Admin and ET members can update readiness.");
        Validate(id, update);
        var next = new MarketState(id, update.Phase, update.Session, update.Reference, update.Routing, update.Notes.Trim(),
            DateTimeOffset.UtcNow.ToString("O"), (string.IsNullOrWhiteSpace(user.DisplayName) ? user.Id : user.DisplayName), Guid.NewGuid().ToString());
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(true,state=>{var current=state.GetValueOrDefault(id)??Default(id);if(current.Revision!=update.Revision)throw new ApiException(409,"Configuration changed. Refresh before saving.");state[id]=next;return next;},ct,user.Id,"MarketReadiness.update");
        if (!SqlEnabled) {
            await gate.WaitAsync(ct);
            try {
                var current = memory.GetValueOrDefault(id) ?? Default(id);
                if (current.Revision != update.Revision) throw new ApiException(409, "Readiness changed. Refresh before saving.");
                memory[id] = next; return next;
            } finally { gate.Release(); }
        }
        await using var connection = await database.Open("Portal", ct);
        using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        using var read = new SqlCommand("SELECT Payload FROM portal.MarketReadiness WITH (UPDLOCK,HOLDLOCK) WHERE MarketId=@Id", connection, transaction);
        read.Parameters.Add("@Id", SqlDbType.Int).Value = id;
        var existing = await read.ExecuteScalarAsync(ct);
        var state = existing is string json ? JsonSerializer.Deserialize<MarketState>(json)! : Default(id);
        if (state.Revision != update.Revision) throw new ApiException(409, "Readiness changed. Refresh before saving.");
        using var write = new SqlCommand("UPDATE portal.MarketReadiness SET Payload=@Payload WHERE MarketId=@Id; IF @@ROWCOUNT=0 INSERT portal.MarketReadiness(MarketId,Payload) VALUES(@Id,@Payload); INSERT portal.AuditLog(ActorId,Action,EntityKey) VALUES(@Actor,'market.readiness.update',CONVERT(nvarchar(20),@Id));", connection, transaction);
        write.Parameters.Add("@Id", SqlDbType.Int).Value = id;
        write.Parameters.Add("@Payload", SqlDbType.NVarChar, -1).Value = JsonSerializer.Serialize(next);
        write.Parameters.Add("@Actor", SqlDbType.NVarChar, 200).Value = user.Id;
        await write.ExecuteNonQueryAsync(ct); await transaction.CommitAsync(ct); return next;
    }
}
