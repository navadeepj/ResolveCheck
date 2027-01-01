import bcrypt from 'bcryptjs';
import { connectDb } from '../config/db.js';
import User from '../models/User.js';
import Case from '../models/Case.js';
import Analysis from '../models/Analysis.js';
import CaseHistory from '../models/CaseHistory.js';
import { analyzeCaseLocally, resolutionFor } from '../services/ai/caseAnalysis.service.js';

await connectDb();
if (!process.env.ADMIN_EMAIL?.trim() || !process.env.ADMIN_PASSWORD?.trim()) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to seed an authority administrator.');
}

const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
let admin = await User.findOne({ email });
if (!admin) {
  admin = await User.create({
    name: 'Authority Administrator',
    email,
    emailVerified: true,
    isVerified: true,
    role: 'AUTHORITY_ADMIN',
    passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)
  });
} else {
  admin.role = 'AUTHORITY_ADMIN';
  admin.emailVerified = true;
  admin.isVerified = true;
  await admin.save();
}

const citizenEmail = (process.env.DEMO_CITIZEN_EMAIL || 'citizen@resolvecheck.local').trim().toLowerCase();
let citizen = await User.findOne({ email: citizenEmail });
if (!citizen) {
  citizen = await User.create({
    name: 'Demo Citizen',
    email: citizenEmail,
    phone: '+919876543210',
    emailVerified: true,
    phoneVerified: true,
    isVerified: true,
    role: 'USER',
    passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)
  });
}

const samples = [
  {
    title: 'Dirty road and blocked drainage near school',
    department: 'Roads & Potholes',
    grievanceId: 'RC-DEMO-101',
    location: { address: 'Government High School Road, Ward 12', latitude: 17.385, longitude: 78.4867 },
    complaintText: 'The road near the government school has large potholes and the adjacent drainage is blocked. Streetlights have not worked for three months.',
    administrativeStatus: 'UNDER_PROCESS',
    factCheck: { verdict: 'VERIFIED', summary: 'Site inspection confirmed potholes and blocked drainage.', checkedBy: admin.id, checkedAt: new Date() },
    officialUpdates: [{ text: 'Road patching finished; drainage crew dispatched.', level: 'UNDER_PROCESS', by: admin.id }],
    officialResponse: {
      text: 'Road resurfacing near the school was completed on 14 August. The contractor has been asked to inspect the drainage.',
      actionTaken: 'Resurfaced school approach road; scheduled drainage inspection.',
      completionDate: new Date('2026-08-14'),
      submittedBy: admin.id,
      submittedAt: new Date('2026-08-14')
    }
  },
  {
    title: 'Unclean drainage and sewage overflow',
    department: 'Drainage & Sewerage',
    grievanceId: 'RC-DEMO-102',
    location: { address: 'Subhash Nagar Lane 4', latitude: 17.392, longitude: 78.491 },
    complaintText: 'The open drainage line behind Subhash Nagar Lane 4 is overflowing and unclean.',
    administrativeStatus: 'UNDER_REVIEW',
    factCheck: { verdict: 'PENDING', summary: '', checkedBy: null },
    officialUpdates: [{ text: 'Assigned to sanitation and drainage engineer for site verification.', level: 'UNDER_REVIEW', by: admin.id }]
  },
  {
    title: 'Streetlight repair on Market Road',
    department: 'Streetlights & Public Lighting',
    grievanceId: 'RC-DEMO-103',
    location: { address: 'Market Road Junction', latitude: 17.379, longitude: 78.481 },
    complaintText: 'The streetlight on Market Road is non-functional, creating a safety risk after dark.',
    administrativeStatus: 'COMPLETED',
    factCheck: { verdict: 'VERIFIED', summary: 'Confirmed faulty LED fixture and damaged timer relay.', checkedBy: admin.id, checkedAt: new Date('2026-08-09') },
    officialUpdates: [{ text: 'Replacement fixture issued from municipal store.', level: 'UNDER_PROCESS', by: admin.id }],
    officialResponse: {
      text: 'The faulty streetlight on Market Road was replaced on 10 August and the supply was restored.',
      actionTaken: 'Replaced 90W LED streetlight head and restored power supply.',
      completionDate: new Date('2026-08-10'),
      submittedBy: admin.id,
      submittedAt: new Date('2026-08-10')
    }
  }
];

for (const sample of samples) {
  let item = await Case.findOne({ grievanceId: sample.grievanceId });
  if (!item) {
    item = await Case.create({
      ...sample,
      userId: citizen.id,
      submittedAt: new Date(),
      status: sample.officialResponse ? 'ANALYZED' : 'READY'
    });
    await CaseHistory.create({ caseId: item.id, actorId: citizen.id, actorRole: citizen.role, eventType: 'CASE_SEEDED', detail: 'Demo case created.' });
  }
  if (sample.officialResponse?.text) {
    const output = analyzeCaseLocally(item);
    item.resolutionCoverage = output.coverageScore;
    item.resolutionStatus = resolutionFor(output.issues);
    item.status = 'ANALYZED';
    await item.save();
    await Analysis.findOneAndUpdate(
      { caseId: item.id },
      { ...output, caseId: item.id, status: 'COMPLETED', progress: 100, analysisCompletedAt: new Date() },
      { upsert: true }
    );
  }
}

console.log(`Seeded authority administrator: ${email} and citizen: ${citizenEmail}`);
process.exit(0);
