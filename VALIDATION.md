# Validation

Verified locally: .NET Release build (zero warnings/errors); React production build; native authentication/validation checks; native HTTP authentication, sorting across pages, user isolation and invalid-write rollback; compatibility HTTP cards/events, Orders scope/sorting, settings and permissions; all 12 existing regression suites; server build and lint. Client lint has existing Fast Refresh warnings.

Not verified against company infrastructure: SQL Server execution, corporate OIDC, Windows integrated SQL bridge, container build and OpenShift deployment. CI includes the container build.

This is a staged migration. Orders, authentication and settings have native ASP.NET Core implementations. The default compatibility mode delegates Orders and remaining business screens to the Node backend. Native Orders can be enabled after database and authorization validation. See README and docs/migration-route-inventory.md.
