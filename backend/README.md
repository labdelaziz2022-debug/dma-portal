# DMA Portal backend

For a Windows Server deployment with a Windows desktop client, use the [Windows deployment guide](../windows/README.md).

This folder builds and deploys the private Linux OpenShift backend. The .NET 10 API, Node reporting process and Kerberos ticket refresher share one pod. The Node listener stays on `127.0.0.1:4001`; the frontend reaches the API on `dma-portal-backend:8443`. The backend uses one replica and a private PVC for application state.

Reporting source is in `src/`, and the .NET API project is in `DmaPortal.Api/`. Both image builds and the private OpenShift deployment files are in `deploy/`.

## Configuration

| File | Purpose |
| --- | --- |
| [deploy/appsettings.Openshift.json](deploy/appsettings.Openshift.json) | Tokenized .NET API and Node SQL template for LDAPS, HTTPS, private state, reporting and the loopback bridge. |
| [deploy/inventory.example.json](deploy/inventory.example.json) | Namespace, public hostname, API and reporting image digests, AD/Kerberos settings, SQL listeners, egress and optional reporting database overrides. |
| [deploy/openshift.example.yaml](deploy/openshift.example.yaml) | Review template generated with placeholder values. |

Set the UAT inventory and substitute public values in a copy of the settings template. The inventory provides the portal hostname and LDAP topology. The renderer accepts the matching values or the original tokens for those inventory-backed fields. Reporting uses the SQL and PostTrade listeners in the inventory with Kerberos.

| Pipeline token | Environment value |
| --- | --- |
| `##{PortalHost}##` | Portal Route hostname without the scheme. Matches inventory `host` and also sets the HTTPS CORS origin. |
| `##{LdapServer}##` | LDAPS server FQDN from inventory `ldapServer`. |
| `##{AdDomain}##` | AD short name from inventory `domain`. Also sets the allowed domain. |
| `##{LdapBaseDn}##` | Directory search base from inventory `baseDn`. |
| `##{ReferenceDatabase}##` | Native SQL reference database name. Use letters, digits and underscores. |


Set the following keys in each environment's `dma-portal-compat-secrets` Secret. Resolve the tokens before provisioning the Secret. The OpenShift renderer keeps these values out of the public ConfigMap. Match the Secret listener and port values to the deployment inventory used for network egress.

| Secret key | Pipeline token | Production value |
| --- | --- | --- |
| `SQL_SERVER` | `##{SQL_SERVER}##` | `EFGDMADB-DAG.UAE.EFG-Hermes.local` |
| `SQL_PORT` | `##{SQL_PORT}##` | `1433` |
| `SQL_DATABASE` | `##{SQL_DATABASE}##` | `DMA` |
| `SQL_DATABASE_ORDERS` | `##{SQL_DATABASE_ORDERS}##` | `DMA` |
| `SQL_DATABASE_ORDERS_ARCHIVE` | `##{SQL_DATABASE_ORDERS_ARCHIVE}##` | `Arch_dma` |
| `SQL_DATABASE_TRADE_TODAY` | `##{SQL_DATABASE_TRADE_TODAY}##` | `DMA` |
| `SQL_DATABASE_TRADE_ARCHIVE` | `##{SQL_DATABASE_TRADE_ARCHIVE}##` | `Arch_dma` |
| `SQL_DATABASE_STREAM_TODAY` | `##{SQL_DATABASE_STREAM_TODAY}##` | `DMAstream` |
| `SQL_DATABASE_STREAM_ARCHIVE` | `##{SQL_DATABASE_STREAM_ARCHIVE}##` | `Arch_dmastream` |
| `SQL_CLIENTS_LOCAL_DATABASE` | `##{SQL_CLIENTS_LOCAL_DATABASE}##` | `BS` |
| `SQL_DATABASE_ROUTER_RORIN` | `##{SQL_DATABASE_ROUTER_RORIN}##` | `OrderRouter_RorIn` |
| `SQL_DATABASE_ROUTER_BLPIN` | `##{SQL_DATABASE_ROUTER_BLPIN}##` | `OrderRouter_BlpIn` |
| `SQL_DATABASE_ROUTER_FDSIN` | `##{SQL_DATABASE_ROUTER_FDSIN}##` | `OrderRouter_FdsIn` |
| `SQL_ATDL_SERVER` | `##{SQL_ATDL_SERVER}##` | `EFGHorizonDB-AG.uae.efg-Hermes.local` |
| `SQL_ATDL_PORT` | `##{SQL_ATDL_PORT}##` | `DBA-confirmed Horizon listener port` |
| `SQL_ATDL_DATABASE` | `##{SQL_ATDL_DATABASE}##` | `PostTrade` |
| `SQL_BROKERAGE_LINKED_SERVER` | `##{SQL_BROKERAGE_LINKED_SERVER}##` | `EGY-BROKDBN3` |
| `SQL_BROKERAGE_DATABASE` | `##{SQL_BROKERAGE_DATABASE}##` | `Brok-H` |
| `SQL_CLIENT_ANALYSIS_DATABASE` | `##{SQL_CLIENT_ANALYSIS_DATABASE}##` | `DMA` |
| `SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE` | `##{SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE}##` | `Arch_dma` |

For the native connection tokens below, use these integrated-authentication templates after replacing `<DMA-port>`:

```text
ConnectionStrings__Reporting=Server=tcp:EFGDMADB-DAG.UAE.EFG-Hermes.local,<DMA-port>;Database=DMA;Integrated Security=True;Encrypt=True;TrustServerCertificate=False;MultiSubnetFailover=True
ConnectionStrings__Archive=Server=tcp:EFGDMADB-DAG.UAE.EFG-Hermes.local,<DMA-port>;Database=Arch_dma;Integrated Security=True;Encrypt=True;TrustServerCertificate=False;MultiSubnetFailover=True
```

The Node compatibility service builds its connections using Kerberos and the template's listener and catalog settings. Portal state uses JSON under `/data/native`.

The OpenShift template sets `Reporting.ArchiveCommandTimeoutSeconds` to `900` (15 minutes). The renderer accepts overrides from 1 to 900 seconds.

Keep the following tokens in the settings copy used for manifest rendering. Bind their pipeline values to keys of the same name inside the namespace's `dma-portal-api-secrets` Secret. The renderer publishes only the public settings.

| Secret token | Purpose |
| --- | --- |
| `##{ConnectionStrings__Reporting}##` | Required native reporting SQL connection. |
| `##{ConnectionStrings__Archive}##` | Required native archive SQL connection. |
| `##{Authentication__DemoSecret}##` | Session signing key shared with `SESSION_SIGNING_SECRET` in the compatibility Secret. |
| `##{Legacy__GatewaySecret}##` | Gateway signing key shared with `GATEWAY_SIGNING_SECRET` in the compatibility Secret. |
| `##{Authentication__SuperAdmin__InitialPassword}##` | Bootstrap password for first-time administrator setup. Omit after setup. |

SQL connection strings use encrypted integrated authentication with certificate validation. Provision separate Secret values for each environment.

| OpenShift prerequisite | Values |
| --- | --- |
| `dma-portal-api-secrets` | Reporting, Archive and optional Portal connection strings under `ConnectionStrings__*`; `Authentication__DemoSecret`, `Legacy__GatewaySecret` and the first-time `Authentication__SuperAdmin__InitialPassword` if required. |
| `dma-portal-compat-secrets` | `SESSION_SIGNING_SECRET` and `GATEWAY_SIGNING_SECRET`, matching the corresponding API signing keys, plus the SQL connection targets listed above. Optional approved integration tokens also belong here. |
| `dma-portal-kerberos` | `principal` and `service.keytab`. |
| `dma-portal-tls`, `dma-portal-registry` | Portal certificate and key matching the public hostname, plus registry pull credentials. |
| `dma-portal-ad-ca`, `dma-portal-ca-bundle` | Public AD and company CA certificates. |

The OpenShift backend enables the following `dbo.ET_vw_*` reads. Grant object-level `SELECT` to the compatibility service identity and run the matching [read-only probes](docs/sql/PORTAL_REPORTING_VIEWS_VERIFY.sql) before rollout.

| Listener | Database | Schema | Enabled views |
| --- | --- | --- | --- |
| DMA | `DMA` | `dbo` | `ET_vw_EnabledDmaMarket`, `ET_vw_LocalBrokerMarketMapping`, `ET_vw_DmaSecurityDetail`, `ET_vw_DmaExecutionDetail`, `ET_vw_AccountCodeDetail`, `ET_vw_AccountCodeDuplicateGroup`, `ET_vw_B2BBrokerProfile`, `ET_vw_B2BBrokerConfiguration`, `ET_vw_B2BBrokerBehavior`, `ET_vw_B2BBrokerLimit`, `ET_vw_B2BBrokerMarketConfiguration`, `ET_vw_B2BBrokerFixAssignment` |
| DMA | `DMAstream` | `dbo` | `ET_vw_DmaMessagePerformanceFact` |
| DMA | `Arch_dma` | `dbo` | `ET_vw_DmaExecutionDetail` |

The existing DMA views `dbo.VW_MIS_DMA_TradesAnalysis`, `dbo.VW_DMA_B2BBrokerMatchingCriterias`, and `DMA.VW_DMAPortal_SecurityCodes` and the linked `Brok-H.dbo.VW_BS_LatestCurrencyRates` and `Brok-H.dbo.VW_BS_KSASpecialRouting` also require `SELECT`. The linked alias defaults to `EGY-BROKDBN3`. Keep existing direct-table grants. Monitoring reads `DMA.Monitoring.Cards` and executes stored card queries. Horizon, archive stream, BS and router queries use their existing table sources. Historical client analysis can use a DBA-verified override via `SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW`.

The [view deployment script](docs/sql/PORTAL_REPORTING_VIEWS.sql) defines the optional `dbo` views. Back up the existing private state PVC before replacing a deployment. Keep one running state owner.

## Build and deploy

Run from this folder, or from the root of the extracted backend package.

```sh
docker build --platform linux/amd64 -f deploy/Dockerfile -t YOUR_REGISTRY/dma-portal-backend:RELEASE .
docker build --platform linux/amd64 -f deploy/Dockerfile.compat -t YOUR_REGISTRY/dma-portal-compat:RELEASE .
docker push YOUR_REGISTRY/dma-portal-backend:RELEASE
docker push YOUR_REGISTRY/dma-portal-compat:RELEASE
cp deploy/inventory.example.json /protected/backend.inventory.json
```

Use the pushed image digests in `apiImage` and `compatImage`. Use the same UAT namespace and public hostname as the frontend inventory.

```sh
node deploy/render.cjs /protected/backend.inventory.json /protected/appsettings.Openshift.json > /protected/backend.release.json
node deploy/preflight.cjs /protected/backend.release.json
node deploy/preflight.cjs /protected/backend.release.json --cluster
oc apply --dry-run=server -f /protected/backend.release.json
oc apply -f /protected/backend.release.json
oc -n YOUR_NAMESPACE rollout status deployment/dma-portal-backend
```

Deploy the frontend after backend readiness. In UAT, verify corporate LDAP sign-in, SQL access, current and archive Orders, PostTrade, and a compatibility screen. Remove the bootstrap password Secret key after first-time setup and restart the backend. After UAT approval, render separately with the production inventory, settings and Secrets using the same image digests.

Use `DOTNET_SDK_IMAGE` and `DOTNET_RUNTIME_IMAGE` build arguments for approved .NET base-image mirrors. If required, pass the public proxy CA with `--secret id=proxy_ca,src=/protected/build-ca.pem`.

## Validation and release checks

Run `sh scripts/check.sh` for local backend checks. With both service folders present and dependencies installed, it also runs the integration suite. Run `python3 scripts/test-container-compat.py IMAGE` for the compatibility image smoke test.

The repository checks run through these scripts in the DevOps pipeline. Run `sh scripts/security-check.sh FRONTEND_IMAGE API_IMAGE COMPATIBILITY_IMAGE REPORT_DIRECTORY` with Trivy for image scans, SBOMs, redacted secret evidence and the severity gate. Use `sh scripts/codeql-check.sh OUTPUT_DIRECTORY` with an authorized CodeQL CLI for source analysis. From the repository root, `node backend/scripts/stage-service.cjs frontend|backend /path/to/output` stages an independent source package from a clean commit.

[Architecture](docs/architecture.pdf) · [Identity administration](docs/IDENTITY_ADMINISTRATION.md) · [Private JSON state](docs/JSON_STORAGE.md)
