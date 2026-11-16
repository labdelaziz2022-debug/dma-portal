using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;

namespace DmaPortal.Api;

public sealed record PhaseSlot(string Phase,string Start,string End,string Note,bool Uncertain);
public sealed record ScheduleException(string FromDate,string ToDate,bool Closed,string Reason,PhaseSlot[] Phases);
public sealed record MarketSchedule(int MarketId,string Name,string TimeZone,int[] TradingDays,PhaseSlot[] Phases,
    ScheduleException[] Exceptions,string CalendarReviewedThrough,string SourceUrl,string SourceCheckedOn,string Notes,
    string? UpdatedAtUtc,string? UpdatedBy,string Revision);

public sealed class MarketSchedules(SqlDatabase database, IConfiguration config)
{
    public static readonly int[] MarketIds = [1, 3, 4, 9, 14, 7, 11, 10];
    private readonly NativeJsonState<Dictionary<int,MarketSchedule>>? jsonState=NativeJsonState<Dictionary<int,MarketSchedule>>.Configured(config)?new(config,"market-schedules",()=>new()):null;
    private readonly Dictionary<int, MarketSchedule> memory = new();
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool SqlEnabled => !string.IsNullOrWhiteSpace(config.GetConnectionString("Portal"));
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly MarketSchedule[] Defaults = LoadDefaults();
    private static MarketSchedule[] LoadDefaults() {
        using var stream = typeof(MarketSchedules).Assembly.GetManifestResourceStream("DmaPortal.Api.Config.market-schedules.json")!;
        return JsonSerializer.Deserialize<MarketSchedule[]>(stream,Json)!;
    }
    public static MarketSchedule Default(int id) => Defaults.Single(s=>s.MarketId==id);
    public bool CanEdit(PortalUser user) => user.Role is "admin" or "et_member" ||
        (config.GetSection("MarketSchedules:EditorSubjects").Get<string[]>() ?? []).Contains(user.Id,StringComparer.Ordinal);

    private async Task Import(CancellationToken ct){if(jsonState is not null&&SqlEnabled)await jsonState.ImportIfMissing(async()=>{var rows=await database.Query("Portal","SELECT MarketId,Payload FROM portal.MarketSchedules",new Dictionary<string,object?>(),ct);return rows.ToDictionary(row=>Convert.ToInt32(row["MarketId"]),row=>JsonSerializer.Deserialize<MarketSchedule>((string)row["Payload"]!)!);},ct);}
    public async Task<MarketSchedule[]> Read(CancellationToken ct)
    {
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(false,state=>MarketIds.Select(id=>state.GetValueOrDefault(id)??Default(id)).ToArray(),ct);
        if (!SqlEnabled) {
            await gate.WaitAsync(ct);
            try { return MarketIds.Select(id => memory.GetValueOrDefault(id) ?? Default(id)).ToArray(); }
            finally { gate.Release(); }
        }
        var rows = await database.Query("Portal", "SELECT MarketId, Payload FROM portal.MarketSchedules", new Dictionary<string, object?>(), ct);
        var states = rows.ToDictionary(r => Convert.ToInt32(r["MarketId"]), r => JsonSerializer.Deserialize<MarketSchedule>((string)r["Payload"]!)!);
        return MarketIds.Select(id => states.GetValueOrDefault(id) ?? Default(id)).ToArray();
    }

    public static void Validate(int id, MarketSchedule update)
    {
        if (!MarketIds.Contains(id) || update.MarketId != id) throw new ApiException(400,"Unknown schedule market.");
        if (update.TradingDays is null || update.TradingDays.Length is <1 or >7 || update.TradingDays.Any(d=>d<0||d>6) || update.TradingDays.Distinct().Count()!=update.TradingDays.Length) throw new ApiException(400,"Select distinct trading days.");
        if (!new[]{"Africa/Cairo","Asia/Dubai","Asia/Riyadh","Asia/Kuwait","Asia/Qatar","Asia/Muscat"}.Contains(update.TimeZone)) throw new ApiException(400,"Unsupported exchange time zone.");
        if (update.Notes is null || update.Notes.Length>2000 || update.Revision is null || update.Revision.Length>50 ||
            !Uri.TryCreate(update.SourceUrl,UriKind.Absolute,out var source) || source.Scheme!="https" || update.SourceUrl.Length>2000 ||
            !ValidDate(update.SourceCheckedOn) || update.CalendarReviewedThrough is null || (update.CalendarReviewedThrough!="" && !ValidDate(update.CalendarReviewedThrough))) throw new ApiException(400,"Invalid source, calendar date or notes.");
        ValidatePhases(update.Phases);
        if (update.Exceptions is null || update.Exceptions.Length>100) throw new ApiException(400,"Maximum 100 date exceptions.");
        string last="";
        foreach(var item in update.Exceptions.OrderBy(e=>e?.FromDate,StringComparer.Ordinal)) {
            if (item is null || !ValidDate(item.FromDate) || !ValidDate(item.ToDate) || string.CompareOrdinal(item.FromDate,item.ToDate)>0 || string.CompareOrdinal(item.FromDate,last)<=0 || item.Reason is null || item.Reason.Length is <1 or >500) throw new ApiException(400,"Date exceptions must have a reason, valid dates and no overlaps.");
            last=item.ToDate;
            if (!item.Closed) ValidatePhases(item.Phases);
            else if(item.Phases is null || item.Phases.Length!=0) throw new ApiException(400,"Closed exceptions cannot contain trading phases.");
        }
    }
    private static bool ValidDate(string? value) => DateOnly.TryParseExact(value,"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.None,out _);
    private static void ValidatePhases(PhaseSlot[]? phases) {
        if(phases is null || phases.Length is <1 or >24) throw new ApiException(400,"Provide 1–24 phase intervals.");
        var end=TimeOnly.MinValue;
        foreach(var phase in phases) {
            if(phase is null || !new[]{"pre-open","opening-auction","open","pre-close","closing-auction","tal","closing","closed","halted"}.Contains(phase.Phase) ||
                !TimeOnly.TryParseExact(phase.Start,"HH:mm:ss",out var start) || !TimeOnly.TryParseExact(phase.End,"HH:mm:ss",out var finish) || start>=finish || start<end || phase.Note is null || phase.Note.Length>500) throw new ApiException(400,"Phases must be ordered, non-overlapping HH:mm:ss intervals within one day.");
            end=finish;
        }
    }

    public async Task<MarketSchedule> Update(int id, MarketSchedule update, PortalUser user, CancellationToken ct)
    {
        if (!CanEdit(user)) throw new ApiException(403, "Only Admin and ET members can update schedule.");
        Validate(id, update);
        var next = update with { Name=Default(id).Name, UpdatedAtUtc=DateTimeOffset.UtcNow.ToString("O"),
            UpdatedBy=string.IsNullOrWhiteSpace(user.DisplayName)?user.Id:user.DisplayName, Revision=Guid.NewGuid().ToString() };
        await Import(ct);
        if(jsonState is not null)return await jsonState.Access(true,state=>{var current=state.GetValueOrDefault(id)??Default(id);if(current.Revision!=update.Revision)throw new ApiException(409,"Configuration changed. Refresh before saving.");state[id]=next;return next;},ct,user.Id,"MarketSchedules.update");
        if (!SqlEnabled) {
            await gate.WaitAsync(ct);
            try {
                var current = memory.GetValueOrDefault(id) ?? Default(id);
                if (current.Revision != update.Revision) throw new ApiException(409, "Schedule changed. Refresh before saving.");
                memory[id] = next; return next;
            } finally { gate.Release(); }
        }
        await using var connection = await database.Open("Portal", ct);
        using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        using var read = new SqlCommand("SELECT Payload FROM portal.MarketSchedules WITH (UPDLOCK,HOLDLOCK) WHERE MarketId=@Id", connection, transaction);
        read.Parameters.Add("@Id", SqlDbType.Int).Value = id;
        var existing = await read.ExecuteScalarAsync(ct);
        var state = existing is string json ? JsonSerializer.Deserialize<MarketSchedule>(json)! : Default(id);
        if (state.Revision != update.Revision) throw new ApiException(409, "Schedule changed. Refresh before saving.");
        using var write = new SqlCommand("UPDATE portal.MarketSchedules SET Payload=@Payload WHERE MarketId=@Id; IF @@ROWCOUNT=0 INSERT portal.MarketSchedules(MarketId,Payload) VALUES(@Id,@Payload); INSERT portal.AuditLog(ActorId,Action,EntityKey) VALUES(@Actor,'market.schedule.update',CONVERT(nvarchar(20),@Id));", connection, transaction);
        write.Parameters.Add("@Id", SqlDbType.Int).Value = id;
        write.Parameters.Add("@Payload", SqlDbType.NVarChar, -1).Value = JsonSerializer.Serialize(next);
        write.Parameters.Add("@Actor", SqlDbType.NVarChar, 200).Value = user.Id;
        await write.ExecuteNonQueryAsync(ct); await transaction.CommitAsync(ct); return next;
    }
}
