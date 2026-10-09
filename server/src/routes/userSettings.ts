import { Router } from 'express';
import { buildEnvelope } from '../lib/envelope';
import { describeScope, requireAuthenticatedUser } from '../lib/entitlements';
import { getUserSettings, updateUserSettings } from '../lib/userSettingsService';

export const userSettingsRouter = Router();

userSettingsRouter.get('/user-settings', (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({
      data: [getUserSettings(user.userId)],
      appliedScope: { ...describeScope(user), settingsOwner: user.userId }
    }));
  } catch (error) {
    next(error);
  }
});

userSettingsRouter.put('/user-settings', async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const settings = await updateUserSettings(user.userId, req.body);
    res.json(buildEnvelope({
      data: [settings],
      appliedScope: { ...describeScope(user), settingsOwner: user.userId }
    }));
  } catch (error) {
    next(error);
  }
});
