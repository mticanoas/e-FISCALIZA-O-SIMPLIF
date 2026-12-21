import React, { useState, useEffect } from 'react';
import { Layout } from './components/Layout';
import { Dashboard } from './components/Dashboard';
import { InfractionForm } from './components/InfractionForm';
import {
  FiscalProfile,
  InfractionRecord,
  InfractionStatus,
  WorkingDraft,
} from './types';
import { storageService, StorageResult } from './services/storageService';
import { pdfService } from './services/pdfService';
import {
  X,
  BookOpen,
  CheckCircle2,
  PlusCircle,
  LayoutDashboard,
  FileDown,
  Share2,
  UserCheck,
  Trash2,
  AlertTriangle,
  Mail,
} from 'lucide-react';

type AppPage = 'dashboard' | 'quick' | 'new' | 'edit' | 'resume' | 'success';

const App: React.FC = () => {
  const [currentPage, setCurrentPage] = useState<AppPage>('dashboard');
  const [records, setRecords] = useState<InfractionRecord[]>([]);
  const [editingRecord, setEditingRecord] = useState<InfractionRecord | null>(null);
  const [workingDraft, setWorkingDraft] = useState<WorkingDraft | null>(null);
  const [activeFiscal, setActiveFiscal] = useState<FiscalProfile | null>(null);

  const [isManualOpen, setIsManualOpen] = useState(false);
  const [isFiscalModalOpen, setIsFiscalModalOpen] = useState(false);
  const [fiscalNameInput, setFiscalNameInput] = useState('');
  const [fiscalMatriculaInput, setFiscalMatriculaInput] = useState('');
  const [fiscalModalError, setFiscalModalError] = useState<string | null>(null);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [lastSavedRecord, setLastSavedRecord] = useState<InfractionRecord | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('canoas_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    setRecords(storageService.loadAll());
    setWorkingDraft(storageService.loadWorkingDraft());
    const fiscal = storageService.loadFiscalProfile();
    setActiveFiscal(fiscal);
    if (fiscal) {
      setFiscalNameInput(fiscal.name);
      setFiscalMatriculaInput(fiscal.matricula);
    }

    if (!window.history.state) {
      window.history.replaceState({ page: 'dashboard', record: null }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      if (event.state && event.state.page) {
        setCurrentPage(event.state.page);
        setEditingRecord(event.state.record || null);
      } else {
        setCurrentPage('dashboard');
      }
      setWorkingDraft(storageService.loadWorkingDraft());
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('canoas_theme', theme);
  }, [theme]);

  const navigate = (page: AppPage, record: InfractionRecord | null = null) => {
    setCurrentPage(page);
    setEditingRecord(record);
    setWorkingDraft(storageService.loadWorkingDraft());
    window.history.pushState({ page, record }, '');
  };

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  const handleCreateQuick = () => {
    navigate('quick');
  };

  const handleCreateNew = () => {
    navigate('new');
  };

  const handleResumeDraft = () => {
    const draft = storageService.loadWorkingDraft();
    setWorkingDraft(draft);
    if (draft) {
      navigate('resume');
    }
  };

  const handleDiscardDraft = () => {
    storageService.clearWorkingDraft();
    setWorkingDraft(null);
  };

  const handleEdit = (record: InfractionRecord) => {
    navigate('edit', record);
  };

  const handleSave = (
    record: InfractionRecord,
    options?: { isNew?: boolean }
  ): StorageResult<InfractionRecord> => {
    const result = storageService.saveRecord(record, options);
    if (!result.success) {
      return result;
    }

    const updated = storageService.loadAll();
    setRecords([...updated]);
    setLastSavedRecord(result.data || record);
    setActiveFiscal(storageService.loadFiscalProfile());
    setShareFeedback(null);
    navigate('success');
    return result;
  };

  const handleConfirmDelete = () => {
    if (!deleteTargetId) return;
    storageService.deleteRecord(deleteTargetId);
    setRecords([...storageService.loadAll()]);
    setDeleteTargetId(null);
  };

  const handleOpenFiscalModal = () => {
    const current = storageService.loadFiscalProfile();
    setFiscalNameInput(current?.name || '');
    setFiscalMatriculaInput(current?.matricula || '');
    setFiscalModalError(null);
    setIsFiscalModalOpen(true);
  };

  const handleSaveFiscalProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setFiscalModalError(null);
    const res = storageService.saveFiscalProfile({
      name: fiscalNameInput,
      matricula: fiscalMatriculaInput,
    });
    if (!res.success) {
      setFiscalModalError(res.error || 'Erro ao salvar identificação do fiscal.');
      return;
    }
    setActiveFiscal(res.data || null);
    setIsFiscalModalOpen(false);
  };

  const handleSuccessSharePDF = async () => {
    if (!lastSavedRecord) return;
    const res = await pdfService.shareOfficialPDF(lastSavedRecord);
    if (res.outcome === 'shared') {
      setShareFeedback('Documento PDF compartilhado com sucesso.');
    } else if (res.outcome === 'downloaded') {
      setShareFeedback(`PDF baixado: ${res.fileName}`);
    }
  };

  const handleSuccessSendEmail = () => {
    if (!lastSavedRecord) return;
    const dispatch = pdfService.openNotificationEmailClient(lastSavedRecord);
    if (!dispatch.ok || !dispatch.dispatchedAt || !dispatch.recipient) return;

    const updatedRecord: InfractionRecord = {
      ...lastSavedRecord,
      emailDispatchStatus: 'SOLICITADO_DISPOSITIVO',
      emailDispatchedAt: dispatch.dispatchedAt,
      emailDispatchedTo: dispatch.recipient,
    };
    storageService.saveRecord(updatedRecord, { isNew: false });
    setLastSavedRecord(updatedRecord);
    setRecords([...storageService.loadAll()]);
    setShareFeedback(
      `PDF (${dispatch.fileName}) baixado e e-mail aberto para ${dispatch.recipient}. O envio não confirma recebimento pelo notificado.`
    );
  };

  return (
    <Layout
      onHome={() => navigate('dashboard')}
      onNew={handleCreateQuick}
      onHelp={() => setIsManualOpen(true)}
      onOpenFiscalProfile={handleOpenFiscalModal}
      activeFiscal={activeFiscal}
      isOnline={isOnline}
      theme={theme}
      toggleTheme={toggleTheme}
    >
      {currentPage === 'dashboard' && (
        <Dashboard
          records={records}
          workingDraft={workingDraft}
          onNewQuick={handleCreateQuick}
          onNewComplete={handleCreateNew}
          onResumeDraft={handleResumeDraft}
          onDiscardDraft={handleDiscardDraft}
          onEdit={handleEdit}
          onDelete={(id) => setDeleteTargetId(id)}
          onRecordUpdated={() => setRecords([...storageService.loadAll()])}
        />
      )}

      {currentPage === 'quick' && (
        <InfractionForm
          key="quick-new"
          initialMode="quick"
          isEditingExisting={false}
          onSave={handleSave}
          onCancel={() => navigate('dashboard')}
        />
      )}

      {currentPage === 'new' && (
        <InfractionForm
          key="complete-new"
          initialMode="complete"
          isEditingExisting={false}
          onSave={handleSave}
          onCancel={() => navigate('dashboard')}
        />
      )}

      {currentPage === 'edit' && editingRecord && (
        <InfractionForm
          key={`edit-${editingRecord.id}`}
          initialData={editingRecord}
          initialMode={editingRecord.registrationMode || 'complete'}
          isEditingExisting={true}
          onSave={handleSave}
          onCancel={() => navigate('dashboard')}
        />
      )}

      {currentPage === 'resume' && workingDraft && (
        <InfractionForm
          key={`resume-${workingDraft.savedAt}`}
          initialData={workingDraft.record}
          initialMode={workingDraft.mode}
          isEditingExisting={workingDraft.isEditing}
          isResumedDraft={true}
          onSave={handleSave}
          onCancel={() => navigate('dashboard')}
        />
      )}

      {currentPage === 'success' && lastSavedRecord && (
        <div className="max-w-md mx-auto py-8 sm:py-12 text-center space-y-6 animate-in zoom-in duration-200">
          <div className="bg-emerald-100 dark:bg-emerald-900/30 w-20 h-20 rounded-full flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <span
              className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase mb-2 ${
                lastSavedRecord.status === InfractionStatus.COMPLETE
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              }`}
            >
              {lastSavedRecord.status}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-100 mb-2">
              {lastSavedRecord.status === InfractionStatus.COMPLETE
                ? 'Registro Finalizado!'
                : 'Rascunho Salvo!'}
            </h2>
            <p className="text-slate-600 dark:text-slate-400 font-medium text-sm">
              Ocorrência{' '}
              <span className="text-blue-600 dark:text-blue-400 font-bold">
                #{lastSavedRecord.id}
              </span>{' '}
              salva localmente neste dispositivo.
            </p>
          </div>

          {shareFeedback && (
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 px-4 py-2.5 rounded-xl text-xs font-semibold">
              {shareFeedback}
            </div>
          )}

          <div className="flex flex-col space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => pdfService.generateOfficialPDF(lastSavedRecord)}
                className="min-h-[48px] py-3 px-4 bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-xl font-bold hover:bg-blue-100 transition-all flex items-center justify-center gap-2 text-sm"
              >
                <FileDown className="w-4 h-4" />
                Baixar PDF
              </button>
              <button
                type="button"
                onClick={handleSuccessSharePDF}
                className="min-h-[48px] py-3 px-4 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition-all flex items-center justify-center gap-2 text-sm shadow-sm"
              >
                <Share2 className="w-4 h-4" />
                Compartilhar
              </button>
            </div>

            {lastSavedRecord.infratorEmail?.trim() && (
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={handleSuccessSendEmail}
                  className="min-h-[46px] w-full py-2.5 px-4 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl font-bold hover:bg-indigo-100 transition-all flex items-center justify-center gap-2 text-sm"
                >
                  <Mail className="w-4 h-4" />
                  Disponibilizar por E-mail ({lastSavedRecord.infratorEmail})
                </button>
                {lastSavedRecord.emailDispatchedAt && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Envio solicitado em{' '}
                    {new Date(lastSavedRecord.emailDispatchedAt).toLocaleString('pt-BR')} (não confirma recebimento).
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCreateQuick}
              className="min-h-[48px] w-full py-3.5 bg-blue-700 text-white rounded-xl font-black shadow-lg hover:bg-blue-800 transition-all active:scale-95 flex items-center justify-center text-sm"
            >
              <PlusCircle className="w-5 h-5 mr-2" />
              Novo Registro Rápido
            </button>

            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="min-h-[48px] w-full py-3.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center justify-center text-sm"
            >
              <LayoutDashboard className="w-5 h-5 mr-2" />
              Voltar ao Painel
            </button>
          </div>
        </div>
      )}

      {/* Modal Perfil do Fiscal */}
      {isFiscalModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border dark:border-slate-800">
            <div className="bg-blue-700 px-5 py-4 text-white flex justify-between items-center">
              <div className="flex items-center space-x-2.5">
                <UserCheck className="w-5 h-5" />
                <h2 className="text-lg font-bold">Identificação do Fiscal</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsFiscalModalOpen(false)}
                className="p-2 hover:bg-white/20 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFiscalProfile} className="p-5 space-y-4">
              <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-3 text-xs text-blue-900 dark:text-blue-200">
                Estes dados preenchem automaticamente os novos registros neste aparelho. A
                autenticação individual centralizada será habilitada com a integração ao servidor.
              </div>

              {fiscalModalError && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg text-xs font-semibold">
                  {fiscalModalError}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  Nome Completo *
                </label>
                <input
                  value={fiscalNameInput}
                  onChange={(e) => setFiscalNameInput(e.target.value)}
                  placeholder="Nome completo do fiscal"
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  Matrícula Funcional *
                </label>
                <input
                  value={fiscalMatriculaInput}
                  onChange={(e) => setFiscalMatriculaInput(e.target.value)}
                  placeholder="000.000"
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFiscalModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-black"
                >
                  Salvar Perfil
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmação de exclusão */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 border dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-lg font-bold">Excluir Registro #{deleteTargetId}</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Deseja realmente excluir este registro deste dispositivo? Esta ação não pode ser
              desfeita.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                className="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[44px] px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Manual de Operação */}
      {isManualOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col border dark:border-slate-800">
            <div className="bg-blue-700 p-5 text-white flex justify-between items-center">
              <div className="flex items-center space-x-3">
                <BookOpen className="w-6 h-6" />
                <div>
                  <h2 className="text-lg sm:text-xl font-bold">Manual de Operação</h2>
                  <p className="text-xs text-blue-100">
                    Fiscalização de Limpeza Urbana – Canoas (SMSZU / DLU)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsManualOpen(false)}
                className="p-2 hover:bg-white/20 rounded-full transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5">
              <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-3.5 text-xs sm:text-sm text-blue-900 dark:text-blue-200 leading-relaxed">
                <strong>FISCALIZAÇÃO DE LIMPEZA URBANA – CANOAS (SMSZU / DLU):</strong> aplicativo de apoio aos fiscais da Limpeza Urbana para registro de ocorrências de descarte irregular de resíduos e fiscalização do cumprimento das normas municipais de limpeza urbana.
              </div>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  1. Acesso e Aparência
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li>O acesso é feito diretamente pelo navegador (celular ou computador), sem necessidade de login ou senha.</li>
                  <li>No menu superior, o ícone de <strong>Lua/Sol</strong> alterna entre os modos claro e escuro.</li>
                  <li>Os registros são salvos automaticamente no próprio dispositivo (<code>LocalStorage</code>), evitando perda de preenchimento em caso de interrupção ou falta de sinal.</li>
                </ul>
              </section>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  2. Cadastro do Perfil do Fiscal
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li>No topo da tela, toque em <strong>Perfil Fiscal</strong> <em>(ícone de usuário com check)</em>.</li>
                  <li>Informe seu <strong>Nome Completo</strong> e sua <strong>Matrícula Funcional</strong> e clique em <strong>Salvar Perfil</strong>.</li>
                  <li>Esses dados passam a preencher automaticamente os novos registros feitos neste aparelho.</li>
                </ul>
              </section>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  3. Painel de Ocorrências
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li>Na tela inicial (<strong>Painel</strong>), você pode buscar ocorrências por protocolo, endereço, notificado ou fiscal.</li>
                  <li>Utilize os filtros <strong>Todos</strong>, <strong>Rascunhos</strong> e <strong>Completos</strong> para organizar a lista.</li>
                  <li>Quando houver um preenchimento interrompido, o app exibe um alerta no topo permitindo <strong>Continuar</strong> ou <strong>Descartar</strong>.</li>
                  <li>Em cada registro salvo, é possível editar, excluir, baixar/compartilhar o PDF ou abrir o aplicativo de e-mail do dispositivo quando houver e-mail informado.</li>
                </ul>
              </section>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  4. Como Registrar uma Ocorrência
                </h3>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li>Escolha <strong>Registro Rápido (Campo)</strong> (tela única) ou <strong>Formulário Completo</strong> (por etapas).</li>
                  <li><strong>Localização e GPS:</strong> informe o endereço e capture as coordenadas pelo GPS. O app classifica a precisão (<em>boa</em>, <em>moderada</em> ou <em>baixa</em>) e solicita complemento manual quando necessário. O endereço digitado nunca é apagado pelo GPS.</li>
                  <li><strong>Enquadramento e Resíduos:</strong> selecione os incisos da Lei Municipal nº 4.980/2005 e os tipos de resíduos constatados (ao marcar <strong>Outros</strong>, especifique o resíduo). Os valores exibidos em <code>R$</code> seguem a referência cadastrada e permanecem sujeitos à validação administrativa oficial.</li>
                  <li><strong>Descrição Objetiva do Fato e IA:</strong> descreva os fatos observados. Se desejar, use <strong>IA Refinar Texto</strong> para melhorar apenas a clareza técnica do relato, sempre conferindo o texto final antes de concluir. Use <strong>Desfazer IA</strong> para retornar ao texto anterior.</li>
                  <li><strong>Evidências Fotográficas:</strong> capture fotos pela câmera ou importe arquivos. Cada foto aceita legenda descritiva opcional e exibe a origem, a data/hora de anexação e a data/hora de captura quando verificável nos metadados da imagem (<em>&ldquo;Data de captura não confirmada&rdquo;</em> quando indisponível).</li>
                  <li><strong>Validações:</strong> CPF/CNPJ, placa (padrão antigo ou Mercosul) e e-mail são conferidos quando preenchidos. O salvamento de rascunho não é bloqueado por dados incompletos, e é permitido registrar ocorrência com responsável não identificado.</li>
                </ul>
              </section>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  5. Prazo, Rubrica e Assinatura
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li><strong>Prazo para Regularização:</strong> campo opcional definido manualmente pelo fiscal (não pode ser anterior à data da constatação).</li>
                  <li><strong>Rubrica do Notificado:</strong> pode ser coletada diretamente na tela, ou o fiscal pode registrar recusa, ausência ou impossibilidade sem impedir a conclusão.</li>
                  <li><strong>Assinatura manuscrita eletrônica do fiscal:</strong> obrigatória para finalizar a ocorrência.</li>
                </ul>
              </section>

              <section>
                <h3 className="text-blue-700 dark:text-blue-400 font-bold mb-1.5 flex items-center uppercase tracking-wide text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                  6. Pré-visualização e PDF
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  <li>Clique em <strong>Visualizar Notificação</strong> para conferir o documento em modal dentro do próprio aplicativo, sem perda dos dados preenchidos.</li>
                  <li>Pré-visualizações e <strong>Rascunhos</strong> exibem a marca d&rsquo;água <strong>&ldquo;RASCUNHO — SEM VALIDADE ADMINISTRATIVA&rdquo;</strong> em todas as páginas.</li>
                  <li>Ao <strong>Finalizar</strong>, o PDF oficial é gerado sem a marca d&rsquo;água, trazendo exclusivamente os incisos e os tipos de resíduos selecionados.</li>
                </ul>
              </section>
            </div>
            <div className="p-5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsManualOpen(false)}
                className="min-h-[44px] px-6 py-2 bg-blue-700 text-white font-bold rounded-xl hover:bg-blue-800 transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default App;
