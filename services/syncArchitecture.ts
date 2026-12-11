import { FiscalProfile, InfractionRecord, SyncStatus } from '../types';

/**
 * Arquitetura preparada para futura evolução para Supabase (PostgreSQL + Auth + Storage)
 * e operação offline-first com fila de sincronização.
 *
 * IMPORTANTE: Nenhuma sincronização simulada é executada enquanto o projeto Supabase
 * não estiver configurado com credenciais reais e políticas RLS validadas.
 */

export interface SupabaseIntegrationReadiness {
  configured: boolean;
  online: boolean;
  mode: 'local_only' | 'supabase_ready';
  pendingSteps: string[];
}

export interface SyncQueueEntry {
  recordId: string;
  operation: 'upsert' | 'delete';
  status: SyncStatus;
  queuedAt: string;
  lastError?: string;
}

export interface InfractionRepository {
  listRecords: () => Promise<InfractionRecord[]>;
  saveRecord: (record: InfractionRecord) => Promise<InfractionRecord>;
  deleteRecord: (id: string) => Promise<void>;
  reserveNextNumber?: () => Promise<string>;
  getCurrentFiscalProfile?: () => Promise<FiscalProfile | null>;
}

/**
 * Mapeamento de tabelas previsto para implantação futura no Supabase:
 * - public.fiscais (id uuid PK references auth.users, nome_completo, matricula_funcional unique, ativo, role)
 * - public.infracoes (id uuid PK, numero_sequencial text unique, status, dados_notificado jsonb,
 *   endereco_ocorrencia text, latitude double precision, longitude double precision,
 *   geo_accuracy double precision, enquadramento_legal text[], tipos_residuo text[],
 *   descricao text, prazo_dias int, fiscal_id uuid references public.fiscais,
 *   assinatura_path text, tipo_documento text default 'NOTIFICACAO', created_at, updated_at)
 * - public.infracao_fotos (id uuid PK, infracao_id uuid references public.infracoes,
 *   storage_path text, captured_at timestamptz, uploaded_by uuid)
 * - public.infracao_auditoria (id uuid PK, infracao_id uuid, alterado_por uuid, acao text, diff jsonb, created_at)
 * - Storage buckets privados: 'evidencias-fotos' e 'assinaturas-fiscais' com RLS por matrícula/perfil.
 * - Função RPC/Sequence: next_infraction_number(ano int) para numeração centralizada atômica.
 */
export function getSyncReadiness(): SupabaseIntegrationReadiness {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return {
    configured: false,
    online,
    mode: 'local_only',
    pendingSteps: [
      'Provisionar projeto Supabase e configurar variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
      'Criar tabelas de fiscais, infrações, anexos e histórico de alterações com Row Level Security (RLS).',
      'Configurar autenticação individual de fiscais (Supabase Auth) vinculada à matrícula funcional.',
      'Criar função SQL/Sequence para numeração centralizada única entre todos os dispositivos.',
      'Configurar buckets privados no Supabase Storage para upload de fotografias e assinaturas digitais.',
    ],
  };
}
