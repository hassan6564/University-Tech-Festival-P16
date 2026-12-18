import { createApp } from '../backend/app.js';
import { openStore } from '../backend/store.js';

// Vercel invokes this file as a serverless function. Cache the Express app and
// MongoDB connection across warm invocations instead of reconnecting per request.
let appPromise;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const mongoUri = process.env.MONGO_URI?.trim();
      const secret = process.env.JWT_SECRET?.trim();
      if (!mongoUri) throw new Error('MONGO_URI is required in production.');
      if (!secret || secret.length < 32) {
        throw new Error('Set JWT_SECRET to at least 32 random characters.');
      }
      const store = await openStore({
        mongoUri,
        production: true,
        empty: process.env.SEED_EMPTY === 'true'
      });
      return createApp(store, secret);
    })().catch(error => {
      // Do not cache a failed cold start; a later invocation may succeed after
      // environment variables or Atlas network access are corrected.
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: 'Server configuration error. Please try again.' }));
    }
  }
}
