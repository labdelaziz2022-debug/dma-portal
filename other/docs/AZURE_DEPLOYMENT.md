# Azure deployment review and Windows Git repair

## The supplied failure

The fatal line is **Filename too long** while Git indexes `dma-portal-main/frontend/client/node_modules/...`. The LF-to-CRLF lines are warnings, not an Azure authentication or SQL login failure. The log locates `.git` in the parent `EFG.ET-Apps` directory, above the extracted portal folder. Installed npm dependencies were being staged in that parent repository.

`node_modules` is generated from package-lock.json and must not be committed or uploaded as source. A .gitignore rule does not remove dependency files that are already staged/tracked.

After obtaining these scripts, run from the extracted portal folder:

```powershell
npm run git:check
npm run git:repair
git status --short
```

Repair adds the dependency ignore rule at the actual Git root and removes only this portal's tracked node_modules directories from the index. It keeps installed files and source files on disk, does not commit or push, and enables repository-local long-path support on Windows. Inspect the resulting changes before committing. Other files you previously staged are not cleaned by this command.

If the updated script is not available, run from the **parent Git root** shown in your log:

```powershell
git config core.longpaths true
Add-Content .gitignore "`n**/node_modules/`n"
git rm -r --cached --ignore-unmatch -- dma-portal-main/frontend/client/node_modules dma-portal-main/backend/server/node_modules
git check-ignore dma-portal-main/frontend/client/node_modules/typescript/package.json
git status --short
```

Use a short working directory, for example `C:\src\dma-portal`. A fresh clone there avoids accidental nesting; keep any uncommitted source changes in the original folder. Do not delete the parent `.git` directory or reset local changes. The missing `origin/dev` reference is a separate branch-tracking issue: inspect `git branch -vv` and fetch the repository's actual branches rather than assuming `dev` exists.

The repository now has explicit text/binary line-ending rules. Do not renormalize or force-add node_modules to address CRLF warnings.

## Hosting target for this release

For the complete portal with the existing **Windows SQL service account and LDAPS**, use a **domain-joined Azure Windows VM** connected to the corporate network, with IIS for ASP.NET and a local Windows service for the Node compatibility API. This preserves the existing Windows-integrated SQL contract.

The current Linux Docker image contains React and ASP.NET only. It does not contain the compatibility server that still implements most screens. Production compatibility forwarding only permits loopback targets. LDAPS and the Node SQL driver also explicitly require Windows in this implementation. Uploading the Docker image or static frontend to Azure App Service does not migrate those dependencies or provide the service account's domain identity. App Service requires a separately approved architecture/authentication migration; this review does not claim it is ready unchanged.

## Deployment package

After a successful main-branch **Build and regression checks** run, download the private GitHub Actions artifact **EFG-ET-Portal-Windows**. Unzip the artifact wrapper, then extract `EFG-ET-Portal-Windows.zip` to a short versioned directory such as `C:\Dma\releases\<commit>`. Do not upload your whole Downloads folder, `.git`, local settings or development node_modules.

The package contains:

- `api/`: published Windows-x64 .NET application, SQL templates and built frontend in `wwwroot`.
- `compat/`: compiled Node application and dependency lockfiles, without node_modules.
- `checks/productionPreflight.cjs`: deployment configuration review.
- `manifest.json`: source commit and SHA-256 hashes for staged files.

On the Windows deployment host, install .NET 10 Hosting Bundle, Node 22, ODBC Driver 18, and any native build prerequisites required by msnodesqlv8. From `compat`, run `npm ci --omit=dev`. This recreates production dependencies for the target OS; never copy Linux native modules to Windows. No TypeScript compiler or development dependency tree is uploaded in the package. Allow enough space for native package installation and review its exit code.

Host `api` as the IIS application. Run `node dist/index.js` from the `compat` directory as a supervised Windows service with recovery configured. Both run under approved service identities; the SQL identity is the Windows account running the compatibility service. Keep one scheduler instance during the current migration. Bind compatibility to `HOST=127.0.0.1`, `PORT=4001`; IIS proxies its protected routes through ASP.NET. Do not expose port 4001 publicly.

The generated web.config has stdout file logging disabled. Application logs go to the configured host logging system. If diagnostic stdout logging is enabled temporarily, use a private writable log directory outside wwwroot, grant only the service identity access and disable it after diagnosis. This is separate from the supplied Git filename failure.

## Protected configuration and startup

Supply settings through protected host configuration; the package intentionally contains no secrets or certificates. Use `ASPNETCORE_ENVIRONMENT=Production`, `NODE_ENV=production`, `Authentication__Mode=Ldap`, `Authentication__DemoEnabled=false` and `Legacy__Enabled=true`.

Set `Legacy__BaseUrl=http://127.0.0.1:4001`. Set `Authentication__DemoSecret` to the same protected value as `SESSION_SIGNING_SECRET`, and `Legacy__GatewaySecret` to the same protected value as `GATEWAY_SIGNING_SECRET` (each at least 32 random characters). Despite its historical name, DemoSecret is used for signed compatibility tokens; demo login must remain disabled.

Configure actual AllowedHosts, trusted LDAPS backend/server/domain/BaseDn and certificate trust, SQL listener/databases, native Portal connection string, portal schema, and read access to archive/live/BS/reporting sources. Set all reporting data-source flags to sqlserver. Keep `SQL_UPDATES_ENABLED=false` and `ROUTING_WRITES_ENABLED=false` for this release. Portal configuration/audit storage has its separate documented permissions.

Use a persistent private `PORTAL_DATA_DIR`, for example `C:\ProgramData\DmaPortal\data`, outside the release directory and wwwroot. Back it up and preserve it during upgrades. Provision the portal configuration database through the DBA process. Bootstrap the separate super-admin once with a protected 14–128-character passphrase; remove the bootstrap value after confirming the persisted account. Do not use admin/admin or demo sign-in in production.

In a shell with the same effective deployment settings, run `node checks/productionPreflight.cjs`. This checks configuration only; it does not prove SQL/AD connectivity. Then verify `/health/live`, `/health/ready`, valid/invalid LDAPS and super-admin login, role permissions, Today and archive Orders, reports, monitoring polling and acknowledgement. Verify HTTPS at the application: credential endpoints reject insecure transport and foreign origins. Rebuild/restart both APIs for code changes and preserve the previous release for rollback. Do not perform Force Cancel submissions as a deployment smoke test against live orders.

## Review evidence and remaining checks

The review found and fixed CI tests that omitted required credential-origin headers, and browser CI that did not install server dependencies for its Express fixture. Credential protection was preserved. Production preflight now catches missing/mismatched compatibility keys, disabled bridge, mock reporting, exposed compatibility binding and missing private storage.

The latest inspected UI quality run also failed Lighthouse's inherited network-dependency-tree performance assertion (performance score 0.67). This is a separate performance gate, not the Git upload failure; it must be remeasured/addressed before calling all release checks green. Thresholds are not silently lowered by this review. Actual Azure deployment, company SQL/LDAPS and service-account access still require verification on the selected host.

Local review validation: .NET 10 Release build passed with zero warnings/errors; native unit tests, native HTTP security/login tests, local-auth HTTP tests and compatibility-bridge HTTP tests passed. All 90 regression suites passed. Full Playwright CI-mode validation passed 89 checks with 11 project-specific skips. Production npm dependency audits reported zero vulnerabilities for client and server. Windows-x64 publishing and ZIP integrity checks passed: 232 entries, about 6.7 MB, maximum relative file path 66 characters, no node_modules. Live corporate connectivity and Azure hosting were not tested.
