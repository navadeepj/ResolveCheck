import mongoose from 'mongoose';
import dns from 'node:dns';
import { env } from './env.js';

export async function connectDb() {
  if (env.mongoDnsServer) dns.setServers([env.mongoDnsServer]);
  await mongoose.connect(env.mongoUri);
  console.log('MongoDB connected successfully');
}