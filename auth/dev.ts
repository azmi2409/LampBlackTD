import { createServer } from 'node:http';
import { toNodeHandler } from 'better-auth/node';
import service from './index.ts';

createServer(toNodeHandler(service.fetch)).listen(3000, 'localhost');
