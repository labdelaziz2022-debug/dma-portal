/*
  B2B broker write templates matching backend/server/src/db/b2brokerMaintenance.ts.
  Run against the DMA database. Bind every @parameter; do not concatenate values.
  The portal uses SERIALIZABLE transactions, lookup validation, revision checking,
  duplicate-key checking and requires exactly one affected row.
*/

SET XACT_ABORT ON;

/*
  DEPLOYMENT PERMISSIONS
  Replace DOMAIN\PortalService with the Windows identity shown by:
      SELECT SUSER_SNAME() AS SqlLogin, ORIGINAL_LOGIN() AS OriginalLogin;
  Run this block as a DBA in the database that owns schema DMA.
*/
USE [DMA];
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name=N'DOMAIN\PortalService')
    CREATE USER [DOMAIN\PortalService] FOR LOGIN [DOMAIN\PortalService];
GO
GRANT SELECT ON OBJECT::DMA.B2BBrokers TO [DOMAIN\PortalService];
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::DMA.B2BBrokerConfigurations TO [DOMAIN\PortalService];
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::DMA.B2BBrokerMarketConfigurations TO [DOMAIN\PortalService];
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::DMA.B2BBrokerMarketCustomBehaviors TO [DOMAIN\PortalService];
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::DMA.B2BBrokerMarketLimits TO [DOMAIN\PortalService];
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::DMA.B2BBrokerFIXTemplates TO [DOMAIN\PortalService];
GRANT UPDATE (MarketCodeTypeID) ON OBJECT::DMA.B2BBrokers TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA.Markets TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA._MarketCodeTypes TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA.B2BBrokerConfigurationKeys TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA.B2BBrokerMarketConfigurationKeys TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA._B2BBrokerMarketCustomBehaviorKeys TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA._FIXMessageTemplateTypes TO [DOMAIN\PortalService];
GRANT SELECT ON OBJECT::DMA.FIXMessageTemplates TO [DOMAIN\PortalService];
GO

/* Verify the effective rights while connected as the portal service identity. */
SELECT SUSER_SNAME() AS SqlLogin,USER_NAME() AS DatabaseUser,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerConfigurations','OBJECT','INSERT') AS CanInsertConfiguration,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerConfigurations','OBJECT','UPDATE') AS CanUpdateConfiguration,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerConfigurations','OBJECT','DELETE') AS CanDeleteConfiguration,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerMarketConfigurations','OBJECT','UPDATE') AS CanUpdateMarketConfiguration,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerMarketCustomBehaviors','OBJECT','UPDATE') AS CanUpdateBehavior,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerMarketLimits','OBJECT','UPDATE') AS CanUpdateLimits,
       HAS_PERMS_BY_NAME('DMA.B2BBrokerFIXTemplates','OBJECT','UPDATE') AS CanUpdateFixAssignment;
GO

/* 1. Broker profile field currently editable by the portal. */
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM DMA.B2BBrokers WITH (UPDLOCK,HOLDLOCK) WHERE B2BBrokerID=@Broker)
    THROW 50001, 'Broker not found.', 1;
IF NOT EXISTS (SELECT 1 FROM DMA._MarketCodeTypes WITH (HOLDLOCK) WHERE MarketCodeTypeID=@MarketCodeTypeID)
    THROW 50002, 'Market code type not found.', 1;
UPDATE DMA.B2BBrokers
SET MarketCodeTypeID=@MarketCodeTypeID
WHERE B2BBrokerID=@Broker;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one broker row.', 1;
COMMIT;
GO

/* 2. Existing connection override. The key identifies the selected row. */
BEGIN TRANSACTION;
UPDATE DMA.B2BBrokerConfigurations WITH (UPDLOCK,HOLDLOCK)
SET B2BBrokerConfigurationKeyID=@NewConfigurationKeyID,
    Value=@Value
WHERE B2BBrokerID=@Broker
  AND B2BBrokerConfigurationKeyID=@OldConfigurationKeyID;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one configuration row.', 1;
COMMIT;
GO

/* 3. Existing market setting assignment. */
BEGIN TRANSACTION;
UPDATE DMA.B2BBrokerMarketConfigurations WITH (UPDLOCK,HOLDLOCK)
SET MarketID=@NewMarketID,
    B2BBrokerMarketConfigurationKeyID=@NewMarketConfigurationKeyID
WHERE B2BBrokerID=@Broker
  AND MarketID=@OldMarketID
  AND B2BBrokerMarketConfigurationKeyID=@OldMarketConfigurationKeyID;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one market configuration row.', 1;
COMMIT;
GO

/* 4. Existing custom market behavior assignment. */
BEGIN TRANSACTION;
UPDATE DMA.B2BBrokerMarketCustomBehaviors WITH (UPDLOCK,HOLDLOCK)
SET MarketID=@NewMarketID,
    B2BBrokerMarketCustomBehaviorKeyID=@NewBehaviorKeyID
WHERE B2BBrokerID=@Broker
  AND MarketID=@OldMarketID
  AND B2BBrokerMarketCustomBehaviorKeyID=@OldBehaviorKeyID;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one behavior row.', 1;
COMMIT;
GO

/* 5. Existing per-market limits. Portal values are non-negative decimals. */
BEGIN TRANSACTION;
UPDATE DMA.B2BBrokerMarketLimits WITH (UPDLOCK,HOLDLOCK)
SET MarketID=@NewMarketID,
    MaxQuantityPerTrade=@MaxQuantityPerTrade,
    MaxAmountPerTrade=@MaxAmountPerTrade,
    UseMinorCurrency=@UseMinorCurrency
WHERE B2BBrokerID=@Broker
  AND MarketID=@OldMarketID;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one market limit row.', 1;
COMMIT;
GO

/* 6. Existing FIX template assignment. Only the assignment table is writable. */
BEGIN TRANSACTION;
UPDATE DMA.B2BBrokerFIXTemplates WITH (UPDLOCK,HOLDLOCK)
SET FIXMessageTemplateTypeID=@NewTemplateTypeID,
    FIXMessageTemplateID=@NewTemplateID
WHERE B2BBrokerID=@Broker
  AND FIXMessageTemplateTypeID=@OldTemplateTypeID
  AND FIXMessageTemplateID=@OldTemplateID;
IF @@ROWCOUNT<>1 THROW 50003, 'Expected one FIX assignment row.', 1;
COMMIT;
GO

/*
  Insert/delete shapes used by the same portal editor:

  INSERT DMA.B2BBrokerConfigurations
    (B2BBrokerID,B2BBrokerConfigurationKeyID,Value)
  VALUES (@Broker,@ConfigurationKeyID,@Value);

  DELETE DMA.B2BBrokerConfigurations
  WHERE B2BBrokerID=@Broker AND B2BBrokerConfigurationKeyID=@ConfigurationKeyID;

  Apply the same column lists shown above for market configurations, behavior,
  limits and FIX assignments. The portal blocks create/delete for DMA.B2BBrokers
  itself and never updates FIXMessageTemplates, FIXTemplateLogicalValues or
  _FIXTagLogicalMeanings.
*/

/* 7. Complete INSERT templates. */
INSERT DMA.B2BBrokerConfigurations (B2BBrokerID,B2BBrokerConfigurationKeyID,Value)
VALUES (@Broker,@ConfigurationKeyID,@Value);

INSERT DMA.B2BBrokerMarketConfigurations (B2BBrokerID,MarketID,B2BBrokerMarketConfigurationKeyID)
VALUES (@Broker,@MarketID,@MarketConfigurationKeyID);

INSERT DMA.B2BBrokerMarketCustomBehaviors (B2BBrokerID,MarketID,B2BBrokerMarketCustomBehaviorKeyID)
VALUES (@Broker,@MarketID,@BehaviorKeyID);

INSERT DMA.B2BBrokerMarketLimits (B2BBrokerID,MarketID,MaxQuantityPerTrade,MaxAmountPerTrade,UseMinorCurrency)
VALUES (@Broker,@MarketID,@MaxQuantityPerTrade,@MaxAmountPerTrade,@UseMinorCurrency);

INSERT DMA.B2BBrokerFIXTemplates (B2BBrokerID,FIXMessageTemplateTypeID,FIXMessageTemplateID)
VALUES (@Broker,@TemplateTypeID,@TemplateID);
GO

/* 8. Complete DELETE templates. */
DELETE DMA.B2BBrokerConfigurations
WHERE B2BBrokerID=@Broker AND B2BBrokerConfigurationKeyID=@ConfigurationKeyID;

DELETE DMA.B2BBrokerMarketConfigurations
WHERE B2BBrokerID=@Broker AND MarketID=@MarketID
  AND B2BBrokerMarketConfigurationKeyID=@MarketConfigurationKeyID;

DELETE DMA.B2BBrokerMarketCustomBehaviors
WHERE B2BBrokerID=@Broker AND MarketID=@MarketID
  AND B2BBrokerMarketCustomBehaviorKeyID=@BehaviorKeyID;

DELETE DMA.B2BBrokerMarketLimits
WHERE B2BBrokerID=@Broker AND MarketID=@MarketID;

DELETE DMA.B2BBrokerFIXTemplates
WHERE B2BBrokerID=@Broker AND FIXMessageTemplateTypeID=@TemplateTypeID
  AND FIXMessageTemplateID=@TemplateID;
GO

/*
  The API host must also have ROUTING_WRITES_ENABLED=true and must be restarted
  after changing that environment variable. The signed-in portal user must be an
  administrator with both B2Broker and Access Control screen permissions.
*/
