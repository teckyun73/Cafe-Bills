import { isSupabaseConfigured } from '../env';
import { LocalFileRepository } from './local-repo';
import type { CafeBillsRepository } from './repository';
import { SupabaseRepository } from './supabase-repo';

let repoSingleton: CafeBillsRepository | null = null;

export function getRepository(): CafeBillsRepository {
  if (repoSingleton) return repoSingleton;
  if (isSupabaseConfigured()) {
    repoSingleton = new SupabaseRepository();
  } else {
    repoSingleton = new LocalFileRepository();
  }
  return repoSingleton;
}
