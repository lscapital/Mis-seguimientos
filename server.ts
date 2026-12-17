import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ExtractRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
}

interface ExtractedProspect {
  firstName: string;
  lastName: string;
  cedula: string;
  phone: string;
  confidence: 'high' | 'medium' | 'low';
  rawHint: string;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/extract-prospect', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as ExtractRequestBody;
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';

      if (!imageBase64 || imageBase64.length > 5_500_000) {
        res.status(400).json({ error: 'Imagen inválida o demasiado pesada.' });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Formato de imagen no soportado. Usa JPEG, PNG o WebP.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'El servicio de extracción de datos no está configurado.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'Eres un extractor preciso de datos de prospectos en Costa Rica para Metrocom (internet y TV). ' +
          'Analiza la fotografía (puede ser pantalla de computadora, hoja impresa, tarjeta o libreta) y extrae únicamente los datos visibles del cliente principal. ' +
          'Normaliza la cédula de Costa Rica con guiones si es numérica de 9 dígitos (ejemplo: 1-1234-5678) o tal como aparezca si es DIMEX/NITE. ' +
          'Normaliza el teléfono de Costa Rica (8 dígitos, ej. 8888-8888, quitando +506 si redunda o dejándolo limpio con dígitos y guion). ' +
          'Si algún campo no es visible o legible, devuélvelo como cadena vacía "" sin inventar datos.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: 'Extrae nombre, apellidos, cédula y número de teléfono de la persona en esta imagen.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              firstName: { type: 'string', description: 'Nombre(s) de pila de la persona.' },
              lastName: { type: 'string', description: 'Apellido(s) de la persona.' },
              cedula: { type: 'string', description: 'Número de cédula o identificación.' },
              phone: { type: 'string', description: 'Número de teléfono.' },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: 'Nivel de claridad de lectura de la foto.',
              },
              rawHint: {
                type: 'string',
                description: 'Breve observación en español si algún dato salió borroso o incompleto.',
              },
            },
            required: ['firstName', 'lastName', 'cedula', 'phone', 'confidence', 'rawHint'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText) as Partial<ExtractedProspect>;

      res.json({
        firstName: typeof parsed.firstName === 'string' ? parsed.firstName.slice(0, 80) : '',
        lastName: typeof parsed.lastName === 'string' ? parsed.lastName.slice(0, 80) : '',
        cedula: typeof parsed.cedula === 'string' ? parsed.cedula.slice(0, 30) : '',
        phone: typeof parsed.phone === 'string' ? parsed.phone.slice(0, 24) : '',
        confidence:
          parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
            ? parsed.confidence
            : 'medium',
        rawHint: typeof parsed.rawHint === 'string' ? parsed.rawHint.slice(0, 200) : '',
      });
    } catch (err) {
      console.error('Error extracting prospect from photo:', err);
      const message = err instanceof Error ? err.message : 'Error al procesar la imagen.';
      res.status(502).json({ error: `No se pudieron leer los datos de la imagen: ${message}` });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Metrocom Seguimiento server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
