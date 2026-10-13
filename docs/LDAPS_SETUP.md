# LDAPS sign-in and certificate location

Example configuration below. Substitute the actual AD values provided by your infrastructure team; internal hostnames/usernames are supplied locally and not stored in this repository.
- AD controller: `dc01.company.example`
- Secure LDAP port: `636` (a successful TCP test alone does not validate TLS or credentials)
- AD DNS domain: `COMPANY.EXAMPLE`
- Login format: `CORP\username`
- Search base: `DC=company,DC=example` (confirm your actual search base with IT/RootDSE)

## Where to put the certificate
Install the **company root CA public certificate on the machine running the portal API**: your Windows PC for local testing, and the Windows host when deployed. Do not copy it into the portal source folder or upload it through the sign-in form.

1. Press **Win+R**, enter `certlm.msc` and open **Certificates (Local Computer)**.
2. Expand **Trusted Root Certification Authorities → Certificates**.
3. Right-click Certificates → **All Tasks → Import**. Select the company-issued root `.cer` or `.crt` file and complete the wizard. Use the certificate supplied/verified by your infrastructure team.
4. If the chain includes intermediate CA certificates, import those separately into **Intermediate Certification Authorities → Certificates**.

The root certificate establishes trust. The AD controller needs its own matching server certificate and private key; do not export/import its private key onto the portal host. The controller FQDN must match its server certificate name. The public CA root is not the portal's HTTPS server certificate and does not authenticate an AD user by itself.

## Validate trust before login
On the portal host open `ldp.exe` (install the RSAT AD tools if not available): Connection → Connect → controller FQDN above → port 636 → check **SSL**. Successful RootDSE output verifies more than a TCP-only probe. Connection → Bind can test your own AD credentials; enter the password privately. Do not share it in chat or a configuration file. If TLS fails, have IT check the root/intermediate chain, certificate hostname/expiry and revocation/network access. The portal does not disable certificate validation.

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

The connector binds to the configured controller using LDAP v3 simple bind inside TLS on fixed port 636, disables referral chasing, reads a bounded user lookup and uses `objectSid` for the same immutable AD identity binding as IIS Windows sign-in. Empty passwords are rejected. Wrong credentials do not generate automatic retries. AD account lockout/password policy still applies. Disabled AD users cannot make a successful new bind. Disabling the portal entry revokes existing portal sessions; directory disable alone is not continuously polled while an already-issued portal session remains valid.

User AD passwords are used transiently for the bind and are never saved in the account registry or audit log. Only approved users receive hashed opaque eight-hour sessions. Native AD group membership does not promote users to superadmin. The separate local superadmin remains available. LDAP endpoints require HTTPS, same-origin custom-header requests and a per-instance login rate limit. Normal data routes remain authorized through current registry permissions.

## Hosting configuration
For a Windows-hosted deployment set:
- `Authentication__Mode=Ldap`
- `Authentication__DemoEnabled=false`
- `Authentication__Ldap__Server=dc01.company.example`
- `Authentication__Ldap__Domain=CORP`
- `Authentication__Ldap__BaseDn=DC=company,DC=example`
- `Authentication__Windows__AllowedDomains__0=CORP`

Use the existing Portal SQL/account bootstrap and private compatibility bridge setup for production. Windows certificate trust is required on the API host. This connector targets Windows; Linux LDAPS hosting is not enabled. OIDC Authority/Audience and IIS Windows Authentication are not required for this LDAP mode. On IIS, Anonymous Authentication must permit the application's sign-in page and credential endpoint; use HTTPS and let the application authorize its session tokens. Avoid untrusted proxy headers; the current HTTPS check uses the server's actual request scheme. Infrastructure must configure HTTPS correctly if a trusted reverse proxy is involved.

Override the LDAP controller/domain/base using the corresponding environment variables before the desktop launcher if IT supplies a different approved endpoint. It cannot select a server from a user's sign-in request. SQL continues to use the account running the Node/API processes, not the AD credentials entered into the browser. LDAP sign-in does not add SQL impersonation/delegation.

Automated tests validate parsing, empty-password refusal, filter escaping, HTTPS/same-origin gates, session restore and existing SID approvals/permissions. The company TLS chain, actual LDAP bind/search, corporate certificate policy and Windows launcher require verification on the user's machine. No private certificate/key or AD password has been provided to this development environment, and no live AD login was attempted here.

References: [Microsoft LDAPS certificate setup](https://learn.microsoft.com/en-us/troubleshoot/windows-server/active-directory/enable-ldap-over-ssl-3rd-certification-authority), [LDAP SSL initialization](https://learn.microsoft.com/en-us/windows/win32/api/winldap/nf-winldap-ldap_sslinit), [SecureSocketLayer API](https://learn.microsoft.com/en-us/dotnet/api/system.directoryservices.protocols.ldapsessionoptions.securesocketlayer?view=net-10.0-pp).
