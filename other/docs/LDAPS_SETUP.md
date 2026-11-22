# LDAPS sign-in and certificate location

Example configuration below. Substitute the actual AD values provided by your infrastructure team; internal hostnames/usernames are supplied locally and not stored in this repository.
- AD controller: `dc01.company.example`
- Secure LDAP port: `636` (a successful TCP test alone does not validate TLS or credentials)
- AD DNS domain: `COMPANY.EXAMPLE`
- Login format: `CORP\username`
- Search base: `DC=company,DC=example` (confirm your actual search base with IT/RootDSE)

## Certificate folder (recommended for this setup)
The portal can read public CA certificates directly from a folder on the API host. It uses them for this application's LDAPS trust and does not import them into Windows certificate stores.

1. Create an external folder, for example `C:\DMA\certificates\ad`.
2. Copy the **root CA** and any **intermediate CA** public certificates into it. DER/Base64 `.cer`, `.crt` and PEM `.pem` files are accepted; PEM bundles can contain several public CA certificates. Include the self-issued root CA. Do not place a server leaf certificate, `.pfx`, `.p12` or private key in this folder.
3. Set the folder in PowerShell before starting:
   ```powershell
   $env:Authentication__Ldap__CertificateFolder = "C:\DMA\certificates\ad"
   npm.cmd run dev:ldap
   ```
   Keep the other AD settings and private superadmin bootstrap passphrase from the launcher instructions below.

Use an absolute path **outside `wwwroot` and outside public/static web folders**. For deployment, set `Authentication:Ldap:CertificateFolder` in host configuration and grant the **API service account read/list access**. Only trusted administrators should be able to replace the files: this folder determines which CA roots the portal trusts. There is no browser certificate-upload endpoint. Certificate files are not committed to source control or copied by the build. Changes to files in the configured folder are loaded on the next sign-in; a folder-path configuration change requires restarting the API.

With a folder configured, validation trusts **only its root CA certificates** and includes its intermediates when building the chain. The server's hostname, certificate dates, chain signatures/constraints and server-authentication EKU remain checked. Online revocation checks remain enabled for the backend/server/intermediates (excluding the root); the host must reach the corporate CRL/OCSP locations. Failed or unavailable revocation checks are not ignored. Wrong/missing files fail instead of silently falling back to machine trust. Up to 64 certificates of at most 1 MiB per file are allowed.

The root certificate establishes trust; it does not authenticate an AD user by itself. The company Root CA file is separate from the portal's HTTPS server certificate. An AD controller's matching server certificate/private key stays on that controller; only its public CA chain belongs in this folder.

## Windows store alternative
Leave `Authentication:Ldap:CertificateFolder` unset to keep native Windows LDAPS certificate verification. In that mode, install the company root CA into **Certificates (Local Computer) → Trusted Root Certification Authorities → Certificates** using `certlm.msc`, and any intermediates into **Intermediate Certification Authorities → Certificates**. The Windows store applies to the API host, not merely the visitor's browser.

## Validate trust before login
The folder trust applies only to the portal connector; `ldp.exe` still uses Windows certificate stores. To test the Windows-store alternative, on the portal host open `ldp.exe` (install the RSAT AD tools if not available): Connection → Connect → controller FQDN above → port 636 → check **SSL**. Successful RootDSE output verifies more than a TCP-only probe. Connection → Bind can test your own AD credentials; enter the password privately. Do not share it in chat or a configuration file. If TLS fails, have IT check the root/intermediate chain, certificate hostname/expiry and revocation/network access. The portal does not disable certificate validation. A successful ldp.exe test does not by itself prove the application-specific folder policy.

## Local HTTPS launcher
The updated launcher uses HTTPS directly from ASP.NET Core, so AD passwords are not sent through the old HTTP Vite address. Install/trust the separate local ASP.NET development HTTPS certificate once:
```powershell
dotnet dev-certs https --trust
```
This development certificate serves `https://localhost:7443`; it is separate from the company AD root CA. Use a valid company-approved portal HTTPS server certificate for deployment.

Stop the previous launcher, open PowerShell in the updated repository, and run:
```powershell
$env:Authentication__Ldap__Server = "dc01.company.example" # replace with your actual AD controller FQDN
$env:Authentication__Ldap__Domain = "CORP" # actual NetBIOS domain
$env:Authentication__Ldap__BaseDn = "DC=company,DC=example" # actual domain search base
$env:Authentication__SuperAdmin__Username = "superadmin"
$secure = Read-Host "Your private superadmin passphrase (14+ characters)" -AsSecureString
$env:Authentication__SuperAdmin__InitialPassword = [System.Net.NetworkCredential]::new("", $secure).Password
npm.cmd run dev:ldap
```
Open **https://localhost:7443**, not port 5173. The script builds/copies the frontend into generated `wwwroot`, starts the private Node bridge and the Windows API with LDAPS mode. It forces same-origin frontend API requests. Windows, .NET 10 SDK, Node 22, dependencies and a trusted local HTTPS development certificate are required. Default data uses the previously configured Windows SQL reporting profile. To test AD login with demo reporting data first (no live SQL required):
```powershell
npm.cmd run dev:ldap -- --demo-data
```

## Register and approve the AD user
1. Sign in with the **local superadmin** account.
2. Access control → Users & sign-in → Add AD user. Enter the full name and exact `CORP\username`, select role/desks and save.
3. Open the HTTPS portal in a separate/private browser window and use the AD login form. Enter `CORP\username` (or the short `username`) and the AD password privately. The first valid directory sign-in stays blocked while requesting approval.
4. In the admin window refresh the Users list, verify the AD SID with IT, and approve it. Sign in again in the AD window.

The connector binds to the configured controller using LDAP v3 simple bind inside TLS on fixed port 636, disables referral chasing, validates the configured CA trust and reads a bounded user lookup and uses `objectSid` for the same immutable AD identity binding as IIS Windows sign-in. Empty passwords are rejected. Wrong credentials do not generate automatic retries. AD account lockout/password policy still applies. Disabled AD users cannot make a successful new bind. Disabling the portal entry revokes existing portal sessions; directory disable alone is not continuously polled while an already-issued portal session remains valid.

User AD passwords are used transiently for the bind and are never saved in the account registry or audit log. Only approved users receive hashed opaque eight-hour sessions. Native AD group membership does not promote users to superadmin. The separate local superadmin remains available. LDAP endpoints require HTTPS, same-origin custom-header requests and a per-instance login rate limit. Normal data routes remain authorized through current registry permissions.

## Hosting configuration
For a Windows-hosted deployment set:
- `Authentication__Mode=Ldap`
- `Authentication__DemoEnabled=false`
- `Authentication__Ldap__Server=dc01.company.example`
- `Authentication__Ldap__Domain=CORP`
- `Authentication__Ldap__BaseDn=DC=company,DC=example`
- `Authentication__Windows__AllowedDomains__0=CORP`

Use the existing Portal SQL/account bootstrap and private compatibility bridge setup for production. Configure either the CA folder or Windows CA trust on the API host. This connector targets Windows; Linux LDAPS hosting is not enabled. OIDC Authority/Audience and IIS Windows Authentication are not required for this LDAP mode. On IIS, Anonymous Authentication must permit the application's sign-in page and credential endpoint; use HTTPS and let the application authorize its session tokens. Avoid untrusted proxy headers; the current HTTPS check uses the server's actual request scheme. Infrastructure must configure HTTPS correctly if a trusted reverse proxy is involved.

Override the LDAP controller/domain/base using the corresponding environment variables before the desktop launcher if IT supplies a different approved endpoint. It cannot select a server from a user's sign-in request. SQL continues to use the account running the Node/API processes, not the AD credentials entered into the browser. LDAP sign-in does not add SQL impersonation/delegation.

Automated tests validate parsing, empty-password refusal, filter escaping, HTTPS/same-origin gates, session restore and existing SID approvals/permissions. The company TLS chain, actual LDAP bind/search, corporate certificate policy and Windows launcher require verification on the user's machine. No private certificate/key or AD password has been provided to this development environment, and no live AD login was attempted here.

References: [Microsoft LDAPS certificate setup](https://learn.microsoft.com/en-us/troubleshoot/windows-backend/server/active-directory/enable-ldap-over-ssl-3rd-certification-authority), [LDAP SSL initialization](https://learn.microsoft.com/en-us/windows/win32/api/winldap/nf-winldap-ldap_sslinit), [SecureSocketLayer API](https://learn.microsoft.com/en-us/dotnet/api/system.directoryservices.protocols.ldapsessionoptions.securesocketlayer?view=net-10.0-pp).
