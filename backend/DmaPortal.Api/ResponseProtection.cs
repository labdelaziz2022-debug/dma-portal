using Microsoft.Data.SqlClient;
namespace DmaPortal.Api;

public static class ResponseProtection
{
    public static void Apply(HttpContext context)
    {
        context.Response.Headers["X-Content-Type-Options"]="nosniff";
        context.Response.Headers["X-Frame-Options"]="DENY";
        context.Response.Headers["Referrer-Policy"]="no-referrer";
        context.Response.Headers["Permissions-Policy"]="camera=(), microphone=(), geolocation=(), payment=(), usb=()";
        if(context.Request.Path.StartsWithSegments("/api"))context.Response.Headers.CacheControl="no-store";
    }
    // Exception messages and stacks may contain SQL values, host paths or connection details.
    public static string ErrorCategory(Exception error)=>error switch {
        SqlException sql when sql.Number==-2=>"SQL_TIMEOUT",
        SqlException sql when sql.Number is 18456 or 4060 or 229=>"SQL_ACCESS",
        SqlException=>"SQL_ERROR",
        HttpRequestException=>"UPSTREAM_ERROR",
        OperationCanceledException=>"CANCELLED",
        System.Text.Json.JsonException=>"INVALID_JSON",
        _=>"INTERNAL_ERROR"
    };
}
