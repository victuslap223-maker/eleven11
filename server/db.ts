import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let memoryServer: MongoMemoryServer | null = null;
let connectionMode: 'external' | 'embedded' = 'embedded';

export async function connectDatabase(): Promise<{ mode: 'external' | 'embedded' }> {
  if (mongoose.connection.readyState === 1) {
    return { mode: connectionMode };
  }

  const configuredUri = process.env.MONGODB_URI?.trim();

  if (configuredUri) {
    connectionMode = 'external';
    await mongoose.connect(configuredUri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log('[db] Connected to configured MongoDB instance.');
    return { mode: connectionMode };
  }

  // Fallback to real embedded MongoDB server for seamless local/preview execution
  connectionMode = 'embedded';
  memoryServer = await MongoMemoryServer.create({
    instance: {
      dbName: 'drift99',
    },
  });
  const uri = memoryServer.getUri();
  await mongoose.connect(uri);
  console.log('[db] Connected to embedded MongoDB instance (drift99).');
  return { mode: connectionMode };
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function getDatabaseStatus(): {
  connected: boolean;
  mode: 'external' | 'embedded';
} {
  return {
    connected: mongoose.connection.readyState === 1,
    mode: connectionMode,
  };
}
