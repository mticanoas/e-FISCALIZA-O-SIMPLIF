import { FiscalProfile, InfractionRecord, WorkingDraft } from '../types';

const STORAGE_KEY = 'canoas_fiscal_records';
const ID_KEY = 'canoas_fiscal_last_id_v2'; // Versão 2 para evitar conflito com dados antigos
const DRAFT_KEY = 'canoas_fiscal_working_draft_v1';
const FISCAL_PROFILE_KEY = 'canoas_fiscal_profile_v1';
const FISCAL_PROFILES_LIST_KEY = 'canoas_fiscal_profiles_list_v1';

export type StorageErrorCode = 'QUOTA_EXCEEDED' | 'STORAGE_UNAVAILABLE' | 'UNKNOWN';

export interface StorageResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  errorCode?: StorageErrorCode;
}

function classifyStorageError(err: unknown): { code: StorageErrorCode; message: string } {
  const domErr = err as { name?: string; code?: number };
  if (
    domErr?.name === 'QuotaExceededError' ||
    domErr?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    domErr?.code === 22 ||
    domErr?.code === 1014
  ) {
    return {
      code: 'QUOTA_EXCEEDED',
      message:
        'Limite de armazenamento do navegador atingido. Remova algumas fotografias excedentes ou exporte e limpe registros antigos já arquivados.',
    };
  }

  if (typeof localStorage === 'undefined') {
    return {
      code: 'STORAGE_UNAVAILABLE',
      message: 'O armazenamento local do navegador não está disponível neste dispositivo.',
    };
  }

  return {
    code: 'UNKNOWN',
    message: 'Não foi possível salvar os dados localmente. Verifique as permissões do navegador.',
  };
}

function extractNumericId(id: string): number | null {
  if (!id || typeof id !== 'string') return null;
  const match = id.trim().match(/^(\d+)/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normalizeRecord(raw: unknown): InfractionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<InfractionRecord>;
  if (!r.id) return null;

  return {
    ...r,
    id: String(r.id),
    timestamp: r.timestamp || new Date().toISOString(),
    status: r.status || ('Rascunho' as InfractionRecord['status']),
    infratorName: r.infratorName || '',
    bci: typeof r.bci === 'string' ? r.bci.replace(/\D/g, '') : '',
    infratorDoc: r.infratorDoc || '',
    infratorAddress: r.infratorAddress || '',
    infratorPhone: r.infratorPhone || '',
    infratorEmail: r.infratorEmail || '',
    location: r.location || '',
    selectedLegalItems: Array.isArray(r.selectedLegalItems) ? r.selectedLegalItems : [],
    selectedWasteTypes: Array.isArray(r.selectedWasteTypes) ? r.selectedWasteTypes : [],
    description: r.description || '',
    regularizationDeadlineDate:
      typeof r.regularizationDeadlineDate === 'string' && r.regularizationDeadlineDate.trim()
        ? r.regularizationDeadlineDate.trim()
        : undefined,
    regularizationDeadlineDays:
      typeof r.regularizationDeadlineDays === 'number' &&
      Number.isFinite(r.regularizationDeadlineDays) &&
      r.regularizationDeadlineDays > 0
        ? r.regularizationDeadlineDays
        : undefined,
    fiscalName: r.fiscalName || '',
    fiscalMatricula: r.fiscalMatricula || '',
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
    notificadoRubrica: r.notificadoRubrica,
    notificadoCienciaStatus: r.notificadoCienciaStatus,
    notificadoCienciaTimestamp: r.notificadoCienciaTimestamp,
    emailDispatchStatus: r.emailDispatchStatus,
    emailDispatchedAt: r.emailDispatchedAt,
    emailDispatchedTo: r.emailDispatchedTo,
    hasVehicleInvolved:
      typeof r.hasVehicleInvolved === 'boolean' ? r.hasVehicleInvolved : undefined,
    vehiclePlate: typeof r.vehiclePlate === 'string' ? r.vehiclePlate : undefined,
    vehicleBrand: typeof r.vehicleBrand === 'string' ? r.vehicleBrand : undefined,
    vehicleModel: typeof r.vehicleModel === 'string' ? r.vehicleModel : undefined,
    vehicleColor: typeof r.vehicleColor === 'string' ? r.vehicleColor : undefined,
    vehicleType: typeof r.vehicleType === 'string' ? r.vehicleType : undefined,
    vehicleCityState: typeof r.vehicleCityState === 'string' ? r.vehicleCityState : undefined,
  };
}

export const storageService = {
  loadAll: (): InfractionRecord[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(normalizeRecord)
        .filter((item): item is InfractionRecord => item !== null);
    } catch (e) {
      console.error('Erro ao carregar dados do LocalStorage', e);
      return [];
    }
  },

  saveRecord: (
    record: InfractionRecord,
    options: { isNew?: boolean } = {}
  ): StorageResult<InfractionRecord> => {
    try {
      const records = storageService.loadAll();
      const now = new Date().toISOString();
      const index = records.findIndex((r) => r.id === record.id);

      let recordToSave: InfractionRecord = {
        ...record,
        createdAt: record.createdAt || (index >= 0 ? records[index].createdAt : now) || now,
        updatedAt: now,
        documentType: record.documentType || 'NOTIFICACAO',
        numberingSource: record.numberingSource || 'local',
        syncStatus: record.syncStatus || 'local_only',
      };

      if (index >= 0 && !options.isNew) {
        records[index] = recordToSave;
      } else {
        // Se for novo registro mas o ID colidir com algum existente no dispositivo, gera novo ID seguro
        if (index >= 0 && options.isNew) {
          recordToSave = {
            ...recordToSave,
            id: storageService.getNextId(),
          };
        }
        records.push(recordToSave);

        const currentIdNum = extractNumericId(recordToSave.id);
        if (currentIdNum !== null) {
          const lastIdStr = localStorage.getItem(ID_KEY) || '0';
          const lastIdNum = parseInt(lastIdStr, 10) || 0;
          if (currentIdNum > lastIdNum) {
            localStorage.setItem(ID_KEY, currentIdNum.toString());
          }
        }
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      return { success: true, data: recordToSave };
    } catch (err) {
      console.error('Erro ao salvar registro no LocalStorage:', err);
      const classified = classifyStorageError(err);
      return {
        success: false,
        error: classified.message,
        errorCode: classified.code,
      };
    }
  },

  deleteRecord: (id: string): StorageResult<void> => {
    try {
      const records = storageService.loadAll();
      const updated = records.filter((r) => r.id !== id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return { success: true };
    } catch (err) {
      console.error('Erro ao excluir registro do LocalStorage:', err);
      const classified = classifyStorageError(err);
      return {
        success: false,
        error: classified.message,
        errorCode: classified.code,
      };
    }
  },

  /**
   * Gera o próximo número sequencial no dispositivo atual sem sobrescrever nem reutilizar números existentes.
   * Nota: numeração local provisória por dispositivo; unicidade global entre múltiplos fiscais requer servidor central.
   */
  getNextId: (): string => {
    const records = storageService.loadAll();
    const existingIds = new Set(records.map((r) => r.id.trim()));

    const storedLast = parseInt(localStorage.getItem(ID_KEY) || '0', 10);
    let maxNum = Number.isFinite(storedLast) && storedLast > 0 ? storedLast : 0;

    for (const rec of records) {
      const num = extractNumericId(rec.id);
      if (num !== null && num > maxNum) {
        maxNum = num;
      }
    }

    let candidateNum = maxNum + 1;
    while (existingIds.has(String(candidateNum))) {
      candidateNum += 1;
    }

    return candidateNum.toString();
  },

  saveWorkingDraft: (draft: WorkingDraft): StorageResult<void> => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      return { success: true };
    } catch (err) {
      const classified = classifyStorageError(err);
      return {
        success: false,
        error: classified.message,
        errorCode: classified.code,
      };
    }
  },

  loadWorkingDraft: (): WorkingDraft | null => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as WorkingDraft;
      if (!parsed || typeof parsed !== 'object' || !parsed.record) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  clearWorkingDraft: (): void => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignora erro ao limpar rascunho
    }
  },

  loadFiscalProfile: (): FiscalProfile | null => {
    try {
      const raw = localStorage.getItem(FISCAL_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as FiscalProfile;
      if (!parsed?.name || !parsed?.matricula) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  loadSavedFiscals: (): FiscalProfile[] => {
    try {
      const raw = localStorage.getItem(FISCAL_PROFILES_LIST_KEY);
      if (!raw) {
        const current = storageService.loadFiscalProfile();
        return current ? [current] : [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveFiscalProfile: (
    input: Omit<FiscalProfile, 'id' | 'updatedAt'> & { id?: string }
  ): StorageResult<FiscalProfile> => {
    try {
      const name = input.name.trim();
      const matricula = input.matricula.trim();
      if (!name || !matricula) {
        return {
          success: false,
          error: 'Informe nome completo e matrícula funcional do fiscal.',
          errorCode: 'UNKNOWN',
        };
      }

      const profile: FiscalProfile = {
        id: input.id || `fiscal_${matricula.replace(/\W+/g, '_')}`,
        name,
        matricula,
        unit: input.unit?.trim() || 'DLU / SMSZU',
        updatedAt: new Date().toISOString(),
      };

      localStorage.setItem(FISCAL_PROFILE_KEY, JSON.stringify(profile));

      const existing = storageService.loadSavedFiscals();
      const idx = existing.findIndex(
        (p) => p.id === profile.id || p.matricula === profile.matricula
      );
      if (idx >= 0) {
        existing[idx] = profile;
      } else {
        existing.unshift(profile);
      }
      localStorage.setItem(FISCAL_PROFILES_LIST_KEY, JSON.stringify(existing.slice(0, 10)));

      return { success: true, data: profile };
    } catch (err) {
      const classified = classifyStorageError(err);
      return {
        success: false,
        error: classified.message,
        errorCode: classified.code,
      };
    }
  },

  clearFiscalProfile: (): void => {
    try {
      localStorage.removeItem(FISCAL_PROFILE_KEY);
    } catch {
      // Ignora
    }
  },

  getStorageStats: (): { usedBytes: number; recordCount: number; estimatedLimitBytes: number } => {
    let usedBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('canoas_')) {
          const val = localStorage.getItem(k) || '';
          usedBytes += (k.length + val.length) * 2;
        }
      }
    } catch {
      usedBytes = 0;
    }

    return {
      usedBytes,
      recordCount: storageService.loadAll().length,
      estimatedLimitBytes: 5 * 1024 * 1024,
    };
  },
};
