# syntax=docker/dockerfile:1
ARG DOTNET_SDK_IMAGE=mcr.microsoft.com/dotnet/sdk:10.0-noble
ARG DOTNET_RUNTIME_IMAGE=mcr.microsoft.com/dotnet/aspnet:10.0-noble
FROM ${DOTNET_SDK_IMAGE} AS build
WORKDIR /src
COPY --chmod=755 other/deploy/build-with-ca.sh /usr/local/bin/build-with-ca.sh
COPY backend/DmaPortal.Api/DmaPortal.Api.csproj backend/DmaPortal.Api/
RUN --mount=type=secret,id=proxy_ca build-with-ca.sh dotnet restore backend/DmaPortal.Api/DmaPortal.Api.csproj
COPY backend/DmaPortal.Api/ backend/DmaPortal.Api/
RUN dotnet publish backend/DmaPortal.Api/DmaPortal.Api.csproj -c Release -o /out --no-restore && rm -rf /out/wwwroot && chmod -R a+rX /out
FROM ${DOTNET_RUNTIME_IMAGE} AS runtime
COPY --chmod=755 other/deploy/build-with-ca.sh /usr/local/bin/build-with-ca.sh
RUN --mount=type=secret,id=proxy_ca build-with-ca.sh sh -c 'apt-get -o Acquire::https::CaInfo="${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}" update && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::https::CaInfo="${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}" install -y --no-install-recommends libldap2 libgssapi-krb5-2 krb5-user && rm -rf /var/lib/apt/lists/*'
WORKDIR /app
COPY --from=build /out/ ./
ENV ASPNETCORE_ENVIRONMENT=Production DOTNET_EnableDiagnostics=0 Portal__ServeFrontend=false
EXPOSE 8443
USER 1001
ENTRYPOINT ["dotnet","DmaPortal.Api.dll"]
