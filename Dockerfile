# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS client
WORKDIR /src/client
COPY --chmod=755 other/deploy/build-with-ca.sh /usr/local/bin/build-with-ca.sh
COPY frontend/client/package*.json ./
RUN --mount=type=secret,id=proxy_ca build-with-ca.sh npm ci
COPY frontend/client/ ./
RUN npm run build && chmod -R a+rX /src/client/dist
FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS build
WORKDIR /src
COPY --chmod=755 other/deploy/build-with-ca.sh /usr/local/bin/build-with-ca.sh
COPY backend/DmaPortal.Api/DmaPortal.Api.csproj backend/DmaPortal.Api/
RUN --mount=type=secret,id=proxy_ca build-with-ca.sh dotnet restore backend/DmaPortal.Api/DmaPortal.Api.csproj
COPY backend/DmaPortal.Api/ backend/DmaPortal.Api/
RUN dotnet publish backend/DmaPortal.Api/DmaPortal.Api.csproj -c Release -o /out --no-restore && chmod -R a+rX /out
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS runtime
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends libldap2 libgssapi-krb5-2 krb5-user && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out/ ./
COPY --from=client /src/client/dist/ ./wwwroot/
ENV ASPNETCORE_ENVIRONMENT=Production DOTNET_EnableDiagnostics=0
EXPOSE 8443
USER 1001
ENTRYPOINT ["dotnet","DmaPortal.Api.dll"]
