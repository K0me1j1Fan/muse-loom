import { createApp } from './app.js';

const port = Number(process.env.PORT || 4174);
const host = process.env.HOST || '127.0.0.1';
const app = createApp();

app.server.listen(port, host, () => {
  console.log(`MuseLoom API listening on http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
