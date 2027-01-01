import app from './app.js';
import { connectDb } from './config/db.js';
import { env, validateEnv } from './config/env.js';

validateEnv();
await connectDb();
app.listen(env.port, '0.0.0.0', () => console.log(`ResolveCheck API listening on 0.0.0.0:${env.port}`));