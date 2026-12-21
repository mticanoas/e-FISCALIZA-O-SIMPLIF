import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
  });
});

interface RefineRequestBody {
  draft?: unknown;
  wasteTypes?: unknown;
  legalItems?: unknown;
}

app.post('/api/ai/refine-description', async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as RefineRequestBody;
    const rawDraft = typeof body.draft === 'string' ? body.draft.trim() : '';

    if (rawDraft.length < 10) {
      res.status(400).json({
        error: 'Digite um rascunho com pelo menos 10 caracteres antes de refinar com a IA.',
        code: 'INVALID_DRAFT',
      });
      return;
    }

    if (rawDraft.length > 5000) {
      res.status(400).json({
        error: 'O rascunho excede o limite máximo de 5.000 caracteres.',
        code: 'DRAFT_TOO_LONG',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Serviço de IA indisponível: configure GEMINI_API_KEY no servidor (Settings > Secrets).',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const wasteTypes = Array.isArray(body.wasteTypes)
      ? body.wasteTypes.filter((item): item is string => typeof item === 'string').slice(0, 15)
      : [];

    const legalItems = Array.isArray(body.legalItems)
      ? body.legalItems.filter((item): item is string => typeof item === 'string').slice(0, 15)
      : [];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = [
      'Você é um assistente de redação técnica para fiscais de limpeza urbana da Prefeitura Municipal de Canoas/RS.',
      'Sua única função é aprimorar a redação do relato elaborado pelo fiscal para uso em documento administrativo oficial.',
      'REGRAS OBRIGATÓRIAS:',
      '1. Utilize linguagem técnica, clara, objetiva, impessoal e formal em português brasileiro, corrigindo ortografia e gramática.',
      '2. Organize apenas as informações explicitamente fornecidas no rascunho e nos tipos de resíduos selecionados.',
      '3. NUNCA invente fatos, datas, horários, volumes, endereços, características do local ou circunstâncias não informadas.',
      '4. NUNCA presuma autoria, dolo, culpa ou responsabilidade não descrita no rascunho.',
      '5. NUNCA crie provas ou cite evidências não mencionadas.',
      '6. NUNCA altere o enquadramento legal selecionado pelo fiscal nem determine aplicação automática de multas ou penalidades.',
      '7. Retorne exclusivamente o texto revisado, sem títulos, marcadores extras, introduções ou comentários. O texto final ficará sujeito à conferência e aprovação do fiscal.',
    ].join('\n');

    const contextLines = [
      `Tipos de resíduos assinalados: ${wasteTypes.length > 0 ? wasteTypes.join(', ') : 'não especificados'}`,
      legalItems.length > 0 ? `Incisos selecionados pelo fiscal (apenas referência, não alterar): ${legalItems.join(', ')}` : '',
      `Rascunho do fiscal:\n"""\n${rawDraft}\n"""`,
    ].filter(Boolean).join('\n\n');

    let refinedText: string | undefined;
    let lastError: unknown;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: contextLines,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        });
        refinedText = interaction.output_text?.trim();
        break;
      } catch (err) {
        lastError = err;
        const errStatus = (err as { status?: number })?.status;
        if ((errStatus === 503 || errStatus === 500) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
          continue;
        }
        throw err;
      }
    }

    if (refinedText === undefined && lastError) {
      throw lastError;
    }

    if (!refinedText) {
      res.status(502).json({
        error: 'A IA não retornou conteúdo utilizável. Tente novamente ou revise o texto manualmente.',
        code: 'EMPTY_RESPONSE',
      });
      return;
    }

    res.json({ refinedText });
  } catch (error: unknown) {
    console.error('Erro no endpoint /api/ai/refine-description:', error);
    const errObj = error as { status?: number; message?: string };
    const status = typeof errObj?.status === 'number' ? errObj.status : 500;

    if (status === 400 || status === 403) {
      res.status(status).json({
        error: 'Não foi possível validar a chave da API Gemini no servidor. Verifique Settings > Secrets.',
        code: 'API_KEY_ERROR',
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: 'Limite de requisições da IA atingido temporariamente. Aguarde alguns instantes e tente novamente.',
        code: 'RATE_LIMIT',
      });
      return;
    }
    if (status === 503) {
      res.status(503).json({
        error: 'O serviço de IA está temporariamente com alta demanda. Tente novamente em alguns instantes; seu texto original foi preservado.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    res.status(500).json({
      error: 'Falha ao processar refinamento com IA no servidor. O texto original foi preservado.',
      code: 'AI_SERVER_ERROR',
    });
  }
});

async function startServer() {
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
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Fiscalização de Limpeza Urbana – Canoas ativo na porta ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erro fatal ao iniciar servidor:', err);
  process.exit(1);
});
