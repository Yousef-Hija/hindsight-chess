/** Stockfish as a child process, for tests and the corpus tools. */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { EngineClient, type Transport } from '@/core/engine/client';
import { EnginePool } from '@/core/engine/pool';

const BIN = fileURLToPath(new URL('../../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));

/** The bundled engine, or any other UCI engine by its path. */
export function nodeTransport(engine?: string): Transport {
  const child = spawn(engine ?? process.execPath, engine ? [] : [BIN], { stdio: ['pipe', 'pipe', 'ignore'] });
  let onLine: (l: string) => void = () => {};
  let onError: (e: Error) => void = () => {};
  createInterface({ input: child.stdout }).on('line', (l) => onLine(l.trim()));
  child.on('error', (e) => onError(e));
  child.on('exit', (code) => code && onError(new Error(`Engine exited with code ${code}`)));
  child.stdin.on('error', () => {});
  return {
    post: (line) => void child.stdin.write(`${line}\n`),
    onLine: (h) => (onLine = h),
    onError: (h) => (onError = h),
    terminate: () => void child.kill(),
  };
}

export const nodeEngine = (hashMb = 32, engine?: string): EngineClient => new EngineClient(nodeTransport(engine), { threads: 1, hashMb });
export const nodePool = (size: number, hashMb = 32, engine?: string): EnginePool => new EnginePool(() => nodeEngine(hashMb, engine), size);
