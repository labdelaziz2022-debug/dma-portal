-- Run manually in SSMS as the approved DBA, on a writable SQL instance.
-- If reporting uses an AG listener, the DBA must place this database in the AG
-- or configure its own SQL server connection separately.
USE [master];
GO
IF DB_ID(N'DMA_Portal') IS NULL
    EXEC(N'CREATE DATABASE [DMA_Portal]');
GO
USE [DMA_Portal];
GO
-- DBA deployment only. Run against a separate portal configuration database.
-- The reporting principal must retain read-only access to trading databases.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF SCHEMA_ID('portal') IS NULL EXEC('CREATE SCHEMA portal');
IF OBJECT_ID('portal.UserSettings','U') IS NULL
CREATE TABLE portal.UserSettings (
  UserId nvarchar(200) NOT NULL CONSTRAINT PK_PortalUserSettings PRIMARY KEY,
  Payload nvarchar(max) NOT NULL CONSTRAINT CK_PortalSettingsJson CHECK (ISJSON(Payload)=1),
  UpdatedAtUtc datetime2 NOT NULL CONSTRAINT DF_PortalSettingsUpdated DEFAULT SYSUTCDATETIME(),
  Version rowversion NOT NULL
);
IF OBJECT_ID('portal.AuditLog','U') IS NULL
CREATE TABLE portal.AuditLog (
  Id bigint IDENTITY PRIMARY KEY, ActorId nvarchar(200) NOT NULL,
  Action nvarchar(100) NOT NULL, EntityKey nvarchar(200) NOT NULL,
  CreatedAtUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
);
COMMIT;

-- Shared operator-confirmed market phases and checklist. No exchange feed is implied.
IF OBJECT_ID('portal.MarketReadiness','U') IS NULL
CREATE TABLE portal.MarketReadiness (
    MarketId int NOT NULL PRIMARY KEY,
    Payload nvarchar(max) NOT NULL CHECK (ISJSON(Payload)=1)
);

IF OBJECT_ID('portal.MarketSchedules','U') IS NULL
CREATE TABLE portal.MarketSchedules (MarketId int NOT NULL PRIMARY KEY, Payload nvarchar(max) NOT NULL CHECK(ISJSON(Payload)=1));

-- Single local super administrator, directory allowlist and hashed local sessions.
IF OBJECT_ID('portal.AccountRegistry','U') IS NULL
CREATE TABLE portal.AccountRegistry (Id int NOT NULL PRIMARY KEY CHECK(Id=1), Payload nvarchar(max) NOT NULL CHECK(ISJSON(Payload)=1));

GO
-- Runtime role: no DDL, no trading-database permissions, no audit-row updates.
IF DATABASE_PRINCIPAL_ID(N'portal_runtime') IS NULL
    CREATE ROLE [portal_runtime];
GRANT SELECT, INSERT, UPDATE ON OBJECT::portal.UserSettings TO [portal_runtime];
GRANT SELECT, INSERT ON OBJECT::portal.AuditLog TO [portal_runtime];
GRANT SELECT, INSERT, UPDATE ON OBJECT::portal.MarketReadiness TO [portal_runtime];
GRANT SELECT, INSERT, UPDATE ON OBJECT::portal.MarketSchedules TO [portal_runtime];
GRANT SELECT, INSERT, UPDATE ON OBJECT::portal.AccountRegistry TO [portal_runtime];
GO
-- DBA: map the approved Windows login/group to a user in DMA_Portal and add it:
-- CREATE USER [COMPANY\approved-portal-group] FOR LOGIN [COMPANY\approved-portal-group];
-- ALTER ROLE [portal_runtime] ADD MEMBER [COMPANY\approved-portal-group];
-- Create the Windows server login separately if it does not already exist.
