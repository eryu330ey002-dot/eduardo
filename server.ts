import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  RecognitionError,
  recognizeProductFromDataUrl,
} from './server/recognizeProduct';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.post('/api/recognize-product', async (req, res) => {
    const { imageDataUrl } = req.body as { imageDataUrl?: string };
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      const result = await recognizeProductFromDataUrl(
        imageDataUrl ?? '',
        apiKey
      );
      res.json(result);
    } catch (err) {
      if (err instanceof RecognitionError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: 'No se pudo identificar el producto en la imagen.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
