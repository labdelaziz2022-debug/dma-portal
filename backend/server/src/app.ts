import {etIdentitiesRouter} from './routes/etIdentities';
import { serviceMonitorRouter } from './routes/serviceMonitor';
import { atdlAnalysisRouter } from './routes/atdlAnalysis';

/**
 * EFG ET Portal — Operations Workspace API entrypoint.
 * Express app: CORS for the Vite dev server, JSON body parsing, a request
 * logger, all screen routers, and centralized error handling that never
 * leaks stack traces to the client.
 */
import express from 'express';
import cors from 'cors';
import { requestLogger } from './middleware/logger';
import { assertDemoAuthConfiguration, attachUser } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth';
import { marketMetricsRouter } from './routes/marketMetrics';
import { overviewRouter } from './routes/overview';
import { ordersRouter } from './routes/orders';
import {portalApisRouter} from './routes/portalApis';
import { forceCancelRouter } from './routes/forceCancel';
import { brokerClientAnalysisRouter } from './routes/brokerClientAnalysis';
import { analysisRouter } from './routes/analysis';
import { performanceRouter } from './routes/performance';
import { routerRouter } from './routes/router';
import { b2brokerRouter } from './routes/b2broker';
import { securitiesRouter } from './routes/securities';
import { accessControlRouter } from './routes/accessControl';
import { monitoringRouter } from './routes/monitoring';
import { localBrokersRouter } from './routes/localBrokers';
import { userSettingsRouter } from './routes/userSettings';
import { accountCodesRouter } from './routes/accountCodes';
import { tasksRouter } from './routes/tasks';

export function createApp() {
  assertDemoAuthConfiguration();
  const app = express();
  app.disable('x-powered-by');
  const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

  app.use(
    cors({
      origin: [CLIENT_ORIGIN, 'http://127.0.0.1:5173'],
      credentials: true
    })
  );
  app.use(requestLogger);
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store');res.setHeader('X-Content-Type-Options', 'nosniff');res.setHeader('X-Frame-Options', 'DENY');next(); });
  app.use(express.json({ limit: '2mb' }));
  app.use(attachUser);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'dma-portal-server', timeUtc: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/screens', overviewRouter);
  app.use('/api/screens', marketMetricsRouter);
  app.use('/api/screens', ordersRouter);
  app.use('/api/screens', forceCancelRouter);
  app.use('/api/screens', portalApisRouter);
  app.use('/api/screens', etIdentitiesRouter);
  app.use('/api/screens', analysisRouter);
  app.use('/api/screens', brokerClientAnalysisRouter);
  app.use('/api/screens', atdlAnalysisRouter);
  app.use('/api/screens', performanceRouter);
  app.use('/api/screens', routerRouter);
  app.use('/api/screens', b2brokerRouter);
  app.use('/api/screens', securitiesRouter);
  app.use('/api/screens', accessControlRouter);
  app.use('/api/screens', monitoringRouter);
  app.use('/api/screens', serviceMonitorRouter);
  app.use('/api/screens', localBrokersRouter);
  app.use('/api/screens', accountCodesRouter);
  app.use('/api/screens', tasksRouter);
  app.use('/api/screens', userSettingsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);


  return app;
}
