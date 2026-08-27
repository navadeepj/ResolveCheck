import { asyncHandler } from '../middleware/asyncHandler.js';
import { ok } from '../lib/api.js';
import { getOverview } from '../services/analytics.service.js';

export const overview = asyncHandler(async (_req, res) => {
  ok(res, await getOverview());
});
