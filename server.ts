import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  RecipeGenerationError,
  generateRecipesFromInventory,
} from './server/generateRecipes';
import { lookupBarcodeOnline } from './server/lookupBarcode';
import {
  RecognitionError,
  recognizeProductFromDataUrl,
} from './server/recognizeProduct';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '6mb' }));

  app.post('/api/recognize-product', async (req, res) => {
    const { imageDataUrl } = (req.body || {}) as { imageDataUrl?: string };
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

  app.post('/api/generate-recipes', async (req, res) => {
    const body = req.body as {
      selectedItems?: Array<{
        nombre: string;
        categoria: string;
        cantidad: number;
        vencimiento: string | null;
        prioritario?: boolean;
      }>;
      allAvailableItems?: Array<{
        nombre: string;
        categoria: string;
        cantidad: number;
        vencimiento: string | null;
        prioritario?: boolean;
      }>;
      preference?: string;
      notes?: string;
    };

    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      const result = await generateRecipesFromInventory(
        {
          selectedItems: body?.selectedItems ?? [],
          allAvailableItems: body?.allAvailableItems ?? [],
          preference: body?.preference,
          notes: body?.notes,
        },
        apiKey
      );
      res.json(result);
    } catch (err) {
      if (err instanceof RecipeGenerationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: 'No se pudieron generar recetas en este momento.',
      });
    }
  });

  app.post('/api/lookup-barcode', async (req, res) => {
    const { barcode } = (req.body || {}) as { barcode?: string };
    if (!barcode || typeof barcode !== 'string') {
      res.status(400).json({ error: 'Código de barras inválido.' });
      return;
    }
    try {
      const result = await lookupBarcodeOnline(barcode);
      res.json(result);
    } catch {
      res.status(200).json({ found: false, barcode });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: ['.run.app'],
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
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
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
