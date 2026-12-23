
export enum InfractionStatus {
  DRAFT = 'Rascunho',
  COMPLETE = 'Completa'
}

export enum VehicleType {
  NONE = 'Nenhum',
  CAR = 'Automóvel',
  TRUCK = 'Caminhão',
  MOTORCYCLE = 'Motocicleta',
  CART = 'Carroça',
  OTHER = 'Outro'
}

export enum WasteType {
  RCC = 'Resíduos da construção civil (RCC)',
  PODA = 'Resíduos de poda e jardinagem',
  DOMICILIAR = 'Resíduos domiciliares / orgânicos',
  VOLUMOSO = 'Resíduos volumosos',
  RECICLAVEL = 'Resíduos recicláveis',
  MISTO = 'Resíduos mistos',
  OTHER = 'Outros'
}

export interface LegalItem {
  id: string;
  description: string;
  penaltyURM: number;
  penaltyBRL: number;
}

export const LEGAL_ITEMS: LegalItem[] = [
  { id: 'I', description: 'Depositar, lançar ou atirar resíduos sólidos de qualquer natureza em riachos, canais, arroios, córregos, lagos, lagoas e rios, ou às suas margens.', penaltyURM: 400, penaltyBRL: 1849.24 },
  { id: 'II', description: 'Manter resíduos sólidos de qualquer natureza em terrenos não edificados ou não utilizados.', penaltyURM: 300, penaltyBRL: 1386.93 },
  { id: 'III', description: 'Depositar, lançar ou atirar resíduos sólidos de qualquer natureza em vias da malha viária, passeios, calçadões, praças, parques ou outros espaços públicos de uso comum do povo, em desacordo com as exigências desta Lei para a apresentação do lixo à coleta.', penaltyURM: 250, penaltyBRL: 1155.78 },
  { id: 'IV', description: 'Depositar, lançar ou atirar resíduos sólidos de qualquer natureza em terrenos, edificados ou não, de propriedade pública ou privada.', penaltyURM: 200, penaltyBRL: 924.62 },
  { id: 'V', description: 'Manter sem capina ou sem drenagem terrenos não edificados ou não utilizados, salvo disposição em contrário da legislação ambiental.', penaltyURM: 150, penaltyBRL: 693.47 },
  { id: 'VI', description: 'Colocar resíduos sólidos para coleta pública em recipientes inadequados ou que não atendam às normas estabelecidas pelo Município.', penaltyURM: 100, penaltyBRL: 462.31 },
  { id: 'VII', description: 'Apresentar resíduos sólidos à coleta pública em desacordo com horários, dias ou condições estabelecidas pelo Município.', penaltyURM: 100, penaltyBRL: 462.31 },
  { id: 'VIII', description: 'Depositar resíduos sólidos em locais destinados à coleta pública em desacordo com as normas municipais.', penaltyURM: 100, penaltyBRL: 462.31 },
  { id: 'IX', description: 'Manter sem capina, sem drenagem ou com limpeza deficiente passeio público fronteiro à testada de terreno localizado em logradouro público.', penaltyURM: 50, penaltyBRL: 231.16 },
];

export type AttachmentSource = 'camera' | 'file';

export interface Attachment {
  id: string;
  name: string;
  type: string;
  data: string; // base64
  source?: AttachmentSource; // origem: câmera ou arquivo importado
  caption?: string; // legenda descritiva opcional
  attachedAt?: string; // ISO timestamp da anexação
  capturedAt?: string; // ISO timestamp da captura (somente quando verificável; legado preservado)
  capturedAtVerified?: boolean; // indica se a data/hora de captura foi efetivamente confirmada via metadados
  sizeBytes?: number;
}

export type DocumentNature = 'NOTIFICACAO' | 'AUTO_INFRACAO';

export type SyncStatus = 'local_only' | 'pending_sync' | 'synced' | 'sync_error';

export type NotificadoCienciaStatus =
  | 'RUBRICOU'
  | 'RECUSOU'
  | 'AUSENTE'
  | 'IMPOSSIBILIDADE';

export type EmailDispatchStatus =
  | 'NAO_ENVIADO'
  | 'SOLICITADO_DISPOSITIVO'
  | 'ERRO_ENVIO';

export interface FiscalProfile {
  id: string;
  name: string;
  matricula: string;
  unit?: string;
  updatedAt: string;
}

export interface InfractionRecord {
  id: string; // Sequential ID (e.g., 171 / 2026 or 1)
  timestamp: string;
  status: InfractionStatus;
  
  // Infrator
  infratorName: string;
  bci?: string; // Número do BCI (somente dígitos, armazenado como string preservando zeros à esquerda)
  infratorDoc: string; // CPF or CNPJ
  infratorAddress: string;
  infratorPhone: string;
  infratorEmail?: string;
  infratorUnidentified?: boolean;
  notificadoRubrica?: string; // base64 PNG da rubrica do notificado
  notificadoCienciaStatus?: NotificadoCienciaStatus;
  notificadoCienciaTimestamp?: string;
  emailDispatchStatus?: EmailDispatchStatus;
  emailDispatchedAt?: string;
  emailDispatchedTo?: string;

  // Veículo envolvido (distinto da identificação do notificado/infrator)
  hasVehicleInvolved?: boolean;
  vehiclePlate?: string;
  vehicleBrand?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  vehicleType?: string;
  vehicleCityState?: string;

  // Infraction Details
  location: string;
  latitude?: number;
  longitude?: number;
  geoAccuracy?: number;
  geoCapturedAt?: string;
  selectedLegalItems: string[]; // IDs of LEGAL_ITEMS
  selectedWasteTypes: WasteType[];
  wasteTypeOther?: string;
  description: string;
  regularizationDeadlineDate?: string; // YYYY-MM-DD informado opcionalmente pelo fiscal
  regularizationDeadlineDays?: number; // Campo legado mantido apenas para compatibilidade histórica
  
  // Fiscal
  fiscalName: string;
  fiscalMatricula: string;
  signature?: string; // base64

  // Multimedia
  attachments: Attachment[];

  // Metadata / Evolution readiness
  registrationMode?: 'quick' | 'complete';
  documentType?: DocumentNature;
  numberingSource?: 'local' | 'server';
  syncStatus?: SyncStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkingDraft {
  record: Partial<InfractionRecord>;
  mode: 'quick' | 'complete';
  isEditing: boolean;
  savedAt: string;
}

export interface AppState {
  records: InfractionRecord[];
  nextId: number;
}
