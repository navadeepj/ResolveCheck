import bcrypt from 'bcryptjs';
import { connectDb } from '../config/db.js';
import User from '../models/User.js';
import Case from '../models/Case.js';
import Analysis from '../models/Analysis.js';
import CaseHistory from '../models/CaseHistory.js';
import { analyzeTexts } from '../services/resolution/analyzeText.js';

await connectDb();
if (!process.env.ADMIN_EMAIL?.trim() || !process.env.ADMIN_PASSWORD?.trim()) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to seed an authority administrator.');
}
const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
let user = await User.findOne({ email });
if (!user) user = await User.create({ name: 'Authority Administrator', email, role: 'AUTHORITY_ADMIN', passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12) });
else if (user.role !== 'AUTHORITY_ADMIN') { user.role = 'AUTHORITY_ADMIN'; await user.save(); }
const samples = [
  { title: 'Road repair near school', department: 'Municipal Corporation', grievanceId: 'RC-DEMO-101', complaintText: 'The road near the government school has large potholes and the adjacent drainage is blocked. Streetlights have not worked for three months.', officialResponse: { text: 'Road resurfacing near the school was completed on 14 August. The contractor has been asked to inspect the drainage.' } },
  { title: 'Delayed pension credit', department: 'Social Welfare Department', grievanceId: 'RC-DEMO-102', complaintText: 'My old-age pension has not been credited for two months and I have not received a reason for the delay.', officialResponse: { text: 'Your pension application is under review. Please visit the local office with your bank passbook.' } },
  { title: 'Streetlight repair request', department: 'Municipal Corporation', grievanceId: 'RC-DEMO-103', complaintText: 'The streetlight on Market Road is non-functional, creating a safety risk after dark.', officialResponse: { text: 'The faulty streetlight on Market Road was replaced on 10 August and the supply was restored.' } }
];
for (const sample of samples) {
  let item = await Case.findOne({ userId: user.id, grievanceId: sample.grievanceId });
  const output = analyzeTexts(sample.complaintText, sample.officialResponse.text);
  if (!item) {
    item = await Case.create({ ...sample, userId: user.id, status: 'ANALYZED', resolutionCoverage: output.coverageScore });
    await CaseHistory.create({ caseId: item.id, actorId: user.id, actorRole: user.role, eventType: 'CASE_SEEDED', detail: 'Demo case created.' });
  }
  await Analysis.findOneAndUpdate({ caseId: item.id }, { ...output, caseId: item.id }, { upsert: true });
}
console.log(`Seeded authority administrator: ${email}`);
process.exit(0);
