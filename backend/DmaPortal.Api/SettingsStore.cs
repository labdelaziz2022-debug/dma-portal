using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using Microsoft.Data.SqlClient;
using System.Data;
namespace DmaPortal.Api;
public sealed class SettingsStore(SqlDatabase database, IConfiguration config)
{
    private readonly NativeJsonState<Dictionary<string,JsonObject>>? jsonState=NativeJsonState<Dictionary<string,JsonObject>>.Configured(config)?new(config,"user-settings",()=>new()):null;
    private readonly ConcurrentDictionary<string, JsonObject> memory = new();
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool SqlEnabled => !string.IsNullOrWhiteSpace(config.GetConnectionString("Portal"));
    private async Task Import(CancellationToken ct){if(jsonState is not null&&SqlEnabled)await jsonState.ImportIfMissing(async()=>{var rows=await database.Query("Portal","SELECT UserId,Payload FROM portal.UserSettings",new Dictionary<string,object?>(),ct);return rows.ToDictionary(row=>(string)row["UserId"]!,row=>JsonNode.Parse((string)row["Payload"]!)!.AsObject());},ct);}
    public async Task<JsonObject> Read(string userId, CancellationToken ct)
    {
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(false,state=>state.TryGetValue(userId,out var saved)?(JsonObject)saved.DeepClone():Responses.SettingsDefaults(),ct);
        if (!SqlEnabled) return memory.TryGetValue(userId, out var value) ? (JsonObject)value.DeepClone() : Responses.SettingsDefaults();
        var rows = await database.Query("Portal", "SELECT Payload FROM portal.UserSettings WHERE UserId = @UserId", new Dictionary<string, object?> { ["UserId"] = userId }, ct);
        return rows.Count == 0 ? Responses.SettingsDefaults() : JsonNode.Parse((string)rows[0]["Payload"]!)!.AsObject();
    }
    public async Task<JsonObject> Update(string userId, JsonObject patch, CancellationToken ct)
    {
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(true,state=>{var value=Merge(state.TryGetValue(userId,out var saved)?(JsonObject)saved.DeepClone():Responses.SettingsDefaults(),patch);state[userId]=(JsonObject)value.DeepClone();return value;},ct,userId,"settings.update");
        if (!SqlEnabled) {
            await gate.WaitAsync(ct);
            try { var value = Merge(await Read(userId, ct), patch); memory[userId] = (JsonObject)value.DeepClone(); return value; } finally { gate.Release(); }
        }
        await using var connection = await database.Open("Portal", ct);
        using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        using var read = new SqlCommand("SELECT Payload FROM portal.UserSettings WITH (UPDLOCK, HOLDLOCK) WHERE UserId=@UserId", connection, transaction);
        read.Parameters.Add("@UserId", SqlDbType.NVarChar, 200).Value = userId;
        var existing = await read.ExecuteScalarAsync(ct);
        var merged = Merge(existing is string json ? JsonNode.Parse(json)!.AsObject() : Responses.SettingsDefaults(), patch);
        using var write = new SqlCommand("UPDATE portal.UserSettings SET Payload=@Payload, UpdatedAtUtc=SYSUTCDATETIME() WHERE UserId=@UserId; IF @@ROWCOUNT=0 INSERT portal.UserSettings(UserId,Payload) VALUES (@UserId,@Payload); INSERT portal.AuditLog(ActorId,Action,EntityKey) VALUES (@UserId,'settings.update',@UserId);", connection, transaction);
        write.Parameters.Add("@UserId", SqlDbType.NVarChar, 200).Value = userId;
        write.Parameters.Add("@Payload", SqlDbType.NVarChar, -1).Value = merged.ToJsonString();
        await write.ExecuteNonQueryAsync(ct); await transaction.CommitAsync(ct); return merged;
    }
    public static JsonObject Merge(JsonObject value, JsonObject patch)
    {
        foreach (var (key, node) in patch) {
            if (key is not ("autoRefresh" or "monitoringView" or "savedViews" or "investigationItems")) throw new ApiException(400, "Unknown settings field.");
            if (node is null) throw new ApiException(400, "Settings fields cannot be null.");
            if (key is "savedViews" or "investigationItems") {
                if (node is not JsonArray items || items.Count > 100) throw new ApiException(400, "Invalid settings list.");
                foreach (var item in items) {
                    var path = item?["path"]?.GetValue<string>() ?? "";
                    if (!path.StartsWith('/') || path.StartsWith("//") || path.Contains('\\') || path.Any(char.IsControl)) throw new ApiException(400, "Saved links must be internal paths.");
                }
            } else if (node is not JsonObject) throw new ApiException(400, "Invalid settings object.");
            value[key] = node.DeepClone();
        }
        value["updatedAtUtc"] = DateTimeOffset.UtcNow.ToString("O"); return value;
    }
}
