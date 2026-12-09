using System.Diagnostics;
using System.Security.Principal;
using Microsoft.Data.SqlClient;

namespace DmaPortal.Api;

internal static class WindowsDeployment
{
    public static void Configure(WebApplicationBuilder builder)
    {
        var configuration = builder.Configuration;
        if (!OperatingSystem.IsWindows() || !builder.Environment.IsProduction())
            throw new InvalidOperationException("Windows deployment requires Windows and the Production environment.");

        var serviceAccount = configuration["WindowsDeployment:ServiceAccount"];
        using var serviceIdentity = WindowsIdentity.GetCurrent();
        if (string.IsNullOrWhiteSpace(serviceAccount) ||
            !string.Equals(serviceIdentity.Name, serviceAccount, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("The process must run as the configured WindowsDeployment:ServiceAccount.");

        var stateDirectory = configuration["WindowsDeployment:DataDirectory"];
        if (string.IsNullOrWhiteSpace(stateDirectory) || !Path.IsPathFullyQualified(stateDirectory))
            throw new InvalidOperationException("Configure an absolute WindowsDeployment:DataDirectory.");

        if (configuration["Authentication:Mode"] is not "Ldap" ||
            configuration.GetValue<bool>("Authentication:DemoEnabled"))
            throw new InvalidOperationException("Windows deployment requires LDAPS portal sign-in.");

        var https = configuration["Kestrel:Endpoints:Https:Url"];
        if (!Uri.TryCreate(https, UriKind.Absolute, out var endpoint) || endpoint.Scheme != Uri.UriSchemeHttps ||
            configuration.GetSection("Kestrel:Endpoints").GetChildren().Count() != 1)
            throw new InvalidOperationException("Configure a single HTTPS Kestrel endpoint.");

        var sqlMode = configuration["SqlAuthentication:Mode"] ?? "Integrated";
        if (sqlMode is not ("Integrated" or "SqlLogin"))
            throw new InvalidOperationException("Set SqlAuthentication:Mode to Integrated or SqlLogin.");
        var encryption = configuration["SqlAuthentication:Encryption"] ?? "Required";
        if (encryption is not ("Required" or "Optional"))
            throw new InvalidOperationException("Set SqlAuthentication:Encryption to Required or Optional.");
        var optionalEncryption = encryption == "Optional";
        if (optionalEncryption && sqlMode != "Integrated")
            throw new InvalidOperationException("Optional SQL encryption requires Windows integrated authentication.");
        var username = configuration["SqlAuthentication:Username"];
        var password = configuration["SqlAuthentication:Password"];
        if (sqlMode == "SqlLogin" && (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password) ||
            username.Any(char.IsControl) || password.Any(char.IsControl)))
            throw new InvalidOperationException("Configure SqlAuthentication:Username and SqlAuthentication:Password.");

        foreach (var name in new[] { "Reporting", "Archive", "Portal" })
        {
            var value = configuration.GetConnectionString(name);
            if (string.IsNullOrWhiteSpace(value) && name == "Portal") continue;
            if (string.IsNullOrWhiteSpace(value))
                throw new InvalidOperationException($"Configure ConnectionStrings:{name}.");

            SqlConnectionStringBuilder sql;
            try { sql = new SqlConnectionStringBuilder(value); }
            catch (ArgumentException)
            {
                throw new InvalidOperationException($"ConnectionStrings:{name} is invalid.");
            }
            if (sql.TrustServerCertificate || (!optionalEncryption && sql.Encrypt == SqlConnectionEncryptOption.Optional))
                throw new InvalidOperationException($"ConnectionStrings:{name} requires encryption and SQL certificate validation.");
            if (optionalEncryption)
                sql.Encrypt = SqlConnectionEncryptOption.Optional;
            if (sqlMode == "SqlLogin")
            {
                sql.IntegratedSecurity = false;
                sql.Authentication = SqlAuthenticationMethod.SqlPassword;
                sql.UserID = username!.Trim();
                sql.Password = password!;
                sql.PersistSecurityInfo = false;
            }
            else if (!sql.IntegratedSecurity || sql.UserID.Length > 0 || sql.Password.Length > 0)
                throw new InvalidOperationException($"ConnectionStrings:{name} requires Windows integrated authentication.");
            if (optionalEncryption || sqlMode == "SqlLogin")
                configuration[$"ConnectionStrings:{name}"] = sql.ConnectionString;
        }

        if (string.IsNullOrWhiteSpace(configuration["LegacySql:SQL_SERVER"]) ||
            string.IsNullOrWhiteSpace(configuration["LegacySql:SQL_DATABASE"]))
            throw new InvalidOperationException("Configure LegacySql:SQL_SERVER and LegacySql:SQL_DATABASE.");
        if (new[] { "Authentication:DemoSecret", "Legacy:GatewaySecret" }.Any(key =>
            (configuration[key]?.Trim().Length ?? 0) < 32))
            throw new InvalidOperationException("Configure both internal signing keys with at least 32 characters.");

        var host = configuration["WindowsDeployment:PortalHost"];
        if (string.IsNullOrWhiteSpace(host) || Uri.CheckHostName(host) != UriHostNameType.Dns || !host.Contains('.') ||
            !Uri.TryCreate(configuration["WindowsDeployment:PortalUrl"], UriKind.Absolute, out var portal) ||
            portal.Scheme != Uri.UriSchemeHttps || !string.Equals(portal.IdnHost, host, StringComparison.OrdinalIgnoreCase) ||
            portal.Port != endpoint.Port || portal.UserInfo.Length != 0 || portal.AbsolutePath != "/" ||
            portal.Query.Length != 0 || portal.Fragment.Length != 0)
            throw new InvalidOperationException("Configure the client-facing HTTPS origin with the portal DNS name and HTTPS listener port.");

        configuration["AllowedHosts"] = host;
        configuration["Portal:StateDirectory"] = Path.Combine(stateDirectory, "native");
        configuration["Portal:ServeFrontend"] = "true";
        configuration["Legacy:Enabled"] = "true";
        configuration["Legacy:BaseUrl"] = "http://127.0.0.1:4001";
        configuration["Reporting:DataSource"] = "SqlServer";
        builder.Services.Configure<HostOptions>(options => options.ShutdownTimeout = TimeSpan.FromSeconds(140));
        builder.Services.AddHostedService<WindowsReportingProcess>();
    }
}

internal sealed class WindowsReportingProcess(
    IConfiguration configuration, IHostApplicationLifetime lifetime, ILogger<WindowsReportingProcess> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var directory = Path.Combine(AppContext.BaseDirectory, "reporting");
        var start = new ProcessStartInfo(Path.Combine(directory, "node.exe"))
        {
            UseShellExecute = false,
            WorkingDirectory = directory,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        start.ArgumentList.Add("dist/index.js");

        // The package directory is read-only to the account. All state is external.
        foreach (var entry in configuration.GetSection("LegacySql").GetChildren())
        {
            if (entry.Key.StartsWith("SQL_", StringComparison.Ordinal) &&
                entry.Key.All(c => char.IsAsciiLetterUpper(c) || char.IsAsciiDigit(c) || c == '_') &&
                entry.Value is { } value)
                start.Environment[entry.Key] = value;
        }

        start.Environment["NODE_ENV"] = "production";
        start.Environment["HOST"] = "127.0.0.1";
        start.Environment["PORT"] = "4001";
        start.Environment["DMA_WINDOWS_SUPERVISED"] = "1";
        start.Environment["PORTAL_DATA_DIR"] = configuration["WindowsDeployment:DataDirectory"]!;
        start.Environment["GATEWAY_SIGNING_SECRET"] = configuration["Legacy:GatewaySecret"]!;
        start.Environment["SESSION_SIGNING_SECRET"] = configuration["Authentication:DemoSecret"]!;
        start.Environment["MONITORING_PORTAL_URL"] = configuration["WindowsDeployment:PortalUrl"]!;
        var sqlLogin = configuration["SqlAuthentication:Mode"] == "SqlLogin";
        start.Environment.Remove("SQL_LOGIN_USERNAME");
        start.Environment.Remove("SQL_LOGIN_PASSWORD");
        start.Environment["SQL_AUTH_MODE"] = sqlLogin ? "sql-login" : "windows";
        start.Environment["SQL_TRUSTED_CONNECTION"] = sqlLogin ? "false" : "true";
        if (sqlLogin)
        {
            start.Environment["SQL_LOGIN_USERNAME"] = configuration["SqlAuthentication:Username"]!;
            start.Environment["SQL_LOGIN_PASSWORD"] = configuration["SqlAuthentication:Password"]!;
        }
        start.Environment["SQL_ENCRYPT"] = configuration["SqlAuthentication:Encryption"] == "Optional" ? "false" : "true";
        start.Environment["SQL_TRUST_SERVER_CERTIFICATE"] = "false";
        foreach (var source in new[] { "ORDERS", "TRADE_ANALYSIS", "STREAM_ANALYSIS", "ATDL" })
            start.Environment[$"{source}_DATA_SOURCE"] = "sqlserver";

        using var process = new Process { StartInfo = start };
        process.OutputDataReceived += (_, args) => { if (args.Data is not null) logger.LogDebug("Reporting: {Message}", args.Data); };
        process.ErrorDataReceived += (_, args) => { if (args.Data is not null) logger.LogWarning("Reporting: {Message}", args.Data); };
        try
        {
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            await process.WaitForExitAsync(stoppingToken);
            if (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError("Reporting exited unexpectedly with code {ExitCode}.", process.ExitCode);
                Environment.ExitCode = 1;
                lifetime.StopApplication();
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            if (process.HasExited) return;
            try { process.StandardInput.Close(); }
            catch (IOException) { /* The child may already be exiting. */ }
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(125));
            try { await process.WaitForExitAsync(deadline.Token); }
            catch (OperationCanceledException)
            {
                if (!process.HasExited)
                {
                    logger.LogWarning("Reporting exceeded its shutdown deadline.");
                    try { process.Kill(entireProcessTree: true); }
                    catch (InvalidOperationException) when (process.HasExited) { }
                }
            }
        }
        catch (Exception error)
        {
            logger.LogError(error, "Could not run the packaged reporting process.");
            Environment.ExitCode = 1;
            lifetime.StopApplication();
        }
    }
}
