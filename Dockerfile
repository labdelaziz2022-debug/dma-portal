FROM node:22-bookworm-slim AS client
WORKDIR /src/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/DmaPortal.Api/DmaPortal.Api.csproj backend/DmaPortal.Api/
RUN dotnet restore backend/DmaPortal.Api/DmaPortal.Api.csproj
COPY backend/DmaPortal.Api/ backend/DmaPortal.Api/
RUN dotnet publish backend/DmaPortal.Api/DmaPortal.Api.csproj -c Release -o /out --no-restore
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /out/ ./
COPY --from=client /src/client/dist/ ./wwwroot/
RUN chgrp -R 0 /app && chmod -R g=u /app
ENV ASPNETCORE_HTTP_PORTS=8080 ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080
USER 1001
ENTRYPOINT ["dotnet","DmaPortal.Api.dll"]
