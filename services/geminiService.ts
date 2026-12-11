export interface RefineDescriptionResult {
  refinedText: string;
}

export const geminiService = {
  refineDescription: async (
    draft: string,
    wasteTypes: string[] = [],
    legalItems: string[] = []
  ): Promise<string> => {
    const response = await fetch('/api/ai/refine-description', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        draft,
        wasteTypes,
        legalItems,
      }),
    });

    let payload: { refinedText?: string; error?: string } = {};
    try {
      payload = await response.json();
    } catch {
      throw new Error('Resposta inválida do servidor ao refinar descrição.');
    }

    if (!response.ok) {
      throw new Error(payload.error || 'Erro ao comunicar com o serviço de IA.');
    }

    return payload.refinedText?.trim() || draft;
  },
};
