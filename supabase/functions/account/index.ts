import { handle, readEnv } from './logic.ts';

const env = readEnv((name) => Deno.env.get(name));
Deno.serve((request) => handle(request, env));
