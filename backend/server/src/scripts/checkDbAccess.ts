import {logOperationalError} from '../lib/logging';
import 'dotenv/config';
import {
  describeSqlConnection,
  getSqlPool,
  orderHistoryDatabase,
  ordersDatabase,
  streamAnalysisDatabase,
  tradeAnalysisDatabase
} from '../db/sqlServer';

interface DatabaseCheck {
  database: string;
  probe: string;
}

function accountCodesClientDatabase(): string {
  return process.env.SQL_CLIENTS_LOCAL_DATABASE?.trim() || 'BS';
}

async function main(): Promise<void> {
  const checks: DatabaseCheck[] = [
    { database: ordersDatabase(), probe: 'SELECT TOP (0) MarketID FROM DMA.Markets;' },
    { database: orderHistoryDatabase('historical'), probe: 'SELECT TOP (0) OrderID FROM DMA.Orders;' },
    { database: tradeAnalysisDatabase('today'), probe: 'SELECT TOP (0) SecurityID FROM DMA.Securities;' },
    { database: tradeAnalysisDatabase('historical'), probe: 'SELECT TOP (0) OrderID FROM DMA.Orders;' },
    { database: streamAnalysisDatabase('today'), probe: 'SELECT TOP (0) [Timestamp] FROM DMAStream.DMAServicesMessages;' },
    { database: streamAnalysisDatabase('historical'), probe: 'SELECT TOP (0) [Timestamp] FROM DMAStream.DMAServicesMessages;' }
  ];

  const uniqueChecks = [...new Map(checks.map((check) => [check.database.toLowerCase(), check])).values()];
  const identities = new Set<string>();

  for (const check of uniqueChecks) {
    const connection = await describeSqlConnection(check.database);
    await (await getSqlPool(check.database)).request().query(check.probe);
    identities.add(connection.windowsIdentity);
    console.log(`OK  ${connection.database}  Windows-integrated identity verified`);
  }

  if (identities.size !== 1) {
    throw new Error('The reporting databases did not resolve to one Windows identity.');
  }

  // Test the same cross-database access path used by Account Codes. Some production
  // logins can read BS through DMA but cannot open BS as their initial database.
  const clientDatabase = accountCodesClientDatabase();
  const ordersPool = await getSqlPool(ordersDatabase());
  const clientDatabaseVisibility = await ordersPool.request()
    .input('ClientDatabase', clientDatabase)
    .query<{ databaseId: number | null; hasAccess: number }>(`
      SELECT
        DB_ID(@ClientDatabase) AS databaseId,
        HAS_DBACCESS(@ClientDatabase) AS hasAccess;
    `);
  const visibility = clientDatabaseVisibility.recordset[0];
  if (!visibility?.databaseId || visibility.hasAccess !== 1) {
    throw new Error(`The current Windows identity cannot see or access the ${clientDatabase} database through the configured SQL listener.`);
  }
  await ordersPool.request().query(`
    SELECT TOP (0)
      code.AccountCodeID,
      client.ClientID,
      client.NameE,
      client.Suspended,
      client.IsActivated,
      client._ClientCategoryID,
      category.NAMEE AS clientCategory
    FROM dma.AccountCodes code
    LEFT JOIN ${clientDatabase}.[dbo].[Clients] client ON client.ClientID = code.AccountID
    LEFT JOIN ${clientDatabase}.[dbo].[_ClientCategories] category ON category.ClientCategoryID = client._ClientCategoryID;
  `);
  console.log(`OK  Account Codes <-> ${clientDatabase}.dbo.Clients cross-database join`);

  console.log(`Windows Integrated Authentication verified for ${uniqueChecks.length} reporting database(s).`);
}

void main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    logOperationalError('database_access_check_failed',error);
    process.exit(1);
  });
