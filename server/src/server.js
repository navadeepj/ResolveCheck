import app from './app.js';
import { connectDb } from './config/db.js';
import { env, validateEnv } from './config/env.js';

validateEnv();
await connectDb();
app.listen(env.port, () => console.log(`ResolveCheck API listening on ${env.port}`));