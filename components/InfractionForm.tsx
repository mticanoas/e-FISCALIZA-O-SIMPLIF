import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  InfractionRecord,
  InfractionStatus,
  WasteType,
  VehicleType,
  Attachment,
  AttachmentSource,
  LEGAL_ITEMS,
  FiscalProfile,
  NotificadoCienciaStatus,
} from '../types';
import {
  User,
  AlertTriangle,
  Camera,
  FileText,
  Save,
  X,
  CheckCircle,
  MapPin,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  PenTool,
  Building2,
  Trash2,
  Calendar,
  ExternalLink,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Undo2,
  UserCheck,
  Zap,
  ClipboardList,
  AlertCircle,
  Loader2,
  Eye,
  Truck,
  FileDown,
} from 'lucide-react';
import { storageService, StorageResult } from '../services/storageService';
import { geminiService } from '../services/geminiService';
import { processImageFile } from '../services/imageService';
import { pdfService } from '../services/pdfService';
import {
  classifyGeoAccuracy,
  formatCurrencyBRL,
  getLocalDateYMD,
  hasFiscalInfratorCoincidence,
  isFutureOccurrenceDate,
  isMunicipalityOnlyLocation,
  isRegularizationBeforeOccurrence,
  reverseGeocodeCoordinates,
  validateCpfCnpj,
  validateEmail,
  validateVehiclePlate,
} from '../utils/validation';
import SignatureCanvas from 'react-signature-canvas';

interface InfractionFormProps {
  initialData?: Partial<InfractionRecord>;
  initialMode?: 'quick' | 'complete';
  isEditingExisting?: boolean;
  isResumedDraft?: boolean;
  onSave: (
    record: InfractionRecord,
    options?: { isNew?: boolean }
  ) => StorageResult<InfractionRecord>;
  onCancel: () => void;
}

function formatISOToLocalInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export const InfractionForm: React.FC<InfractionFormProps> = ({
  initialData,
  initialMode,
  isEditingExisting = false,
  isResumedDraft = false,
  onSave,
  onCancel,
}) => {
  const activeProfile = useMemo(() => storageService.loadFiscalProfile(), []);
  const savedFiscals = useMemo(() => storageService.loadSavedFiscals(), []);

  const [mode, setMode] = useState<'quick' | 'complete'>(
    initialMode || initialData?.registrationMode || 'complete'
  );
  const [step, setStep] = useState(1);
  const totalSteps = 4;

  const [formData, setFormData] = useState<Partial<InfractionRecord>>(() => {
    if (initialData) {
      return {
        ...initialData,
        selectedLegalItems: initialData.selectedLegalItems || [],
        selectedWasteTypes: initialData.selectedWasteTypes || [],
        attachments: initialData.attachments || [],
        regularizationDeadlineDate:
          typeof initialData.regularizationDeadlineDate === 'string' &&
          initialData.regularizationDeadlineDate.trim()
            ? initialData.regularizationDeadlineDate.trim()
            : undefined,
        regularizationDeadlineDays: initialData.regularizationDeadlineDays,
        hasVehicleInvolved:
          typeof initialData.hasVehicleInvolved === 'boolean'
            ? initialData.hasVehicleInvolved
            : false,
        vehiclePlate: initialData.vehiclePlate || '',
        vehicleBrand: initialData.vehicleBrand || '',
        vehicleModel: initialData.vehicleModel || '',
        vehicleColor: initialData.vehicleColor || '',
        vehicleType: initialData.vehicleType || '',
        vehicleCityState: initialData.vehicleCityState || '',
        timestamp: initialData.timestamp || new Date().toISOString(),
        fiscalName: initialData.fiscalName || activeProfile?.name || '',
        fiscalMatricula: initialData.fiscalMatricula || activeProfile?.matricula || '',
        bci: typeof initialData.bci === 'string' ? initialData.bci.replace(/\D/g, '') : '',
      };
    }

    return {
      id: storageService.getNextId(),
      timestamp: new Date().toISOString(),
      status: InfractionStatus.DRAFT,
      infratorName: '',
      bci: '',
      infratorDoc: '',
      infratorAddress: '',
      infratorPhone: '',
      infratorEmail: '',
      infratorUnidentified: false,
      hasVehicleInvolved: false,
      vehiclePlate: '',
      vehicleBrand: '',
      vehicleModel: '',
      vehicleColor: '',
      vehicleType: '',
      vehicleCityState: '',
      location: '',
      selectedLegalItems: [],
      selectedWasteTypes: [],
      attachments: [],
      regularizationDeadlineDate: undefined,
      fiscalName: activeProfile?.name || '',
      fiscalMatricula: activeProfile?.matricula || '',
      documentType: 'NOTIFICACAO',
      numberingSource: 'local',
      syncStatus: 'local_only',
    };
  });

  const [signatureData, setSignatureData] = useState<string | undefined>(
    initialData?.signature
  );
  const [isRedrawingSignature, setIsRedrawingSignature] = useState<boolean>(
    !initialData?.signature
  );

  const [rubricaData, setRubricaData] = useState<string | undefined>(
    initialData?.notificadoRubrica
  );
  const [isRedrawingRubrica, setIsRedrawingRubrica] = useState<boolean>(
    !initialData?.notificadoRubrica
  );
  const [rubricaCanvasHasStroke, setRubricaCanvasHasStroke] = useState<boolean>(false);
  const [rubricaHint, setRubricaHint] = useState<string | null>(null);
  const [cienciaStatus, setCienciaStatus] = useState<NotificadoCienciaStatus | undefined>(
    initialData?.notificadoCienciaStatus
  );
  const [cienciaTimestamp, setCienciaTimestamp] = useState<string | undefined>(
    initialData?.notificadoCienciaTimestamp
  );

  const [showOptionalInfratorInQuick, setShowOptionalInfratorInQuick] = useState<boolean>(
    Boolean(initialData?.infratorName || initialData?.infratorDoc)
  );

  const [isDirty, setIsDirty] = useState<boolean>(isResumedDraft);
  const [autoSaveTime, setAutoSaveTime] = useState<string | null>(null);
  const [isCapturingGeo, setIsCapturingGeo] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [geoSuggestedAddress, setGeoSuggestedAddress] = useState<string | null>(null);
  const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxAttachment, setLightboxAttachment] = useState<Attachment | null>(null);

  const [isRefining, setIsRefining] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [previousDescription, setPreviousDescription] = useState<string | null>(null);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [fiscalSavedToast, setFiscalSavedToast] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<{
    url: string;
    blob: Blob;
    fileName: string;
    recordId: string;
  } | null>(null);
  const [previewPages, setPreviewPages] = useState<
    Array<{ pageNumber: number; width: number; height: number; dataUrl: string }>
  >([]);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [isRenderingPreview, setIsRenderingPreview] = useState<boolean>(false);
  const [previewRenderError, setPreviewRenderError] = useState<string | null>(null);

  const signatureRef = useRef<SignatureCanvas | null>(null);
  const rubricaRef = useRef<SignatureCanvas | null>(null);
  const formTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewPdf?.url) {
        URL.revokeObjectURL(previewPdf.url);
      }
    };
  }, [previewPdf]);

  useEffect(() => {
    if (!previewPdf?.blob) {
      setPreviewPages([]);
      setIsRenderingPreview(false);
      setPreviewRenderError(null);
      return;
    }

    let cancelled = false;

    const renderPdfPages = async () => {
      setIsRenderingPreview(true);
      setPreviewRenderError(null);
      setPreviewPages([]);

      try {
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
        try {
          const workerModule = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
          pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
        } catch {
          // Caso o carregamento via ?url falhe, tenta disponibilizar o worker no thread principal
          await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
        }

        const arrayBuffer = await previewPdf.blob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);

        let loadingTask = pdfjsLib.getDocument({
          data: bytes,
          standardFontDataUrl: '/pdfjs-standard-fonts/',
        });
        let pdfDoc;
        try {
          pdfDoc = await loadingTask.promise;
        } catch {
          await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
          loadingTask = pdfjsLib.getDocument({
            data: new Uint8Array(arrayBuffer),
            standardFontDataUrl: '/pdfjs-standard-fonts/',
          });
          pdfDoc = await loadingTask.promise;
        }

        const rendered: Array<{
          pageNumber: number;
          width: number;
          height: number;
          dataUrl: string;
        }> = [];
        const renderScale = 2;

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(pageNum);
          const viewport = page.getViewport({ scale: renderScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);

          const renderTask = page.render({
            canvas,
            viewport,
          });
          await renderTask.promise;

          rendered.push({
            pageNumber: pageNum,
            width: viewport.width,
            height: viewport.height,
            dataUrl: canvas.toDataURL('image/png'),
          });

          canvas.width = 0;
          canvas.height = 0;
        }

        await loadingTask.destroy();

        if (!cancelled) {
          setPreviewPages(rendered);
        }
      } catch (err) {
        console.error('Erro ao renderizar pré-visualização do PDF:', err);
        if (!cancelled) {
          setPreviewRenderError(
            'Não foi possível renderizar a pré-visualização em tela. Utilize o botão "Baixar PDF" abaixo para abrir o arquivo.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPreview(false);
        }
      }
    };

    renderPdfPages();

    return () => {
      cancelled = true;
    };
  }, [previewPdf]);

  // Salvamento automático contínuo de rascunho para prevenir perda de dados
  useEffect(() => {
    if (!isDirty) return;

    const timer = window.setTimeout(() => {
      const result = storageService.saveWorkingDraft({
        record: {
          ...formData,
          signature: signatureData,
          notificadoRubrica: rubricaData,
          notificadoCienciaStatus: cienciaStatus,
          notificadoCienciaTimestamp: cienciaTimestamp,
          registrationMode: mode,
        },
        mode,
        isEditing: isEditingExisting,
        savedAt: new Date().toISOString(),
      });

      if (result.success) {
        setAutoSaveTime(
          new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } else if (result.error) {
        setValidationError(result.error);
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [
    formData,
    signatureData,
    rubricaData,
    cienciaStatus,
    cienciaTimestamp,
    mode,
    isDirty,
    isEditingExisting,
  ]);

  const markDirty = () => {
    if (!isDirty) setIsDirty(true);
    if (validationError) setValidationError(null);
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    markDirty();
    setFormData((prev) => {
      if (name === 'regularizationDeadlineDate') {
        const trimmed = value.trim();
        return {
          ...prev,
          regularizationDeadlineDate: trimmed || undefined,
        };
      }
      if (name === 'vehiclePlate') {
        return {
          ...prev,
          vehiclePlate: value.toUpperCase(),
        };
      }
      if (name === 'bci') {
        return {
          ...prev,
          bci: value.replace(/\D/g, ''),
        };
      }
      return {
        ...prev,
        [name]: value,
      };
    });
  };

  const handleCheckboxChange = (
    name: 'selectedLegalItems' | 'selectedWasteTypes',
    value: string
  ) => {
    markDirty();
    setFormData((prev) => {
      const current = (prev[name] as string[]) || [];
      const updated = current.includes(value)
        ? current.filter((i) => i !== value)
        : [...current, value];
      return { ...prev, [name]: updated };
    });
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.value) return;
    const localDate = new Date(e.target.value);
    if (Number.isNaN(localDate.getTime())) return;
    markDirty();
    setFormData((prev) => ({ ...prev, timestamp: localDate.toISOString() }));
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    source: AttachmentSource
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setPhotoError(null);
    setIsProcessingPhotos(true);

    const added: Attachment[] = [];
    const errors: string[] = [];

    const fileList: File[] = Array.from(files);
    for (const file of fileList) {
      const result = await processImageFile(file, source);
      if (result.attachment) {
        added.push(result.attachment);
      } else if (result.error) {
        errors.push(result.error);
      }
    }

    if (added.length > 0) {
      markDirty();
      setFormData((prev) => ({
        ...prev,
        attachments: [...(prev.attachments || []), ...added],
      }));
    }

    if (errors.length > 0) {
      setPhotoError(errors.join(' '));
    }

    setIsProcessingPhotos(false);
    e.target.value = '';
  };

  const updateAttachmentCaption = (id: string, caption: string) => {
    markDirty();
    setFormData((prev) => ({
      ...prev,
      attachments: (prev.attachments || []).map((att) =>
        att.id === id ? { ...att, caption } : att
      ),
    }));
    setLightboxAttachment((prev) => (prev && prev.id === id ? { ...prev, caption } : prev));
  };

  const removeAttachment = (id: string) => {
    markDirty();
    setFormData((prev) => ({
      ...prev,
      attachments: (prev.attachments || []).filter((a) => a.id !== id),
    }));
  };

  const captureLocation = () => {
    setGeoError(null);
    setGeoNotice(null);
    setGeoSuggestedAddress(null);
    if (!('geolocation' in navigator)) {
      setGeoError(
        'Geolocalização não é suportada neste navegador. Informe o endereço manualmente.'
      );
      return;
    }

    setIsCapturingGeo(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const capturedAtIso = new Date().toISOString();
        const accuracyClass = classifyGeoAccuracy(accuracy);

        markDirty();
        setFormData((prev) => ({
          ...prev,
          latitude,
          longitude,
          geoAccuracy: accuracy,
          geoCapturedAt: capturedAtIso,
          // IMPORTANTE: preserva integralmente as coordenadas originais e o endereço já digitado
        }));

        try {
          const geocoded = await reverseGeocodeCoordinates(latitude, longitude);
          if (geocoded) {
            if (geocoded.isMunicipalityOnly) {
              setGeoNotice(
                'O endereço retornado pelo GPS identifica apenas o município. Complemente manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência).'
              );
            } else if (accuracyClass?.level === 'low') {
              setGeoSuggestedAddress(geocoded.formattedAddress);
              setGeoNotice(
                'A precisão do GPS está baixa (acima de 50 m). Complemente ou confirme manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) antes da emissão definitiva.'
              );
            } else {
              setFormData((prev) => {
                if (prev.location && prev.location.trim().length > 0) {
                  return prev;
                }
                return {
                  ...prev,
                  location: geocoded.formattedAddress,
                };
              });
            }
          } else if (accuracyClass?.level === 'low') {
            setGeoNotice(
              'A precisão do GPS está baixa (acima de 50 m). Complemente manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) antes da emissão definitiva.'
            );
          }
        } finally {
          setIsCapturingGeo(false);
        }
      },
      (error) => {
        let message = 'Não foi possível capturar a localização GPS.';
        if (error.code === error.PERMISSION_DENIED) {
          message =
            'Permissão de GPS negada. Habilite a localização nas configurações do navegador ou digite o endereço manualmente.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          message =
            'Sinal de GPS indisponível no momento. Verifique se o GPS do aparelho está ativado ou informe o local manualmente.';
        } else if (error.code === error.TIMEOUT) {
          message =
            'Tempo esgotado ao aguardar sinal de GPS. Tente novamente em área aberta ou informe o local manualmente.';
        }
        setGeoError(message);
        setIsCapturingGeo(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  };

  const clearGpsCoordinates = () => {
    markDirty();
    setGeoError(null);
    setGeoNotice(null);
    setGeoSuggestedAddress(null);
    setFormData((prev) => ({
      ...prev,
      latitude: undefined,
      longitude: undefined,
      geoAccuracy: undefined,
      geoCapturedAt: undefined,
    }));
  };

  const refineDescriptionWithAI = async () => {
    setAiMessage(null);
    const currentText = (formData.description || '').trim();
    if (currentText.length < 10) {
      setAiMessage({
        type: 'error',
        text: 'Digite um rascunho com pelo menos 10 caracteres antes de utilizar a IA.',
      });
      return;
    }

    setIsRefining(true);
    try {
      const refined = await geminiService.refineDescription(
        currentText,
        formData.selectedWasteTypes || [],
        formData.selectedLegalItems || []
      );
      setPreviousDescription(currentText);
      markDirty();
      setFormData((prev) => ({ ...prev, description: refined }));
      setAiMessage({
        type: 'success',
        text: 'Texto refinado pela IA. Confira cuidadosamente os fatos antes de finalizar.',
      });
    } catch (e) {
      setAiMessage({
        type: 'error',
        text: (e as Error).message || 'Não foi possível refinar o texto com a IA.',
      });
    } finally {
      setIsRefining(false);
    }
  };

  const undoAIRefinement = () => {
    if (previousDescription === null) return;
    markDirty();
    setFormData((prev) => ({ ...prev, description: previousDescription }));
    setPreviousDescription(null);
    setAiMessage(null);
  };

  const applyFiscalProfile = (profile: FiscalProfile) => {
    markDirty();
    setFormData((prev) => ({
      ...prev,
      fiscalName: profile.name,
      fiscalMatricula: profile.matricula,
    }));
  };

  const saveCurrentFiscalAsProfile = () => {
    const res = storageService.saveFiscalProfile({
      name: formData.fiscalName || '',
      matricula: formData.fiscalMatricula || '',
    });
    if (res.success) {
      setFiscalSavedToast('Identificação do fiscal salva neste aparelho.');
      setTimeout(() => setFiscalSavedToast(null), 3500);
    } else if (res.error) {
      setValidationError(res.error);
    }
  };

  const handleClearSignature = () => {
    markDirty();
    signatureRef.current?.clear();
    setSignatureData(undefined);
    setIsRedrawingSignature(true);
  };

  const handleSignatureEnd = () => {
    if (signatureRef.current && !signatureRef.current.isEmpty()) {
      markDirty();
      setSignatureData(signatureRef.current.toDataURL('image/png'));
    }
  };

  const handleRubricaEnd = () => {
    setRubricaHint(null);
    if (rubricaRef.current && !rubricaRef.current.isEmpty()) {
      markDirty();
      setRubricaCanvasHasStroke(true);
    }
  };

  const handleClearRubrica = () => {
    markDirty();
    setRubricaHint(null);
    rubricaRef.current?.clear();
    setRubricaData(undefined);
    setRubricaCanvasHasStroke(false);
    setIsRedrawingRubrica(true);
    if (cienciaStatus === 'RUBRICOU') {
      setCienciaStatus(undefined);
      setCienciaTimestamp(undefined);
    }
  };

  const handleConfirmRubrica = () => {
    setRubricaHint(null);
    if (rubricaRef.current && !rubricaRef.current.isEmpty()) {
      const captured = rubricaRef.current.toDataURL('image/png');
      const nowIso = new Date().toISOString();
      markDirty();
      setRubricaData(captured);
      setRubricaCanvasHasStroke(false);
      setIsRedrawingRubrica(false);
      setCienciaStatus('RUBRICOU');
      setCienciaTimestamp(nowIso);
      return;
    }

    if (rubricaData) {
      setIsRedrawingRubrica(false);
      setCienciaStatus('RUBRICOU');
      setCienciaTimestamp((prev) => prev || new Date().toISOString());
      return;
    }

    setRubricaHint(
      'Desenhe a rubrica no quadro acima antes de confirmar ou selecione uma das opções de impossibilidade/recusa.'
    );
  };

  const handleSelectCienciaOption = (option: Exclude<NotificadoCienciaStatus, 'RUBRICOU'>) => {
    markDirty();
    setRubricaHint(null);
    if (cienciaStatus === option) {
      setCienciaStatus(undefined);
      setCienciaTimestamp(undefined);
    } else {
      setCienciaStatus(option);
      setCienciaTimestamp(new Date().toISOString());
    }
  };

  const scrollToError = (message: string) => {
    setValidationError(message);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const buildRecordObject = (status: InfractionStatus): InfractionRecord => {
    const hasInfratorInfo = Boolean(
      formData.infratorName?.trim() || formData.infratorDoc?.trim()
    );

    // Garante preservação caso o notificado tenha desenhado a rubrica sem tocar em Confirmar
    let resolvedRubrica = rubricaData;
    let resolvedCienciaStatus = cienciaStatus;
    let resolvedCienciaTimestamp = cienciaTimestamp;
    if (!resolvedRubrica && rubricaRef.current && !rubricaRef.current.isEmpty()) {
      resolvedRubrica = rubricaRef.current.toDataURL('image/png');
      resolvedCienciaStatus = 'RUBRICOU';
      resolvedCienciaTimestamp = resolvedCienciaTimestamp || new Date().toISOString();
    }

    return {
      id: formData.id || storageService.getNextId(),
      timestamp: formData.timestamp || new Date().toISOString(),
      status,
      infratorName: formData.infratorName?.trim() || '',
      bci: typeof formData.bci === 'string' ? formData.bci.replace(/\D/g, '') : '',
      infratorDoc: formData.infratorDoc?.trim() || '',
      infratorAddress: formData.infratorAddress?.trim() || '',
      infratorPhone: formData.infratorPhone?.trim() || '',
      infratorEmail: formData.infratorEmail?.trim() || '',
      infratorUnidentified:
        Boolean(formData.infratorUnidentified) || (!hasInfratorInfo && mode === 'quick'),
      notificadoRubrica: resolvedRubrica,
      notificadoCienciaStatus: resolvedCienciaStatus,
      notificadoCienciaTimestamp: resolvedCienciaTimestamp,
      emailDispatchStatus: formData.emailDispatchStatus,
      emailDispatchedAt: formData.emailDispatchedAt,
      emailDispatchedTo: formData.emailDispatchedTo,
      hasVehicleInvolved: Boolean(formData.hasVehicleInvolved),
      vehiclePlate: formData.hasVehicleInvolved
        ? formData.vehiclePlate?.trim().toUpperCase() || undefined
        : undefined,
      vehicleBrand: formData.hasVehicleInvolved
        ? formData.vehicleBrand?.trim() || undefined
        : undefined,
      vehicleModel: formData.hasVehicleInvolved
        ? formData.vehicleModel?.trim() || undefined
        : undefined,
      vehicleColor: formData.hasVehicleInvolved
        ? formData.vehicleColor?.trim() || undefined
        : undefined,
      vehicleType: formData.hasVehicleInvolved
        ? formData.vehicleType?.trim() || undefined
        : undefined,
      vehicleCityState: formData.hasVehicleInvolved
        ? formData.vehicleCityState?.trim() || undefined
        : undefined,
      location: formData.location?.trim() || '',
      latitude: formData.latitude,
      longitude: formData.longitude,
      geoAccuracy: formData.geoAccuracy,
      geoCapturedAt: formData.geoCapturedAt,
      selectedLegalItems: formData.selectedLegalItems || [],
      selectedWasteTypes: formData.selectedWasteTypes || [],
      wasteTypeOther: formData.wasteTypeOther?.trim() || '',
      description: formData.description?.trim() || '',
      regularizationDeadlineDate: formData.regularizationDeadlineDate?.trim() || undefined,
      regularizationDeadlineDays: formData.regularizationDeadlineDays,
      fiscalName: formData.fiscalName?.trim() || '',
      fiscalMatricula: formData.fiscalMatricula?.trim() || '',
      signature: signatureData,
      attachments: formData.attachments || [],
      registrationMode: mode,
      documentType: formData.documentType || 'NOTIFICACAO',
      numberingSource: formData.numberingSource || 'local',
      syncStatus: 'local_only',
      createdAt: formData.createdAt,
    };
  };

  const handleSaveDraft = () => {
    setValidationError(null);
    const draftRecord = buildRecordObject(InfractionStatus.DRAFT);
    const res = onSave(draftRecord, { isNew: !isEditingExisting });
    if (!res.success) {
      scrollToError(res.error || 'Erro ao salvar rascunho.');
      return;
    }
    storageService.clearWorkingDraft();
    setIsDirty(false);
  };

  const handleFinalSave = (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    setValidationError(null);

    const hasManualLocation = Boolean(formData.location?.trim());
    const hasGpsCoords =
      typeof formData.latitude === 'number' &&
      typeof formData.longitude === 'number' &&
      Number.isFinite(formData.latitude) &&
      Number.isFinite(formData.longitude);
    const hasLocationOrCoords = hasManualLocation || hasGpsCoords;

    if (!hasLocationOrCoords) {
      if (mode === 'complete') setStep(3);
      scrollToError(
        'Informe o endereço/local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) ou capture as coordenadas GPS.'
      );
      return;
    }

    const currentGeoAccuracyClass = classifyGeoAccuracy(formData.geoAccuracy);
    if (hasManualLocation && isMunicipalityOnlyLocation(formData.location)) {
      if (mode === 'complete') setStep(3);
      scrollToError(
        'O endereço informado identifica apenas o município. Complemente manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) antes da emissão definitiva.'
      );
      return;
    }

    if (hasGpsCoords && currentGeoAccuracyClass?.level === 'low' && !hasManualLocation) {
      if (mode === 'complete') setStep(3);
      scrollToError(
        'A precisão do GPS capturado é baixa (acima de 50 m). Complemente manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) antes da emissão definitiva.'
      );
      return;
    }

    if (!formData.timestamp) {
      if (mode === 'complete') setStep(3);
      scrollToError('Informe a data e a hora da constatação.');
      return;
    }

    if (isFutureOccurrenceDate(formData.timestamp)) {
      if (mode === 'complete') setStep(3);
      scrollToError('A data e hora da ocorrência não podem ser futuras.');
      return;
    }

    if (!formData.selectedLegalItems || formData.selectedLegalItems.length === 0) {
      if (mode === 'complete') setStep(2);
      scrollToError('Selecione ao menos um inciso de enquadramento legal.');
      return;
    }

    if (!formData.selectedWasteTypes || formData.selectedWasteTypes.length === 0) {
      if (mode === 'complete') setStep(3);
      scrollToError('Selecione ao menos um tipo de resíduo constatado.');
      return;
    }

    if (
      formData.selectedWasteTypes.includes(WasteType.OTHER) &&
      !formData.wasteTypeOther?.trim()
    ) {
      if (mode === 'complete') setStep(3);
      scrollToError('Especifique o tipo de resíduo no campo "Outros" antes de finalizar.');
      return;
    }

    if (!formData.description?.trim()) {
      if (mode === 'complete') setStep(3);
      scrollToError('Preencha a descrição objetiva da infração.');
      return;
    }

    const docCheck = validateCpfCnpj(formData.infratorDoc);
    if (!docCheck.valid) {
      if (mode === 'complete') setStep(1);
      scrollToError(docCheck.error || 'CPF/CNPJ informado é inválido.');
      return;
    }

    const emailCheck = validateEmail(formData.infratorEmail);
    if (!emailCheck.valid) {
      if (mode === 'complete') setStep(1);
      scrollToError(emailCheck.error || 'E-mail informado é inválido.');
      return;
    }

    if (formData.hasVehicleInvolved === true && formData.vehiclePlate?.trim()) {
      const plateCheck = validateVehiclePlate(formData.vehiclePlate);
      if (!plateCheck.valid) {
        if (mode === 'complete') setStep(1);
        scrollToError(plateCheck.error || 'Placa do veículo em formato inválido.');
        return;
      }
    }

    if (
      isRegularizationBeforeOccurrence(formData.regularizationDeadlineDate, formData.timestamp)
    ) {
      if (mode === 'complete') setStep(4);
      scrollToError('O prazo para regularização não pode ser anterior à data da constatação.');
      return;
    }

    if (!formData.fiscalName?.trim() || !formData.fiscalMatricula?.trim()) {
      if (mode === 'complete') setStep(4);
      scrollToError('Informe o nome completo e a matrícula funcional do fiscal responsável.');
      return;
    }

    // Captura assinatura atual do canvas caso ainda não tenha disparado onEnd
    let currentSignature = signatureData;
    if (!currentSignature && signatureRef.current && !signatureRef.current.isEmpty()) {
      currentSignature = signatureRef.current.toDataURL('image/png');
      setSignatureData(currentSignature);
    }

    if (!currentSignature) {
      if (mode === 'complete') setStep(4);
      scrollToError(
        'A assinatura manuscrita eletrônica do fiscal é obrigatória para finalizar este registro.'
      );
      return;
    }

    const finalRecord: InfractionRecord = {
      ...buildRecordObject(InfractionStatus.COMPLETE),
      signature: currentSignature,
    };

    const res = onSave(finalRecord, { isNew: !isEditingExisting });
    if (!res.success) {
      scrollToError(res.error || 'Não foi possível salvar a ocorrência.');
      return;
    }

    storageService.clearWorkingDraft();
    setIsDirty(false);
  };

  const closePreviewPDF = () => {
    setPreviewPdf((prev) => {
      if (prev?.url) {
        URL.revokeObjectURL(prev.url);
      }
      return null;
    });
    setPreviewPages([]);
    setPreviewRenderError(null);
  };

  const handlePreviewPDF = () => {
    setValidationError(null);

    let previewSignature = signatureData;
    if (!previewSignature && signatureRef.current && !signatureRef.current.isEmpty()) {
      previewSignature = signatureRef.current.toDataURL('image/png');
    }

    const previewRecord: InfractionRecord = {
      ...buildRecordObject(formData.status || InfractionStatus.DRAFT),
      signature: previewSignature,
    };

    const { blob, fileName } = pdfService.createPDFBlob(previewRecord, {
      isDraftPreview: true,
    });
    const objectUrl = URL.createObjectURL(blob);
    setPreviewZoom(1);

    setPreviewPdf((prev) => {
      if (prev?.url) {
        URL.revokeObjectURL(prev.url);
      }
      return {
        url: objectUrl,
        blob,
        fileName,
        recordId: previewRecord.id,
      };
    });
  };

  const handleRequestCancel = () => {
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      storageService.clearWorkingDraft();
      onCancel();
    }
  };

  const inputBaseClass =
    'w-full min-h-[46px] px-4 py-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-semibold rounded-xl focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none transition-all shadow-sm placeholder:text-slate-400 placeholder:font-normal text-base sm:text-sm';

  const hasCoords =
    typeof formData.latitude === 'number' &&
    typeof formData.longitude === 'number' &&
    Number.isFinite(formData.latitude) &&
    Number.isFinite(formData.longitude);

  const geoAccuracyClass = classifyGeoAccuracy(formData.geoAccuracy);
  const locationIsMunicipalityOnly = isMunicipalityOnlyLocation(formData.location);
  const occurrenceInFuture = isFutureOccurrenceDate(formData.timestamp);
  const occurrenceDateYmd = getLocalDateYMD(formData.timestamp);
  const deadlineBeforeOccurrence = isRegularizationBeforeOccurrence(
    formData.regularizationDeadlineDate,
    formData.timestamp
  );
  const cpfCnpjValidation = validateCpfCnpj(formData.infratorDoc);
  const emailValidation = validateEmail(formData.infratorEmail);
  const vehiclePlateValidation =
    formData.hasVehicleInvolved === true
      ? validateVehiclePlate(formData.vehiclePlate)
      : { valid: true };
  const wasteOtherMissing = Boolean(
    formData.selectedWasteTypes?.includes(WasteType.OTHER) && !formData.wasteTypeOther?.trim()
  );
  const fiscalInfratorCoincidence = hasFiscalInfratorCoincidence({
    fiscalName: formData.fiscalName,
    fiscalMatricula: formData.fiscalMatricula,
    infratorName: formData.infratorName,
    infratorDoc: formData.infratorDoc,
  });

  // Blocos reutilizáveis entre Modo Rápido e Modo Completo
  const renderLocationAndDateSection = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center">
            <Calendar className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
            Data e Hora da Constatação *
          </label>
          <input
            type="datetime-local"
            name="timestamp"
            max={formatISOToLocalInput(new Date().toISOString())}
            value={formatISOToLocalInput(formData.timestamp)}
            onChange={handleDateChange}
            className={inputBaseClass}
          />
          {occurrenceInFuture && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              A data e hora da ocorrência não podem ser futuras.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center justify-between">
            <span>Endereço / Local da Ocorrência *</span>
          </label>
          <input
            name="location"
            value={formData.location || ''}
            onChange={handleChange}
            className={inputBaseClass}
            placeholder="Logradouro, número aproximado, bairro ou ponto de referência"
          />
          {locationIsMunicipalityOnly && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              O local informado identifica apenas o município. Complemente com logradouro, bairro, número aproximado ou ponto de referência antes de finalizar.
            </p>
          )}
        </div>
      </div>

      {/* Bloco GPS independente do endereço */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center">
              <MapPin className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
              Localização GPS (campo independente do endereço)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              A captura do GPS registra latitude e longitude sem apagar o endereço digitado. Caso o GPS esteja indisponível, informe o local manualmente.
            </p>
          </div>

          <button
            type="button"
            onClick={captureLocation}
            disabled={isCapturingGeo}
            className="min-h-[44px] px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 shrink-0"
          >
            {isCapturingGeo ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
            <span>{isCapturingGeo ? 'Capturando GPS...' : 'Capturar GPS Atual'}</span>
          </button>
        </div>

        {geoError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2.5 rounded-lg text-xs font-medium">
            {geoError}
          </div>
        )}

        {hasCoords && (
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs text-blue-900 dark:text-blue-200 space-y-1">
              <p className="font-bold">
                Coordenadas: {formData.latitude!.toFixed(6)}, {formData.longitude!.toFixed(6)}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="opacity-85">
                  {typeof formData.geoAccuracy === 'number'
                    ? `Precisão aproximada: ${Math.round(formData.geoAccuracy)} m`
                    : 'Coordenadas capturadas'}
                </span>
                {geoAccuracyClass && (
                  <span
                    className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                      geoAccuracyClass.level === 'good'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                        : geoAccuracyClass.level === 'moderate'
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200'
                    }`}
                  >
                    {geoAccuracyClass.label}
                  </span>
                )}
                {formData.geoCapturedAt && (
                  <span className="opacity-80">
                    • {new Date(formData.geoCapturedAt).toLocaleTimeString('pt-BR')}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`https://www.google.com/maps?q=${formData.latitude},${formData.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 hover:bg-blue-100 dark:hover:bg-slate-700"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir no Google Maps
              </a>
              <button
                type="button"
                onClick={clearGpsCoordinates}
                className="min-h-[38px] px-2.5 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
              >
                Limpar
              </button>
            </div>
          </div>
        )}

        {((hasCoords && geoAccuracyClass?.level === 'low' && (!formData.location?.trim() || locationIsMunicipalityOnly)) ||
          geoNotice) && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 px-3 py-2.5 rounded-lg text-xs space-y-1.5">
            <p className="font-semibold flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                {geoNotice ||
                  'Precisão do GPS baixa (acima de 50 m). Complemente manualmente o local da ocorrência (logradouro, bairro, número aproximado ou ponto de referência) antes da emissão definitiva.'}
              </span>
            </p>
            {geoSuggestedAddress && !formData.location?.trim() && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200 dark:border-amber-800/60">
                <span className="text-[11px]">
                  Referência aproximada retornada: <strong>{geoSuggestedAddress}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    markDirty();
                    setFormData((prev) => ({ ...prev, location: geoSuggestedAddress }));
                  }}
                  className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-amber-400 dark:border-amber-700 rounded-md text-[11px] font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                >
                  Usar como base para complementar
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const renderLegalItemsSection = (compactHeight = false) => (
    <div className="space-y-3">
      <div className="bg-blue-50 dark:bg-blue-900/15 border border-blue-200 dark:border-blue-900/40 p-3.5 rounded-xl space-y-1">
        <p className="text-blue-900 dark:text-blue-300 text-xs sm:text-sm font-semibold">
          Selecione os incisos da Lei Municipal nº 4.980/2005 (art. 41) infringidos:
        </p>
        <p className="text-[11px] text-blue-700 dark:text-blue-400">
          Aviso administrativo: os valores em URM/R$ abaixo são referências cadastrais pendentes de validação oficial antes da implantação definitiva.
        </p>
      </div>

      <div
        className={`space-y-2.5 ${compactHeight ? 'max-h-[340px]' : 'max-h-[52vh]'} overflow-y-auto pr-1`}
      >
        {LEGAL_ITEMS.map((item) => {
          const checked = formData.selectedLegalItems?.includes(item.id) || false;
          return (
            <label
              key={item.id}
              className={`flex items-start p-3.5 sm:p-4 rounded-xl border-2 transition-all cursor-pointer min-h-[56px] ${
                checked
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/25'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <input
                type="checkbox"
                className="mt-0.5 w-6 h-6 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                checked={checked}
                onChange={() => handleCheckboxChange('selectedLegalItems', item.id)}
              />
              <div className="ml-3.5">
                <span className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
                  Inciso {item.id}
                </span>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-2">
                  {item.description}
                </p>
                <span className="inline-block px-2 py-1 bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-[10px] font-bold rounded uppercase">
                  Referência: {item.penaltyURM} URMs ({formatCurrencyBRL(item.penaltyBRL)})
                </span>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );

  const renderWasteTypesAndDescriptionSection = () => (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center">
          <Trash2 className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
          Tipos de Resíduos Constatados *
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {Object.values(WasteType).map((type) => {
            const checked = formData.selectedWasteTypes?.includes(type) || false;
            return (
              <label
                key={type}
                className={`flex items-center p-3.5 min-h-[48px] rounded-xl border-2 transition-all cursor-pointer ${
                  checked
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                  checked={checked}
                  onChange={() => handleCheckboxChange('selectedWasteTypes', type)}
                />
                <span className="ml-3 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {type}
                </span>
              </label>
            );
          })}
        </div>
        {formData.selectedWasteTypes?.includes(WasteType.OTHER) && (
          <div className="space-y-1 mt-2">
            <input
              name="wasteTypeOther"
              value={formData.wasteTypeOther || ''}
              onChange={handleChange}
              className={inputBaseClass}
              placeholder="Especifique o outro tipo de resíduo *..."
            />
            {wasteOtherMissing && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Informe a especificação do resíduo selecionado em "Outros" antes de finalizar.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
            Descrição Objetiva do Fato *
          </label>
          <div className="flex items-center gap-2">
            {previousDescription !== null && (
              <button
                type="button"
                onClick={undoAIRefinement}
                className="min-h-[38px] flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Desfazer IA
              </button>
            )}
            <button
              type="button"
              onClick={refineDescriptionWithAI}
              disabled={isRefining}
              className="min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-bold uppercase rounded-lg shadow-sm hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 transition-all"
            >
              {isRefining ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isRefining ? 'Refinando...' : 'IA Refinar Texto'}</span>
            </button>
          </div>
        </div>

        <textarea
          name="description"
          value={formData.description || ''}
          onChange={handleChange}
          rows={4}
          className={inputBaseClass}
          placeholder="Descreva objetivamente o local, os resíduos constatados e as circunstâncias observadas..."
        />

        {aiMessage && (
          <div
            className={`px-3 py-2.5 rounded-lg text-xs font-medium ${
              aiMessage.type === 'success'
                ? 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {aiMessage.text}
          </div>
        )}
      </div>
    </div>
  );

  const renderPhotosSection = () => (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center">
          <Camera className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
          Evidências Fotográficas ({(formData.attachments || []).length})
        </label>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Otimização automática preservando nitidez para o PDF.
        </span>
      </div>

      {/* Botões grandes mobile-first para câmera direta e galeria */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="min-h-[52px] px-4 py-3 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95 transition-all">
          <Camera className="w-5 h-5" />
          <span>Tirar Foto (Câmera)</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileUpload(e, 'camera')}
          />
        </label>

        <label className="min-h-[52px] px-4 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all">
          <ImageIcon className="w-5 h-5" />
          <span>Selecionar da Galeria</span>
          <input
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFileUpload(e, 'file')}
          />
        </label>
      </div>

      {isProcessingPhotos && (
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300 py-1">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Processando fotografias...</span>
        </div>
      )}

      {photoError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2.5 rounded-lg text-xs font-medium">
          {photoError}
        </div>
      )}

      {(formData.attachments || []).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
          {(formData.attachments || []).map((att, idx) => {
            const originLabel =
              att.source === 'camera'
                ? 'Câmera'
                : att.source === 'file'
                ? 'Arquivo importado'
                : 'Não informada';
            const attachedIso =
              att.attachedAt || (!att.capturedAtVerified ? att.capturedAt : undefined);
            const attachedFormatted = attachedIso
              ? new Date(attachedIso).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Não informada';
            const captureFormatted =
              att.capturedAtVerified === true && att.capturedAt
                ? new Date(att.capturedAt).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Data de captura não confirmada';

            return (
              <div
                key={att.id}
                className="relative bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setLightboxAttachment(att)}
                  className="relative aspect-[4/3] w-full overflow-hidden group focus:outline-none"
                  title="Ampliar fotografia"
                >
                  <img src={att.data} alt={att.caption || att.name} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                    <ZoomIn className="w-3 h-3" />
                    #{idx + 1} • {originLabel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  className="absolute top-1.5 right-1.5 min-w-[34px] min-h-[34px] bg-rose-600 hover:bg-rose-700 text-white p-1.5 rounded-full shadow-md flex items-center justify-center active:scale-95"
                  title="Remover fotografia"
                  aria-label={`Remover foto ${idx + 1}`}
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="text-[10px] leading-snug text-slate-600 dark:text-slate-300 space-y-0.5">
                    <p>
                      <span className="font-bold">Origem:</span> {originLabel}
                    </p>
                    <p>
                      <span className="font-bold">Anexação:</span> {attachedFormatted}
                    </p>
                    <p>
                      <span className="font-bold">Captura:</span> {captureFormatted}
                    </p>
                  </div>
                  <input
                    type="text"
                    value={att.caption || ''}
                    onChange={(e) => updateAttachmentCaption(att.id, e.target.value)}
                    placeholder="Legenda descritiva (opcional)"
                    maxLength={160}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderInfratorFields = () => (
    <div className="space-y-4">
      <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer min-h-[48px]">
        <input
          type="checkbox"
          className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          checked={Boolean(formData.infratorUnidentified)}
          onChange={(e) => {
            markDirty();
            setFormData((prev) => ({
              ...prev,
              infratorUnidentified: e.target.checked,
            }));
          }}
        />
        <div>
          <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 block">
            Responsável não identificado no momento
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Permite salvar a ocorrência mesmo sem os dados do autuado, que podem ser completados depois.
          </span>
        </div>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
        <div className="space-y-1.5 sm:col-span-8">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
            Nome / Razão Social
          </label>
          <input
            name="infratorName"
            value={formData.infratorName || ''}
            onChange={handleChange}
            className={inputBaseClass}
            placeholder="Nome completo ou Razão Social (se identificado)"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-4">
          <label
            htmlFor="field-bci"
            className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide"
          >
            BCI
          </label>
          <input
            id="field-bci"
            name="bci"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            value={formData.bci || ''}
            onChange={handleChange}
            className={inputBaseClass}
            placeholder="Somente números"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
          CPF / CNPJ
        </label>
        <input
          name="infratorDoc"
          value={formData.infratorDoc || ''}
          onChange={handleChange}
          className={inputBaseClass}
          placeholder="000.000.000-00 ou 00.000.000/0000-00"
        />
        {!cpfCnpjValidation.valid && (
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
            {cpfCnpjValidation.error}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
          Endereço do Notificado
        </label>
        <input
          name="infratorAddress"
          value={formData.infratorAddress || ''}
          onChange={handleChange}
          className={inputBaseClass}
          placeholder="Rua, Número, Bairro, Cidade"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
            E-mail
          </label>
          <input
            name="infratorEmail"
            type="email"
            value={formData.infratorEmail || ''}
            onChange={handleChange}
            className={inputBaseClass}
            placeholder="exemplo@email.com"
          />
          {!emailValidation.valid && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {emailValidation.error}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
            Telefone
          </label>
          <input
            name="infratorPhone"
            type="tel"
            value={formData.infratorPhone || ''}
            onChange={handleChange}
            className={inputBaseClass}
            placeholder="(51) 00000-0000"
          />
        </div>
      </div>

      {fiscalInfratorCoincidence && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 px-3.5 py-2.5 rounded-xl flex items-start gap-2 text-xs font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            Alerta para conferência: os dados informados para o notificado coincidem com a identificação do fiscal responsável. Verifique antes de finalizar.
          </span>
        </div>
      )}
    </div>
  );

  const renderVehicleSection = () => {
    const vehicleTypeOptions = Object.values(VehicleType).filter(
      (vt) => vt !== VehicleType.NONE
    );
    const hasVehicle = formData.hasVehicleInvolved === true;
    const noVehicle = formData.hasVehicleInvolved === false;

    return (
      <div className="space-y-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
        <div className="space-y-2">
          <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center">
            <Truck className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400 shrink-0" />
            EXISTE VEÍCULO ENVOLVIDO NO COMETIMENTO DA INFRAÇÃO?
          </label>

          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <button
              type="button"
              aria-pressed={hasVehicle}
              onClick={() => {
                markDirty();
                setFormData((prev) => ({
                  ...prev,
                  hasVehicleInvolved: true,
                }));
              }}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl font-black text-sm border-2 transition-all ${
                hasVehicle
                  ? 'bg-blue-700 border-blue-700 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-blue-400'
              }`}
            >
              SIM
            </button>
            <button
              type="button"
              aria-pressed={noVehicle}
              onClick={() => {
                markDirty();
                setFormData((prev) => ({
                  ...prev,
                  hasVehicleInvolved: false,
                }));
              }}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl font-black text-sm border-2 transition-all ${
                noVehicle
                  ? 'bg-slate-700 dark:bg-slate-600 border-slate-700 dark:border-slate-500 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-slate-400'
              }`}
            >
              NÃO
            </button>
          </div>
        </div>

        {hasVehicle && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700 animate-in fade-in duration-150">
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Os dados do veículo são independentes da identificação do notificado/infrator e não presumem autoria ou propriedade.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  Placa do veículo
                </label>
                <input
                  name="vehiclePlate"
                  value={formData.vehiclePlate || ''}
                  onChange={handleChange}
                  className={`${inputBaseClass} uppercase`}
                  placeholder="ABC1D23 ou ABC-1234 (opcional se indisponível)"
                  maxLength={10}
                />
                {!vehiclePlateValidation.valid && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {vehiclePlateValidation.error}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  Tipo de veículo
                </label>
                <select
                  name="vehicleType"
                  value={formData.vehicleType || ''}
                  onChange={handleChange}
                  className={inputBaseClass}
                >
                  <option value="">Selecione (opcional)</option>
                  {vehicleTypeOptions.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  Marca
                </label>
                <input
                  name="vehicleBrand"
                  value={formData.vehicleBrand || ''}
                  onChange={handleChange}
                  className={inputBaseClass}
                  placeholder="Opcional (ex.: Ford)"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  Modelo
                </label>
                <input
                  name="vehicleModel"
                  value={formData.vehicleModel || ''}
                  onChange={handleChange}
                  className={inputBaseClass}
                  placeholder="Opcional (ex.: Cargo)"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  Cor
                </label>
                <input
                  name="vehicleColor"
                  value={formData.vehicleColor || ''}
                  onChange={handleChange}
                  className={inputBaseClass}
                  placeholder="Opcional (ex.: Branca)"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                Município/UF de registro
              </label>
              <input
                name="vehicleCityState"
                value={formData.vehicleCityState || ''}
                onChange={handleChange}
                className={inputBaseClass}
                placeholder="Opcional (ex.: Canoas/RS)"
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderRegularizationDeadlineSection = () => (
    <div className="space-y-2 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="regularizationDeadlineDate"
          className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center"
        >
          <Calendar className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400 shrink-0" />
          PRAZO PARA REGULARIZAÇÃO DA INFRAÇÃO PELO NOTIFICADO
        </label>
        {formData.regularizationDeadlineDate && (
          <button
            type="button"
            onClick={() => {
              markDirty();
              setFormData((prev) => ({
                ...prev,
                regularizationDeadlineDate: undefined,
              }));
            }}
            className="min-h-[34px] px-2.5 py-1 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg border border-rose-200 dark:border-rose-900/50"
          >
            Limpar data
          </button>
        )}
      </div>
      <input
        id="regularizationDeadlineDate"
        type="date"
        name="regularizationDeadlineDate"
        min={occurrenceDateYmd || undefined}
        value={formData.regularizationDeadlineDate || ''}
        onChange={handleChange}
        className={inputBaseClass}
      />
      {deadlineBeforeOccurrence && (
        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
          O prazo para regularização não pode ser anterior à data da constatação.
        </p>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Opcional. Selecione no calendário uma data-limite somente quando houver prazo concedido pelo fiscal (sem prazo padrão automático).
      </p>
    </div>
  );

  const renderFiscalAndSignatureSection = () => (
    <div className="space-y-6">
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center">
            <UserCheck className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
            Identificação do Fiscal Responsável
          </h3>

          {savedFiscals.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {savedFiscals.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => applyFiscalProfile(f)}
                  className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700"
                >
                  {f.name.split(' ')[0]} ({f.matricula})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
              Nome Completo do Fiscal *
            </label>
            <input
              name="fiscalName"
              value={formData.fiscalName || ''}
              onChange={handleChange}
              className={inputBaseClass}
              placeholder="Nome completo do fiscal"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
              Matrícula Funcional *
            </label>
            <input
              name="fiscalMatricula"
              value={formData.fiscalMatricula || ''}
              onChange={handleChange}
              className={inputBaseClass}
              placeholder="000.000"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={saveCurrentFiscalAsProfile}
            className="min-h-[38px] px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Salvar dados deste fiscal para próximos registros
          </button>
          {fiscalSavedToast && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {fiscalSavedToast}
            </span>
          )}
        </div>
        {fiscalInfratorCoincidence && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 px-3.5 py-2.5 rounded-xl flex items-start gap-2 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              Alerta para conferência: a identificação do fiscal coincide com os dados informados para o notificado. Confira antes de finalizar.
            </span>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center">
          <PenTool className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
          Assinatura Manuscrita Eletrônica do Fiscal *
        </label>

        <div className="bg-white border-2 border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden shadow-sm">
          {signatureData && !isRedrawingSignature ? (
            <div className="p-4 flex flex-col items-center justify-center bg-white min-h-[176px]">
              <img
                src={signatureData}
                alt="Assinatura manuscrita eletrônica do fiscal"
                className="max-h-36 object-contain"
              />
              <span className="text-[11px] font-semibold text-emerald-700 mt-2">
                Assinatura preservada neste registro
              </span>
            </div>
          ) : (
            <SignatureCanvas
              ref={signatureRef}
              penColor="#000000"
              clearOnResize={false}
              onEnd={handleSignatureEnd}
              canvasProps={{
                className: 'signature-canvas w-full h-44 sm:h-48 cursor-crosshair touch-none',
              }}
            />
          )}

          <div className="bg-slate-50 dark:bg-slate-800 px-4 py-3 flex flex-wrap justify-between items-center gap-2 border-t border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {signatureData && !isRedrawingSignature
                ? 'Assinatura registrada'
                : 'Assine com o dedo ou caneta'}
            </span>
            <div className="flex items-center gap-2">
              {signatureData && !isRedrawingSignature && (
                <button
                  type="button"
                  onClick={() => setIsRedrawingSignature(true)}
                  className="min-h-[38px] px-3 py-1.5 bg-white dark:bg-slate-700 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold"
                >
                  Reassinar
                </button>
              )}
              <button
                type="button"
                onClick={handleClearSignature}
                className="min-h-[38px] px-4 py-1.5 bg-white dark:bg-slate-700 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-black uppercase hover:bg-rose-50 transition-colors shadow-sm active:scale-95"
              >
                Limpar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderNotificadoRubricaSection = () => {
    const absenceOptions: Array<{
      value: Exclude<NotificadoCienciaStatus, 'RUBRICOU'>;
      label: string;
    }> = [
      { value: 'RECUSOU', label: 'Recusou-se a rubricar' },
      { value: 'AUSENTE', label: 'Notificado ausente' },
      { value: 'IMPOSSIBILIDADE', label: 'Impossibilidade de coleta' },
    ];

    return (
      <div className="space-y-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center">
              <PenTool className="w-4 h-4 mr-1.5 text-blue-700 dark:text-blue-400" />
              Rubrica do Notificado (Opcional)
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Registra apenas a ciência do documento, não significando concordância ou reconhecimento da infração.
            </p>
          </div>
          {cienciaStatus && (
            <span
              className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase ${
                cienciaStatus === 'RUBRICOU'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              }`}
            >
              {cienciaStatus === 'RUBRICOU'
                ? 'Rubricou'
                : cienciaStatus === 'RECUSOU'
                ? 'Recusou-se'
                : cienciaStatus === 'AUSENTE'
                ? 'Ausente'
                : 'Impossibilidade'}
            </span>
          )}
        </div>

        <div className="bg-white border-2 border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden shadow-sm">
          {rubricaData && !isRedrawingRubrica ? (
            <div className="p-4 flex flex-col items-center justify-center bg-white min-h-[144px]">
              <img
                src={rubricaData}
                alt="Rubrica do notificado"
                className="max-h-28 object-contain"
              />
              <span className="text-[11px] font-semibold text-emerald-700 mt-2">
                Rubrica confirmada
                {cienciaTimestamp
                  ? ` em ${new Date(cienciaTimestamp).toLocaleString('pt-BR')}`
                  : ''}
              </span>
            </div>
          ) : (
            <SignatureCanvas
              ref={rubricaRef}
              penColor="#000000"
              clearOnResize={false}
              onEnd={handleRubricaEnd}
              canvasProps={{
                className: 'signature-canvas w-full h-36 sm:h-40 cursor-crosshair touch-none',
              }}
            />
          )}

          <div className="bg-slate-50 dark:bg-slate-800 px-4 py-3 flex flex-wrap justify-between items-center gap-2 border-t border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {rubricaData && !isRedrawingRubrica
                ? 'Rubrica salva'
                : rubricaCanvasHasStroke
                ? 'Toque em Confirmar para gravar'
                : 'Rubrique com o dedo ou caneta'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearRubrica}
                className="min-h-[40px] px-4 py-1.5 bg-white dark:bg-slate-700 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-black uppercase hover:bg-rose-50 transition-colors shadow-sm active:scale-95"
              >
                Limpar
              </button>

              {rubricaData && !isRedrawingRubrica ? (
                <button
                  type="button"
                  onClick={() => setIsRedrawingRubrica(true)}
                  className="min-h-[40px] px-4 py-1.5 bg-white dark:bg-slate-700 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold"
                >
                  Alterar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmRubrica}
                  className="min-h-[40px] px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-black uppercase shadow-sm active:scale-95"
                >
                  Confirmar
                </button>
              )}
            </div>
          </div>
        </div>

        {rubricaHint && (
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
            {rubricaHint}
          </p>
        )}

        {!rubricaData && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Caso não haja rubrica, selecione uma situação (opcional):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {absenceOptions.map((opt) => {
                const selected = cienciaStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectCienciaOption(opt.value)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-xs font-bold text-left sm:text-center transition-all active:scale-95 ${
                      selected
                        ? 'border-amber-600 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderStepIndicator = () => (
    <div className="grid grid-cols-4 gap-1.5 sm:gap-3 mb-6">
      {[
        { label: 'Notificado', icon: <User className="w-4 h-4" /> },
        { label: 'Enquadramento', icon: <Building2 className="w-4 h-4" /> },
        { label: 'Constatação', icon: <AlertTriangle className="w-4 h-4" /> },
        { label: 'Finalização', icon: <FileText className="w-4 h-4" /> },
      ].map((item, idx) => {
        const stepNum = idx + 1;
        const active = step >= stepNum;
        const current = step === stepNum;
        return (
          <button
            key={stepNum}
            type="button"
            onClick={() => setStep(stepNum)}
            className="flex flex-col items-center py-2 px-1 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors focus:outline-none"
          >
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center mb-1 transition-colors ${
                current
                  ? 'bg-blue-700 text-white ring-4 ring-blue-100 dark:ring-blue-900/30'
                  : active
                  ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600'
              }`}
            >
              {active && !current ? <CheckCircle className="w-5 h-5" /> : item.icon}
            </div>
            <span
              className={`text-[10px] sm:text-xs font-bold uppercase tracking-tight text-center ${
                active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-600'
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={formTopRef} className="max-w-4xl mx-auto pb-24 sm:pb-10">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl overflow-hidden border border-slate-200 dark:border-slate-800 transition-colors duration-300">
        {/* Header do Formulário */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-100">
                  {isEditingExisting
                    ? 'Editar Ocorrência'
                    : mode === 'quick'
                    ? 'Registro Rápido em Campo'
                    : 'Novo Registro de Infração'}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    formData.status === InfractionStatus.COMPLETE
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                  }`}
                >
                  {formData.status || InfractionStatus.DRAFT}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mt-0.5">
                Protocolo #{formData.id} (local)
                {autoSaveTime ? ` • Rascunho salvo às ${autoSaveTime}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRequestCancel}
              className="sm:hidden min-w-[44px] min-h-[44px] p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-full transition-colors flex items-center justify-center"
              aria-label="Fechar formulário"
            >
              <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl flex-1 sm:flex-none">
              <button
                type="button"
                onClick={() => setMode('quick')}
                className={`flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'quick'
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                Rápido
              </button>
              <button
                type="button"
                onClick={() => setMode('complete')}
                className={`flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'complete'
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Completo
              </button>
            </div>

            <button
              type="button"
              onClick={handleRequestCancel}
              className="hidden sm:flex min-w-[44px] min-h-[44px] p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-full transition-colors items-center justify-center"
              aria-label="Fechar formulário"
            >
              <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
            </button>
          </div>
        </div>

        {/* Alerta de erro inline */}
        {validationError && (
          <div className="mx-4 sm:mx-6 mt-4 bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-4 py-3 rounded-xl flex items-start gap-2.5 text-sm font-semibold">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Corpo do Formulário */}
        <div className="p-4 sm:p-6">
          {mode === 'quick' ? (
            <div className="space-y-8 animate-in fade-in duration-200">
              {/* 1 e 2. Local + GPS + Data */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  1. Local e GPS da Ocorrência
                </h3>
                {renderLocationAndDateSection()}
              </section>

              {/* 3. Enquadramento Legal */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  2. Enquadramento Legal *
                </h3>
                {renderLegalItemsSection(true)}
              </section>

              {/* 4 e 5. Resíduos e Descrição */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  3. Resíduos e Descrição Objetiva *
                </h3>
                {renderWasteTypesAndDescriptionSection()}
              </section>

              {/* 6. Registro Fotográfico */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  4. Registro Fotográfico
                </h3>
                {renderPhotosSection()}
              </section>

              {/* Responsável pela Infração (Opcional/Expansível) */}
              <section className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowOptionalInfratorInQuick((v) => !v)}
                  className="w-full min-h-[52px] px-4 py-3 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-left"
                >
                  <div>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wide block">
                      5. Dados do Responsável (Opcional no ato)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Toque para preencher se o responsável foi identificado no local.
                    </span>
                  </div>
                  <ChevronRight
                    className={`w-5 h-5 text-slate-500 transition-transform ${
                      showOptionalInfratorInQuick ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                {showOptionalInfratorInQuick && (
                  <div className="p-4 border-t border-slate-200 dark:border-slate-800">
                    {renderInfratorFields()}
                  </div>
                )}
              </section>

              {/* 6. Veículo envolvido na infração */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  6. Veículo Envolvido
                </h3>
                {renderVehicleSection()}
              </section>

              {/* 7. Prazo para regularização da infração pelo notificado */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  7. Prazo para Regularização da Infração pelo Notificado
                </h3>
                {renderRegularizationDeadlineSection()}
              </section>

              {/* 8. Rubrica do Notificado (Ciência) */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  8. Rubrica do Notificado (Ciência)
                </h3>
                {renderNotificadoRubricaSection()}
              </section>

              {/* 9. Identificação do Fiscal e Assinatura */}
              <section className="space-y-3">
                <h3 className="text-sm font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                  9. Identificação e Assinatura do Fiscal *
                </h3>
                {renderFiscalAndSignatureSection()}
              </section>
            </div>
          ) : (
            <div>
              {renderStepIndicator()}

              {/* Step 1: Identificação do Notificado e Veículo */}
              {step === 1 && (
                <div className="space-y-5 animate-in fade-in duration-200">
                  {renderInfratorFields()}
                  {renderVehicleSection()}
                </div>
              )}

              {/* Step 2: Enquadramento Legal */}
              {step === 2 && (
                <div className="space-y-4 animate-in fade-in duration-200">
                  {renderLegalItemsSection(false)}
                </div>
              )}

              {/* Step 3: Local e Descrição */}
              {step === 3 && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  {renderLocationAndDateSection()}
                  {renderWasteTypesAndDescriptionSection()}
                </div>
              )}

              {/* Step 4: Finalização */}
              {step === 4 && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  {renderRegularizationDeadlineSection()}
                  {renderPhotosSection()}
                  {renderNotificadoRubricaSection()}
                  {renderFiscalAndSignatureSection()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Barra de ações fixa no rodapé em mobile / normal em desktop */}
        <div className="bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 p-4 sm:p-6 flex flex-wrap justify-between items-center gap-2 sticky bottom-0 z-30 shadow-inner">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={
                mode === 'complete' && step > 1
                  ? () => setStep((s) => Math.max(s - 1, 1))
                  : handleRequestCancel
              }
              className="min-h-[46px] px-4 py-2.5 text-slate-700 dark:text-slate-200 font-bold flex items-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all active:scale-95 text-sm"
            >
              {mode === 'complete' && step > 1 ? (
                <>
                  <ChevronLeft className="w-5 h-5 mr-1" />
                  Anterior
                </>
              ) : (
                <>
                  <X className="w-5 h-5 mr-1" />
                  Cancelar
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSaveDraft}
              className="min-h-[46px] px-4 py-2.5 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-bold rounded-xl hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-all active:scale-95 text-xs sm:text-sm"
            >
              Salvar Rascunho
            </button>

            <button
              type="button"
              onClick={handlePreviewPDF}
              className="min-h-[46px] px-4 py-2.5 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-700 font-black rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-all active:scale-95 flex items-center gap-1.5 text-xs sm:text-sm"
            >
              <Eye className="w-4 h-4" />
              VISUALIZAR NOTIFICAÇÃO
            </button>
          </div>

          {mode === 'complete' && step < totalSteps ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(s + 1, totalSteps))}
              className="min-h-[48px] px-6 sm:px-8 py-3 bg-blue-700 text-white font-black rounded-xl shadow-lg hover:bg-blue-800 flex items-center transition-all active:scale-95 text-sm ml-auto"
            >
              Próximo
              <ChevronRight className="w-5 h-5 ml-1.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinalSave}
              className="min-h-[48px] px-6 sm:px-8 py-3 bg-emerald-600 text-white font-black rounded-xl shadow-lg hover:bg-emerald-700 flex items-center transition-all active:scale-95 border-b-4 border-emerald-800 text-sm ml-auto"
            >
              Finalizar
              <Save className="w-5 h-5 ml-1.5" />
            </button>
          )}
        </div>
      </div>

      {/* Lightbox para visualização ampliada de fotografias */}
      {lightboxAttachment && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxAttachment(null)}
        >
          <div
            className="max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex justify-between items-start border-b border-slate-800 text-white gap-3">
              <div className="min-w-0 pr-2 space-y-0.5">
                <p className="text-sm font-bold truncate">
                  {lightboxAttachment.caption?.trim() || lightboxAttachment.name}
                </p>
                <p className="text-xs text-slate-300">
                  Origem:{' '}
                  {lightboxAttachment.source === 'camera'
                    ? 'Câmera'
                    : lightboxAttachment.source === 'file'
                    ? 'Arquivo importado'
                    : 'Não informada'}
                </p>
                <p className="text-xs text-slate-400">
                  Anexação:{' '}
                  {(lightboxAttachment.attachedAt ||
                  (!lightboxAttachment.capturedAtVerified
                    ? lightboxAttachment.capturedAt
                    : undefined))
                    ? new Date(
                        (lightboxAttachment.attachedAt ||
                          lightboxAttachment.capturedAt) as string
                      ).toLocaleString('pt-BR')
                    : 'Não informada'}{' '}
                  • Captura:{' '}
                  {lightboxAttachment.capturedAtVerified === true && lightboxAttachment.capturedAt
                    ? new Date(lightboxAttachment.capturedAt).toLocaleString('pt-BR')
                    : 'Data de captura não confirmada'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxAttachment(null)}
                className="min-w-[44px] min-h-[44px] p-2 rounded-full hover:bg-slate-800 text-white flex items-center justify-center shrink-0"
                aria-label="Fechar visualização"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="p-2 flex items-center justify-center bg-black max-h-[75vh]">
              <img
                src={lightboxAttachment.data}
                alt={lightboxAttachment.caption || lightboxAttachment.name}
                className="max-h-[70vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação antes de descartar alterações */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Alterações não finalizadas
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Você possui informações preenchidas neste formulário. O que deseja fazer?
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="min-h-[46px] w-full py-2.5 bg-blue-700 text-white rounded-xl font-bold hover:bg-blue-800"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCancelConfirm(false);
                  handleSaveDraft();
                }}
                className="min-h-[46px] w-full py-2.5 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 rounded-xl font-bold hover:bg-amber-200"
              >
                Salvar como Rascunho e sair
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCancelConfirm(false);
                  storageService.clearWorkingDraft();
                  onCancel();
                }}
                className="min-h-[46px] w-full py-2.5 bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400 rounded-xl font-bold hover:bg-rose-50"
              >
                Descartar alterações
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal de pré-visualização da Notificação antes da finalização (renderizado em canvas sem iframe/pop-up) */}
      {previewPdf && (
        <div
          className="fixed inset-0 z-[115] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          onClick={closePreviewPDF}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl h-[92vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-blue-700 px-4 sm:px-5 py-3 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Eye className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">
                    Pré-visualização — Notificação Nº {previewPdf.recordId}
                  </h3>
                  <p className="text-[11px] text-blue-100">
                    Documento não finalizado. Nenhum registro foi gravado ou emitido em definitivo.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {previewPages.length > 0 && (
                  <div className="flex items-center bg-blue-800/80 rounded-lg p-0.5 mr-1">
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
                      className="min-w-[34px] min-h-[34px] p-1 hover:bg-white/15 rounded-md flex items-center justify-center"
                      aria-label="Reduzir zoom"
                      title="Reduzir zoom"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="px-1.5 text-[11px] font-bold tabular-nums">
                      {Math.round(previewZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => Math.min(2, Number((z + 0.2).toFixed(1))))}
                      className="min-w-[34px] min-h-[34px] p-1 hover:bg-white/15 rounded-md flex items-center justify-center"
                      aria-label="Aumentar zoom"
                      title="Aumentar zoom"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={closePreviewPDF}
                  className="min-w-[40px] min-h-[40px] p-1.5 hover:bg-white/20 rounded-full flex items-center justify-center"
                  aria-label="Fechar pré-visualização"
                  title="Fechar pré-visualização"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-200 dark:bg-slate-950 overflow-auto p-3 sm:p-5">
              {isRenderingPreview && (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-700 dark:text-blue-400" />
                  <p className="text-sm font-semibold">
                    Renderizando pré-visualização do PDF...
                  </p>
                </div>
              )}

              {!isRenderingPreview && previewRenderError && (
                <div className="max-w-md mx-auto my-8 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl p-5 text-center space-y-3 shadow">
                  <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {previewRenderError}
                  </p>
                </div>
              )}

              {!isRenderingPreview && !previewRenderError && previewPages.length > 0 && (
                <div className="flex flex-col items-center gap-4">
                  {previewPages.map((page) => (
                    <div
                      key={page.pageNumber}
                      className="bg-white shadow-lg border border-slate-300 dark:border-slate-700 rounded-sm overflow-hidden transition-all"
                      style={{
                        width: `${Math.round(previewZoom * 100)}%`,
                        maxWidth: `${Math.round(794 * previewZoom)}px`,
                      }}
                    >
                      <img
                        src={page.dataUrl}
                        alt={`Página ${page.pageNumber} da pré-visualização da Notificação Nº ${previewPdf.recordId}`}
                        className="w-full h-auto block select-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <a
                href={previewPdf.url}
                download={`Previa_${previewPdf.fileName}`}
                className="min-h-[44px] px-4 py-2 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-600"
              >
                <FileDown className="w-4 h-4" />
                BAIXAR PDF
              </a>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={closePreviewPDF}
                  className="min-h-[44px] px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  FECHAR PRÉ-VISUALIZAÇÃO
                </button>

                <button
                  type="button"
                  onClick={closePreviewPDF}
                  className="min-h-[44px] px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-black text-xs sm:text-sm flex items-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  VOLTAR AO FORMULÁRIO
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
