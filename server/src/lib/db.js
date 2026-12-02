// Connects to MongoDB. If MONGO_URI is empty, starts a local MongoDB
// (mongodb-memory-server) that keeps its data in ./.data/db between restarts.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from '../config.js';

let localServer = null;

export async function connectDb(uri = config.mongoUri) {
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.join(config.dataDir, 'db');
    fs.mkdirSync(dbPath, { recursive: true });
    console.log('[db] MONGO_URI not set, starting local MongoDB in .data/db (first run downloads it)...');
    localServer = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: 'wiredTiger', port: 27018 },
    });
    uri = localServer.getUri('sortbox');
  }
  await mongoose.connect(uri);
  console.log('[db] connected');
  return uri;
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (localServer) await localServer.stop({ doCleanup: false });
}
