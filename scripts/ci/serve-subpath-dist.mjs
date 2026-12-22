import { startSubpathServer } from './subpath-server.mjs';

const { url, close } = await startSubpathServer();
console.log(`Serving subpath dist at ${url}`);

const shutdown = () => {
  close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
