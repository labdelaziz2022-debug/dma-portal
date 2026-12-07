using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DmaPortal.Desktop;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        var path = Path.Combine(AppContext.BaseDirectory, "desktop.json");
        Uri portal;
        try
        {
            using var config = JsonDocument.Parse(File.ReadAllText(path));
            var address = config.RootElement.GetProperty("portalUrl").GetString();
            if (!Uri.TryCreate(address, UriKind.Absolute, out var url) ||
                url.Scheme != Uri.UriSchemeHttps || url.UserInfo.Length != 0 ||
                url.AbsolutePath != "/" || url.Query.Length != 0 || url.Fragment.Length != 0)
                throw new FormatException();
            portal = url;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException
            or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            MessageBox.Show("Ask your administrator to configure desktop.json with the DMA Portal HTTPS server URL.",
                "DMA Portal", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        Application.Run(new PortalWindow(portal));
    }
}

internal sealed class PortalWindow : Form
{
    private readonly Uri portal;
    private readonly WebView2 browser = new() { Dock = DockStyle.Fill, AllowExternalDrop = false };
    private readonly Button retry = new() { Text = "Retry", AutoSize = true, Visible = false };
    private readonly Label status = new() { AutoSize = true, Padding = new Padding(6), Text = "Connecting to DMA Portal…" };

    public PortalWindow(Uri portal)
    {
        this.portal = portal;
        Text = "DMA Portal";
        Width = 1440;
        Height = 900;
        MinimumSize = new Size(740, 540);
        var toolbar = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true };
        toolbar.Controls.Add(status);
        toolbar.Controls.Add(retry);
        Controls.Add(browser);
        Controls.Add(toolbar);
        retry.Click += async (_, _) => await ConnectAsync();
        Shown += async (_, _) => await ConnectAsync();
    }

    private bool IsPortal(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var target) &&
        target.Scheme == portal.Scheme && target.IdnHost == portal.IdnHost && target.Port == portal.Port &&
        target.UserInfo.Length == 0;

    private async Task ConnectAsync()
    {
        retry.Visible = false;
        status.Text = "Connecting to DMA Portal…";
        status.Parent!.Visible = true;
        try
        {
            if (browser.CoreWebView2 is null)
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "DmaPortal", "WebView2");
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                if (IsDisposed) return;
                await browser.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var web = browser.CoreWebView2 ?? throw new InvalidOperationException("WebView2 failed to initialize.");
                web.Settings.AreDevToolsEnabled = false;
                web.Settings.IsPasswordAutosaveEnabled = false;
                web.Settings.IsGeneralAutofillEnabled = false;
                web.NavigationStarting += (_, e) => { if (!IsPortal(e.Uri)) e.Cancel = true; };
                web.NewWindowRequested += (_, e) =>
                {
                    e.Handled = true;
                    if (IsPortal(e.Uri)) web.Navigate(e.Uri);
                };
                web.NavigationCompleted += (_, e) =>
                {
                    if (e.IsSuccess) status.Parent!.Visible = false;
                    else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        ShowFailure("Could not load the portal. Check your network and the server certificate.");
                };
            }
            if (browser.CoreWebView2 is not { } portalView)
                throw new InvalidOperationException("WebView2 failed to initialize.");
            portalView.Navigate(portal.AbsoluteUri);
        }
        catch (Exception error) when (error is WebView2RuntimeNotFoundException
            or InvalidOperationException or System.Runtime.InteropServices.COMException or IOException)
        {
            if (!IsDisposed) ShowFailure("Could not open DMA Portal. Verify that the Microsoft Edge WebView2 Runtime is installed.");
        }
    }

    private void ShowFailure(string message)
    {
        status.Text = message;
        status.Parent!.Visible = true;
        retry.Visible = true;
    }
}
