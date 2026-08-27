import { Router } from 'express';
import { overview } from '../controllers/analytics.controller.js';

const router = Router();

// Public read-only aggregate; no authentication middleware is applied here.
router.get('/overview', overview);

export default router;
