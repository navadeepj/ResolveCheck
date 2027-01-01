import { Router } from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import Case from '../models/Case.js';
import Analysis from '../models/Analysis.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ok, fail } from '../lib/api.js';
import { analyzeCaseLocally, resolutionFor } from '../services/ai/caseAnalysis.service.js';

const router = Router();
router.use(requireAuth);
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'ANALYSIS_RATE_LIMITED', message: 'Too many analysis requests. Please try again later.' } }
}));

const caseFor = async (caseId, auth) => {
  if (!mongoose.isValidObjectId(caseId)) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  const filter = auth.role === 'AUTHORITY_ADMIN' ? { _id: caseId } : { _id: caseId, userId: auth.sub };
  const item = await Case.findOne(filter);
  if (!item) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  return item;
};

export async function analyzeAndSave(item) {
  if (!item.complaintText?.trim() || !item.officialResponse?.text?.trim()) {
    throw fail('CASE_INCOMPLETE', 'A complaint and official response are required before analysis.', 422);
  }
  const current = await Analysis.findOne({ caseId: item.id });
  if (current?.status === 'PROCESSING') {
    throw fail('ANALYSIS_IN_PROGRESS', 'An analysis is already in progress for this case.', 409);
  }

  item.status = 'ANALYZING';
  await item.save();

  const previousRuns = current?.status === 'COMPLETED'
    ? [...current.previousRuns, {
        analysisVersion: current.analysisVersion,
        model: current.model,
        coverageScore: current.coverageScore,
        resolutionStatus: item.resolutionStatus,
        completedAt: current.analysisCompletedAt || current.updatedAt
      }].slice(-10)
    : (current?.previousRuns || []);

  await Analysis.findOneAndUpdate(
    { caseId: item.id },
    {
      $set: {
        caseId: item.id,
        status: 'PROCESSING',
        progress: 10,
        analysisStartedAt: new Date(),
        model: 'deterministic-rule-engine-v2',
        previousRuns
      },
      $unset: { errorMessage: 1 }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  try {
    const output = analyzeCaseLocally(item);
    for (const assessment of output.evidenceAssessments || []) {
      const evidence = item.officialEvidence.id(assessment.fileId);
      if (evidence) {
        evidence.aiClassification = {
          classification: assessment.classification,
          relatedIssues: assessment.relatedIssues,
          confidence: assessment.confidence,
          reason: assessment.reason,
          analyzedAt: assessment.analyzedAt
        };
      }
    }

    const analysis = await Analysis.findOneAndUpdate(
      { caseId: item.id },
      {
        $set: {
          ...output,
          caseId: item.id,
          status: 'COMPLETED',
          progress: 100,
          analysisCompletedAt: new Date(),
          previousRuns
        },
        $unset: { errorMessage: 1 }
      },
      { new: true, runValidators: true }
    );

    item.status = 'ANALYZED';
    item.resolutionCoverage = output.coverageScore;
    item.resolutionStatus = resolutionFor(output.issues);
    await item.save();

    return { analysis, case: item };
  } catch (error) {
    await Analysis.updateOne(
      { caseId: item.id },
      { $set: { status: 'FAILED', progress: 0, errorMessage: 'Resolution analysis failed. Your case information has not been lost.' } }
    );
    item.status = 'ANALYSIS_FAILED';
    await item.save();
    if (error.code) throw error;
    throw fail('ANALYSIS_FAILED', 'Resolution analysis failed. Your case information has not been lost.', 500);
  }
}

router.post('/analyze-case/:caseId', asyncHandler(async (req, res) => {
  const item = await caseFor(req.params.caseId, req.auth);
  ok(res, await analyzeAndSave(item));
}));

router.post('/analyze-evidence/:caseId', asyncHandler(async (req, res) => {
  const item = await caseFor(req.params.caseId, req.auth);
  ok(res, await analyzeAndSave(item));
}));

export default router;
