using Microsoft.Data.SqlClient;
using System.Data;
namespace DmaPortal.Api;
public sealed class SqlDatabase(IConfiguration configuration)
{
    public bool Enabled => configuration["Reporting:DataSource"] == "SqlServer";
    public string ReferenceDatabase => Quote(configuration["Reporting:ReferenceDatabase"] ?? "DMA");
    public static string Quote(string identifier)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(identifier, @"^[A-Za-z0-9_]+$")) throw new InvalidOperationException("Invalid database identifier.");
        return "[" + identifier + "]";
    }
    public async Task<SqlConnection> Open(string kind, CancellationToken ct)
    {
        var value = configuration.GetConnectionString(kind) ?? throw new ApiException(503, $"ConnectionStrings:{kind} is not configured.");
        if(string.Equals(configuration["SQL_AUTH_MODE"],"kerberos",StringComparison.OrdinalIgnoreCase))ValidateKerberosConnectionString(value);
        var connection = new SqlConnection(value);
        try { await connection.OpenAsync(ct); return connection; } catch { await connection.DisposeAsync(); throw; }
    }
    public static void ValidateKerberosConnectionString(string value) {
        SqlConnectionStringBuilder settings;
        try {settings=new SqlConnectionStringBuilder(value);}catch(ArgumentException){throw new ApiException(503,"Invalid integrated SQL connection configuration.");}
        if(!settings.IntegratedSecurity||settings.UserID.Length>0||settings.Password.Length>0||settings.TrustServerCertificate||settings.Encrypt==SqlConnectionEncryptOption.Optional)throw new ApiException(503,"Kerberos SQL requires encrypted integrated authentication and certificate validation without SQL credentials.");
    }
    public async Task<List<Dictionary<string, object?>>> Query(string kind, string sql, IReadOnlyDictionary<string, object?> parameters, CancellationToken ct)
    {
        await using var connection = await Open(kind, ct);
        var configured=configuration.GetValue<int>(kind=="Archive"?"Reporting:ArchiveCommandTimeoutSeconds":"Reporting:CommandTimeoutSeconds",kind=="Archive"?180:30);
        var maxTimeout = kind == "Archive" ? 900 : 600;
        var timeout = configured >= 1 && configured <= maxTimeout ? configured : kind == "Archive" ? 180 : 30;
        using var command = new SqlCommand(sql, connection) { CommandTimeout = timeout };
        foreach (var (key, value) in parameters) {
            var p = command.Parameters.AddWithValue("@" + key, value ?? DBNull.Value);
            if (value is DateTimeOffset dt) { p.SqlDbType = SqlDbType.DateTime2; p.Value = dt.UtcDateTime; }
        }
        System.Data.Common.DbDataReader reader;
        try { reader=await command.ExecuteReaderAsync(ct); }
        catch(SqlException error) when(error.Number==-2) { throw new ApiException(504,"The SQL query timed out. Try a shorter archive range or filter by broker or market, then retry."); }
        using var ownedReader=reader;
        var rows = new List<Dictionary<string, object?>>();
        while (await reader.ReadAsync(ct)) {
            var row = new Dictionary<string, object?>();
            for (var i = 0; i < reader.FieldCount; i++) {
                var value = await reader.IsDBNullAsync(i, ct) ? null : reader.GetValue(i);
                row[reader.GetName(i)] = value is DateTime dt ? new DateTimeOffset(DateTime.SpecifyKind(dt, DateTimeKind.Utc)) : value;
            }
            rows.Add(row);
        }
        return rows;
    }
}
