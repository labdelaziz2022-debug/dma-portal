/*
  B2B broker write templates matching server/src/db/b2brokerMaintenance.ts.
  Run against the DMA database. Bind every @parameter; do not concatenate values.
  The portal uses SERIALIZABLE transactions, lookup validation, revision checking,
  duplicate-key checking and requires exactly one affected row.
*/

SET XACT_ABORT ON;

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
