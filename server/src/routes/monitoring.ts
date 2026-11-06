import { Router } from 'express';
import { asMonitoringDatabaseError } from '../db/monitoringRepository';
import { buildEnvelope } from '../lib/envelope';
import { describeScope, requireAuthenticatedUser } from '../lib/entitlements';
import {
  MonitoringCardUpdate,
  MonitoringMuteScope,
  acknowledgeMonitoringCard,
  getImportedMonitoringCards,
  getMonitoringCard,
  getMonitoringCardDetails,
  getMonitoringCatalog,
  getMonitoringDashboard,
  getEnabledMonitoringEvents,
  getMonitoringWhitelistCandidates,
  importMonitoringCards,
  muteMonitoringCard,
  refreshAllMonitoringCards,
  refreshMonitoringCard,
  removeImportedMonitoringCard,
  updateImportedMonitoringCard
} from '../lib/monitoringService';
import { requireScreen } from '../middleware/requireScreen';

export const monitoringRouter = Router();

monitoringRouter.get('/monitoring/cards', requireScreen('monitoring'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({ data: getMonitoringDashboard(), appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.get('/monitoring/events', requireScreen('monitoring'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const events = await getEnabledMonitoringEvents(user.userId);
    res.json(buildEnvelope({ data: events, appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.post('/monitoring/refresh', requireScreen('monitoring'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const cards = await refreshAllMonitoringCards(true);
    res.json(buildEnvelope({ data: cards.filter((card) => card.visible), appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.post('/monitoring/cards/:id/refresh', requireScreen('monitoring'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const card = await refreshMonitoringCard(String(req.params.id), true);
    res.json(buildEnvelope({ data: [card], appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.get('/monitoring/cards/:id', requireScreen('monitoring'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({ data: [getMonitoringCard(String(req.params.id))], appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.get('/monitoring/cards/:id/details', requireScreen('monitoring'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const card = getMonitoringCard(String(req.params.id));
    const result = await getMonitoringCardDetails(String(req.params.id));
    res.json(buildEnvelope({
      data: [result],
      appliedScope: { ...describeScope(user), cardId: String(req.params.id) },
      warnings: result.truncated ? [`Detailed result is capped at ${card.maxRows.toLocaleString()} rows. Raise "Max rows" for this card in Access Control if you need more.`] : []
    }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.post('/monitoring/cards/:id/acknowledge', requireScreen('monitoring'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const eventId = (req.body as { eventId?: unknown } | undefined)?.eventId;
    acknowledgeMonitoringCard(String(req.params.id), { userId: user.userId, displayName: user.displayName }, typeof eventId === 'string' ? eventId : undefined);
    const events = await getEnabledMonitoringEvents(user.userId);
    res.json(buildEnvelope({ data: events, appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.post('/monitoring/cards/:id/mute', requireScreen('monitoring'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const scope = (req.body as { scope?: MonitoringMuteScope } | undefined)?.scope ?? 'once';
    const card = muteMonitoringCard(String(req.params.id), scope);
    res.json(buildEnvelope({ data: [card], appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.get('/access-control/monitoring/cards', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({ data: getImportedMonitoringCards(), appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.get('/access-control/monitoring/catalog', requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const catalog = await getMonitoringCatalog();
    res.json(buildEnvelope({ data: catalog, appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.post('/access-control/monitoring/import', requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const ids = (req.body as { cardIds?: unknown } | undefined)?.cardIds;
    const cardIds = Array.isArray(ids) ? ids.map(String) : [];
    const imported = await importMonitoringCards(cardIds);
    res.status(201).json(buildEnvelope({ data: imported, appliedScope: describeScope(user) }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});

monitoringRouter.put('/access-control/monitoring/cards/:id', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const card = updateImportedMonitoringCard(String(req.params.id), req.body as MonitoringCardUpdate);
    res.json(buildEnvelope({ data: [card], appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.delete('/access-control/monitoring/cards/:id', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const card = removeImportedMonitoringCard(String(req.params.id));
    res.json(buildEnvelope({ data: [card], appliedScope: describeScope(user) }));
  } catch (error) {
    next(error);
  }
});

monitoringRouter.get('/access-control/monitoring/cards/:id/whitelist-values', requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const card = getMonitoringCard(String(req.params.id));
    const candidates = await getMonitoringWhitelistCandidates(String(req.params.id));
    res.json(buildEnvelope({
      data: [candidates],
      appliedScope: { ...describeScope(user), cardId: String(req.params.id) },
      warnings: candidates.truncated ? [`Candidate values are based on the first ${card.maxRows.toLocaleString()} query rows.`] : []
    }));
  } catch (error) {
    next(asMonitoringDatabaseError(error));
  }
});
