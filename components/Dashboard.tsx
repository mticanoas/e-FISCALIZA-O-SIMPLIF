import React, { useMemo, useState } from 'react';
import { InfractionRecord, InfractionStatus, WorkingDraft } from '../types';
import {
  FileText,
  Edit,
  Trash2,
  Clock,
  MapPin,
  FileDown,
  Zap,
  ClipboardList,
  Share2,
  Camera,
  ExternalLink,
  Search,
  AlertCircle,
  RotateCcw,
  Mail,
} from 'lucide-react';
import { pdfService } from '../services/pdfService';
import { storageService } from '../services/storageService';

interface DashboardProps {
  records: InfractionRecord[];
  workingDraft: WorkingDraft | null;
  onNewQuick: () => void;
  onNewComplete: () => void;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
  onEdit: (record: InfractionRecord) => void;
  onDelete: (id: string) => void;
  onRecordUpdated?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  records,
  workingDraft,
  onNewQuick,
  onNewComplete,
  onResumeDraft,
  onDiscardDraft,
  onEdit,
  onDelete,
  onRecordUpdated,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InfractionStatus>('ALL');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const sortedAndFilteredRecords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return [...records]
      .filter((record) => {
        if (statusFilter !== 'ALL' && record.status !== statusFilter) return false;
        if (!query) return true;
        return (
          record.id.toLowerCase().includes(query) ||
          (record.infratorName || '').toLowerCase().includes(query) ||
          (record.location || '').toLowerCase().includes(query) ||
          (record.fiscalName || '').toLowerCase().includes(query)
        );
      })
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [records, searchTerm, statusFilter]);

  const draftCount = useMemo(
    () => records.filter((r) => r.status === InfractionStatus.DRAFT).length,
    [records]
  );

  const handleSharePDF = async (record: InfractionRecord) => {
    const res = await pdfService.shareOfficialPDF(record);
    if (res.outcome === 'shared') {
      setFeedbackMsg(`PDF #${record.id} compartilhado com sucesso.`);
    } else if (res.outcome === 'downloaded') {
      setFeedbackMsg(`PDF #${record.id} baixado (${res.fileName}).`);
    }
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleDownloadPDF = (record: InfractionRecord) => {
    const fileName = pdfService.generateOfficialPDF(record);
    setFeedbackMsg(`PDF gerado: ${fileName}`);
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleSendEmail = (record: InfractionRecord) => {
    const dispatch = pdfService.openNotificationEmailClient(record);
    if (!dispatch.ok || !dispatch.dispatchedAt || !dispatch.recipient) return;

    const updatedRecord: InfractionRecord = {
      ...record,
      emailDispatchStatus: 'SOLICITADO_DISPOSITIVO',
      emailDispatchedAt: dispatch.dispatchedAt,
      emailDispatchedTo: dispatch.recipient,
    };
    storageService.saveRecord(updatedRecord, { isNew: false });
    onRecordUpdated?.();
    setFeedbackMsg(
      `PDF (${dispatch.fileName}) baixado e e-mail aberto para ${dispatch.recipient}. O envio não confirma recebimento pelo notificado.`
    );
    setTimeout(() => setFeedbackMsg(null), 6000);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e ações rápidas */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">
            Painel de Ocorrências
          </h2>
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            Fiscalização de Limpeza Urbana – Canoas • Registre em campo ocorrências de descarte irregular de resíduos e infrações às normas municipais de limpeza urbana.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={onNewQuick}
            className="min-h-[48px] px-5 py-3 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-black shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
          >
            <Zap className="w-5 h-5 shrink-0" />
            <span>Registro Rápido (Campo)</span>
          </button>

          <button
            type="button"
            onClick={onNewComplete}
            className="min-h-[48px] px-4 py-3 bg-white dark:bg-slate-900 border-2 border-blue-700 dark:border-blue-500 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-xl font-bold transition-all active:scale-95 flex items-center justify-center gap-2"
          >
            <ClipboardList className="w-5 h-5 shrink-0" />
            <span>Formulário Completo</span>
          </button>
        </div>
      </div>

      {/* Recuperação de rascunho automático */}
      {workingDraft && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Preenchimento interrompido encontrado (Protocolo #{workingDraft.record.id || 'Novo'})
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Salvo automaticamente em {new Date(workingDraft.savedAt).toLocaleString('pt-BR')}
                {workingDraft.record.location ? ` • Local: ${workingDraft.record.location}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onResumeDraft}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-black uppercase tracking-wide flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              Continuar
            </button>
            <button
              type="button"
              onClick={onDiscardDraft}
              className="min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-lg text-xs font-bold hover:bg-amber-100 dark:hover:bg-slate-700"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {feedbackMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 px-4 py-3 rounded-xl text-sm font-semibold">
          {feedbackMsg}
        </div>
      )}

      {/* Resumo + Filtros */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por protocolo, endereço, infrator ou fiscal..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Todos ({records.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter(InfractionStatus.DRAFT)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              statusFilter === InfractionStatus.DRAFT
                ? 'bg-amber-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Rascunhos ({draftCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter(InfractionStatus.COMPLETE)}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              statusFilter === InfractionStatus.COMPLETE
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Completos ({records.length - draftCount})
          </button>
        </div>
      </div>

      {/* Lista de registros */}
      {records.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-12 text-center transition-colors">
          <div className="bg-slate-50 dark:bg-slate-800 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
            <Clock className="text-slate-400 dark:text-slate-500 w-8 h-8" />
          </div>
          <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200">
            Nenhum registro encontrado
          </h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6 text-sm">
            Comece agora registrando uma ocorrência em campo pelo Registro Rápido ou Formulário Completo.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <button
              type="button"
              onClick={onNewQuick}
              className="min-h-[48px] inline-flex items-center justify-center px-6 py-3 bg-blue-700 text-white rounded-xl font-bold shadow-md hover:bg-blue-800 transition-all"
            >
              <Zap className="w-5 h-5 mr-2" />
              Iniciar Registro Rápido
            </button>
            <button
              type="button"
              onClick={onNewComplete}
              className="min-h-[48px] inline-flex items-center justify-center px-6 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
            >
              <FileText className="w-5 h-5 mr-2" />
              Formulário Completo
            </button>
          </div>
        </div>
      ) : sortedAndFilteredRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            Nenhuma ocorrência corresponde aos filtros aplicados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sortedAndFilteredRecords.map((record) => {
            const hasCoords =
              typeof record.latitude === 'number' &&
              typeof record.longitude === 'number' &&
              Number.isFinite(record.latitude) &&
              Number.isFinite(record.longitude);
            const displayInfrator =
              record.infratorName?.trim() ||
              (record.infratorUnidentified
                ? 'Responsável não identificado'
                : 'Notificado não informado');

            return (
              <div
                key={record.id}
                className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col hover:shadow-md dark:hover:shadow-blue-900/10 transition-all duration-300"
              >
                <div className="p-5 flex-grow">
                  <div className="flex justify-between items-start gap-2 mb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Protocolo #{record.id}
                      </span>
                      {record.registrationMode === 'quick' && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[10px] font-bold uppercase">
                          Rápido
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                        record.status === InfractionStatus.COMPLETE
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                      }`}
                    >
                      {record.status}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 mb-1 truncate">
                    {displayInfrator}
                  </h3>

                  <div className="flex items-start text-slate-500 dark:text-slate-400 text-xs mb-2 gap-1.5">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span className="line-clamp-2">{record.location || 'Endereço não informado'}</span>
                  </div>

                  {hasCoords && (
                    <a
                      href={`https://www.google.com/maps?q=${record.latitude},${record.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline mb-2"
                    >
                      <ExternalLink className="w-3 h-3 mr-1" />
                      Ver GPS no Google Maps ({record.latitude!.toFixed(5)},{' '}
                      {record.longitude!.toFixed(5)})
                    </a>
                  )}

                  <div className="space-y-1.5 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 dark:text-slate-500">Data/Hora:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300 text-right">
                        {new Date(record.timestamp).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 dark:text-slate-500">Resíduos:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300 text-right truncate max-w-[60%]">
                        {record.selectedWasteTypes.length > 1
                          ? `${record.selectedWasteTypes[0]} (+${record.selectedWasteTypes.length - 1})`
                          : record.selectedWasteTypes[0] || 'Não informado'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 dark:text-slate-500">Evidências:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Camera className="w-3 h-3" />
                        {record.attachments?.length || 0} foto(s)
                      </span>
                    </div>
                    {(record.notificadoCienciaStatus || record.notificadoRubrica) && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400 dark:text-slate-500">Ciência:</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300 text-right">
                          {record.notificadoCienciaStatus === 'RUBRICOU' ||
                          (!record.notificadoCienciaStatus && record.notificadoRubrica)
                            ? 'Rubricou'
                            : record.notificadoCienciaStatus === 'RECUSOU'
                            ? 'Recusou-se a rubricar'
                            : record.notificadoCienciaStatus === 'AUSENTE'
                            ? 'Notificado ausente'
                            : 'Impossibilidade de coleta'}
                        </span>
                      </div>
                    )}
                    {record.emailDispatchedAt && record.emailDispatchedTo && (
                      <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        E-mail solicitado para {record.emailDispatchedTo} em{' '}
                        {new Date(record.emailDispatchedAt).toLocaleString('pt-BR')} (sem confirmação de recebimento).
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/50 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="flex-1 min-h-[44px] flex items-center justify-center px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-xs sm:text-sm font-semibold"
                  >
                    <Edit className="w-4 h-4 mr-1.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPDF(record)}
                    className="flex-1 min-h-[44px] flex items-center justify-center px-3 py-2 bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded-lg font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors text-xs sm:text-sm"
                    title="Baixar PDF"
                  >
                    <FileDown className="w-4 h-4 mr-1.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSharePDF(record)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center px-2.5 py-2 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                    title="Compartilhar PDF"
                    aria-label="Compartilhar PDF"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  {record.infratorEmail?.trim() && (
                    <button
                      type="button"
                      onClick={() => handleSendEmail(record)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center px-2.5 py-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                      title={`Enviar via e-mail para ${record.infratorEmail}`}
                      aria-label="Enviar via e-mail"
                    >
                      <Mail className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(record.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-colors"
                    title="Excluir"
                    aria-label="Excluir registro"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Nota sobre armazenamento e numeração local */}
      <div className="bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
        <strong>Armazenamento local neste dispositivo:</strong> Os números sequenciais gerados são
        provisórios para uso local e não garantem unicidade entre múltiplos aparelhos até a ativação
        da sincronização centralizada em servidor (Supabase).
      </div>
    </div>
  );
};
