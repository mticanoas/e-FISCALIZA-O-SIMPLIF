import { jsPDF } from 'jspdf';
import { Attachment, InfractionRecord, LEGAL_ITEMS, WasteType } from '../types';

function detectImageFormat(dataUrl: string, mimeType?: string): 'JPEG' | 'PNG' | 'WEBP' {
  const lowerUrl = (dataUrl || '').slice(0, 40).toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();
  if (lowerUrl.includes('image/png') || lowerMime.includes('png')) return 'PNG';
  if (lowerUrl.includes('image/webp') || lowerMime.includes('webp')) return 'WEBP';
  return 'JPEG';
}

function getSafeFileName(record: InfractionRecord): string {
  const sanitizedId = (record.id || 'sem_numero').replace(/[^\w-]+/g, '_');
  const prefix = record.documentType === 'AUTO_INFRACAO' ? 'Auto_Infracao' : 'Notificacao';
  return `${prefix}_${sanitizedId}.pdf`;
}

export function computePenaltySummary(selectedLegalItems: string[] = []): {
  urmUnitValue: number;
  totalURM: number;
  totalBRL: number;
} {
  const referenceItem =
    LEGAL_ITEMS.find((item) => item.penaltyURM === 400) ||
    LEGAL_ITEMS.find((item) => item.penaltyURM > 0);
  const urmUnitValue = referenceItem ? referenceItem.penaltyBRL / referenceItem.penaltyURM : 0;

  const selectedSet = new Set(selectedLegalItems || []);
  const selectedDetails = LEGAL_ITEMS.filter((item) => selectedSet.has(item.id));
  const totalURM = selectedDetails.reduce((sum, item) => sum + item.penaltyURM, 0);
  const totalBRL = selectedDetails.reduce((sum, item) => sum + item.penaltyBRL, 0);

  return { urmUnitValue, totalURM, totalBRL };
}

export function formatRegularizationDateBR(dateStr?: string): string | null {
  if (!dateStr || typeof dateStr !== 'string') {
    return null;
  }
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const check = new Date(year, month - 1, day);
    if (
      check.getFullYear() !== year ||
      check.getMonth() !== month - 1 ||
      check.getDate() !== day
    ) {
      return null;
    }
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    return trimmed;
  }

  return null;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatURMUnit(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function buildOfficialPDFDocument(record: InfractionRecord): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 13;
  const contentWidth = pageWidth - margin * 2;
  const topMarginOtherPages = 14;
  const bottomLimit = pageHeight - 15;
  let y = 12;

  let sectionCounter = 0;
  const nextSectionNumber = (): number => {
    sectionCounter += 1;
    return sectionCounter;
  };

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = topMarginOtherPages;
    }
  };

  const drawWrappedLines = (
    lines: string[],
    x: number,
    lineHeight: number,
    fontStyle: 'normal' | 'bold' = 'normal',
    fontSize: number = 8.2
  ) => {
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    for (const line of lines) {
      ensureSpace(lineHeight + 1);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  const drawSectionHeader = (number: number, title: string, minFollowingSpace: number = 8) => {
    ensureSpace(8 + minFollowingSpace);
    doc.setFillColor(0, 100, 180);
    doc.rect(margin, y, 5.5, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(number.toString(), margin + 2.75, y + 4.1, { align: 'center' });

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9.5);
    doc.text(title.toUpperCase(), margin + 7.5, y + 4.1);
    y += 7.5;
  };

  const drawTableLine = (label: string, value: string) => {
    const labelWidth = 42;
    const valueWidth = contentWidth - labelWidth;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrappedValue = doc.splitTextToSize(value || 'Não informado', valueWidth - 4);
    const lineHeight = 3.7;
    const rowHeight = Math.max(6.4, wrappedValue.length * lineHeight + 2.6);

    ensureSpace(rowHeight + 0.5);

    doc.setDrawColor(180, 190, 200);
    doc.rect(margin, y, labelWidth, rowHeight);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(label, margin + 2, y + 4.3);

    doc.rect(margin + labelWidth, y, valueWidth, rowHeight);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    wrappedValue.forEach((line: string, idx: number) => {
      doc.text(line, margin + labelWidth + 2, y + 4.3 + idx * lineHeight);
    });

    y += rowHeight;
  };

  const drawTablePair = (
    leftLabel: string,
    leftValue: string,
    rightLabel: string,
    rightValue: string
  ) => {
    const halfWidth = contentWidth / 2;
    const labelWidth = 34;
    const valueWidth = halfWidth - labelWidth;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrappedLeft = doc.splitTextToSize(leftValue || 'Não informado', valueWidth - 3);
    const wrappedRight = doc.splitTextToSize(rightValue || 'Não informado', valueWidth - 3);
    const maxLines = Math.max(wrappedLeft.length, wrappedRight.length);
    const lineHeight = 3.7;
    const rowHeight = Math.max(6.4, maxLines * lineHeight + 2.6);

    ensureSpace(rowHeight + 0.5);

    doc.setDrawColor(180, 190, 200);
    doc.setTextColor(0, 0, 0);

    // Coluna esquerda
    doc.rect(margin, y, labelWidth, rowHeight);
    doc.setFont('helvetica', 'bold');
    doc.text(leftLabel, margin + 2, y + 4.3);
    doc.rect(margin + labelWidth, y, valueWidth, rowHeight);
    doc.setFont('helvetica', 'normal');
    wrappedLeft.forEach((line: string, idx: number) => {
      doc.text(line, margin + labelWidth + 2, y + 4.3 + idx * lineHeight);
    });

    // Coluna direita
    const rightX = margin + halfWidth;
    doc.rect(rightX, y, labelWidth, rowHeight);
    doc.setFont('helvetica', 'bold');
    doc.text(rightLabel, rightX + 2, y + 4.3);
    doc.rect(rightX + labelWidth, y, valueWidth, rowHeight);
    doc.setFont('helvetica', 'normal');
    wrappedRight.forEach((line: string, idx: number) => {
      doc.text(line, rightX + labelWidth + 2, y + 4.3 + idx * lineHeight);
    });

    y += rowHeight;
  };

  // Cabeçalho institucional
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('PREFEITURA MUNICIPAL DE CANOAS', pageWidth / 2, y, { align: 'center' });
  y += 4;

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.text(
    'R. Quinze de Janeiro, 11 - Bairro Centro - CEP 92010-300 - Canoas - RS - https://www.canoas.rs.gov.br/',
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 6.5;

  const documentTitle = 'NOTIFICAÇÃO DE AUTUAÇÃO';
  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.text(documentTitle, pageWidth / 2, y, { align: 'center' });
  y += 5.5;

  doc.setFontSize(9.5);
  doc.text(`Nº ${record.id}`, pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFontSize(8.2);
  doc.text('SECRETARIA MUNICIPAL DE SERVIÇOS E ZELADORIA URBANA – SMSZU', pageWidth / 2, y, {
    align: 'center',
  });
  y += 3.8;
  doc.text('DIRETORIA DE LIMPEZA URBANA – DLU', pageWidth / 2, y, { align: 'center' });
  y += 6;

  // 1. IDENTIFICAÇÃO DO NOTIFICADO
  drawSectionHeader(nextSectionNumber(), 'IDENTIFICAÇÃO DO NOTIFICADO', 14);
  const unidentifiedNote = record.infratorUnidentified
    ? 'Não identificado no ato da fiscalização'
    : 'Não informado';

  drawTableLine('Nome / Razão Social', record.infratorName || unidentifiedNote);
  drawTableLine('CPF / CNPJ', record.infratorDoc || unidentifiedNote);
  drawTableLine('Endereço', record.infratorAddress || unidentifiedNote);
  const contactText = [record.infratorEmail, record.infratorPhone].filter(Boolean).join(' / ');
  drawTableLine('E-mail / Telefone', contactText || 'Não informado');
  if (record.emailDispatchedAt && record.emailDispatchedTo) {
    const dispatchDate = new Date(record.emailDispatchedAt);
    const formattedDispatch = Number.isNaN(dispatchDate.getTime())
      ? record.emailDispatchedAt
      : dispatchDate.toLocaleString('pt-BR');
    drawTableLine(
      'Envio por E-mail',
      `Solicitado para ${record.emailDispatchedTo} em ${formattedDispatch} (sem confirmação de recebimento)`
    );
  }
  y += 3.5;

  // Dados do Veículo Envolvido (exibido somente quando selecionado SIM no registro)
  if (record.hasVehicleInvolved === true) {
    drawSectionHeader(nextSectionNumber(), 'DADOS DO VEÍCULO ENVOLVIDO', 16);
    drawTablePair(
      'Placa',
      record.vehiclePlate?.trim().toUpperCase() || 'Não informada',
      'Tipo de veículo',
      record.vehicleType?.trim() || 'Não informado'
    );
    drawTablePair(
      'Marca',
      record.vehicleBrand?.trim() || 'Não informada',
      'Modelo',
      record.vehicleModel?.trim() || 'Não informado'
    );
    drawTablePair(
      'Cor',
      record.vehicleColor?.trim() || 'Não informada',
      'Município/UF',
      record.vehicleCityState?.trim() || 'Não informado'
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(75, 85, 99);
    ensureSpace(4.5);
    doc.text(
      'Registro descritivo do veículo observado no local, sem presunção de autoria ou vinculação automática de propriedade.',
      margin,
      y + 2.8
    );
    doc.setTextColor(0, 0, 0);
    y += 5.5;
  }

  // 2. ENQUADRAMENTO LEGAL DA INFRAÇÃO
  drawSectionHeader(nextSectionNumber(), 'ENQUADRAMENTO LEGAL DA INFRAÇÃO', 16);
  const legalIntro = doc.splitTextToSize(
    'Foi constatada infração às disposições da Lei Municipal nº 4.980/2005 (Código Municipal de Limpeza Urbana), art. 41, nos seguintes incisos:',
    contentWidth
  );
  drawWrappedLines(legalIntro, margin, 3.6, 'normal', 7.8);
  y += 1.5;

  LEGAL_ITEMS.forEach((item) => {
    const isSelected = (record.selectedLegalItems || []).includes(item.id);
    const text = `${item.id} – ${item.description} (Penalidade prevista: multa de ${item.penaltyURM} URMs – R$ ${item.penaltyBRL.toFixed(2)})`;
    doc.setFont('helvetica', isSelected ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    const splitText = doc.splitTextToSize(text, contentWidth - 7);
    const itemHeight = Math.max(5.5, splitText.length * 3.25 + 1.5);

    ensureSpace(itemHeight);

    doc.setDrawColor(80, 90, 100);
    doc.rect(margin, y, 3.6, 3.6);
    if (isSelected) {
      doc.setFont('zapfdingbats', 'normal');
      doc.setFontSize(7.5);
      doc.text('4', margin + 0.55, y + 2.95);
    }

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', isSelected ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    splitText.forEach((line: string, idx: number) => {
      doc.text(line, margin + 5.5, y + 2.8 + idx * 3.25);
    });
    y += itemHeight;
  });
  y += 2.8;

  // 3. LOCAL, DATA E HORA DA CONSTATAÇÃO
  drawSectionHeader(nextSectionNumber(), 'LOCAL, DATA E HORA DA CONSTATAÇÃO', 14);
  const parsedDate = record.timestamp ? new Date(record.timestamp) : new Date();
  const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  drawTableLine('Endereço / Local', record.location || 'Não informado');

  const hasCoords =
    typeof record.latitude === 'number' &&
    typeof record.longitude === 'number' &&
    Number.isFinite(record.latitude) &&
    Number.isFinite(record.longitude);
  const coordsValue = hasCoords
    ? `${record.latitude!.toFixed(6)}, ${record.longitude!.toFixed(6)}${
        typeof record.geoAccuracy === 'number'
          ? ` (precisão aprox. ${Math.round(record.geoAccuracy)} m)`
          : ''
      }`
    : 'Não capturadas';

  drawTableLine('Coordenadas GPS', coordsValue);
  drawTablePair(
    'Data',
    validDate.toLocaleDateString('pt-BR'),
    'Hora aprox.',
    validDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
  y += 3.5;

  // 4. DESCRIÇÃO OBJETIVA DA INFRAÇÃO
  drawSectionHeader(nextSectionNumber(), 'DESCRIÇÃO OBJETIVA DA INFRAÇÃO', 16);
  const wasteIntro = doc.splitTextToSize(
    'Durante a fiscalização, foram constatados resíduos sólidos depositados ou mantidos em desacordo com as normas de limpeza urbana, classificados, de forma preliminar e descritiva, conforme os tipos abaixo assinalados:',
    contentWidth
  );
  drawWrappedLines(wasteIntro, margin, 3.6, 'normal', 7.8);
  y += 1.5;

  const wasteTypes: Array<{
    enumValue: WasteType;
    legacyKey: string;
    label: string;
  }> = [
    {
      enumValue: WasteType.RCC,
      legacyKey: 'RCC',
      label:
        'Resíduos da construção civil (RCC) – caliça, concreto, tijolos, argamassa, cerâmica, madeira de obra, gesso.',
    },
    {
      enumValue: WasteType.PODA,
      legacyKey: 'PODA',
      label: 'Resíduos de poda e jardinagem – galhos, folhas, troncos, restos de vegetação.',
    },
    {
      enumValue: WasteType.DOMICILIAR,
      legacyKey: 'DOMICILIAR',
      label: 'Resíduos domiciliares / orgânicos – lixo doméstico comum, restos de alimentos.',
    },
    {
      enumValue: WasteType.VOLUMOSO,
      legacyKey: 'VOLUMOSO',
      label:
        'Resíduos volumosos – móveis, colchões, sofás, eletrodomésticos, utensílios domésticos.',
    },
    {
      enumValue: WasteType.RECICLAVEL,
      legacyKey: 'RECICLAVEL',
      label: 'Resíduos recicláveis – papel, papelão, plástico, vidro, metal.',
    },
    {
      enumValue: WasteType.MISTO,
      legacyKey: 'MISTO',
      label: 'Resíduos mistos – combinação de diferentes tipos de resíduos sólidos.',
    },
    {
      enumValue: WasteType.OTHER,
      legacyKey: 'OTHER',
      label: `Outros: ${record.wasteTypeOther || 'Não especificado'}`,
    },
  ];

  const selectedWasteList = (record.selectedWasteTypes || []) as string[];
  const wasteColGap = 6;
  const wasteColWidth = (contentWidth - wasteColGap) / 2;

  for (let i = 0; i < wasteTypes.length; i += 2) {
    const pair = wasteTypes.slice(i, i + 2);
    doc.setFontSize(7.4);
    const wrappedPair = pair.map((wt) => {
      const isSelected =
        selectedWasteList.includes(wt.enumValue) || selectedWasteList.includes(wt.legacyKey);
      doc.setFont('helvetica', isSelected ? 'bold' : 'normal');
      return {
        isSelected,
        lines: doc.splitTextToSize(wt.label, wasteColWidth - 6) as string[],
      };
    });

    const maxLines = Math.max(...wrappedPair.map((w) => w.lines.length));
    const rowHeight = Math.max(5.5, maxLines * 3.3 + 1.4);
    ensureSpace(rowHeight);

    wrappedPair.forEach((item, colIdx) => {
      const xPos = margin + colIdx * (wasteColWidth + wasteColGap);
      doc.setDrawColor(80, 90, 100);
      doc.rect(xPos, y, 3.6, 3.6);
      if (item.isSelected) {
        doc.setFont('zapfdingbats', 'normal');
        doc.setFontSize(7.5);
        doc.text('4', xPos + 0.55, y + 2.95);
      }

      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', item.isSelected ? 'bold' : 'normal');
      doc.setFontSize(7.4);
      item.lines.forEach((line: string, lineIdx: number) => {
        doc.text(line, xPos + 5.2, y + 2.8 + lineIdx * 3.3);
      });
    });

    y += rowHeight;
  }

  y += 1.8;
  ensureSpace(9);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('Relato da Fiscalização:', margin, y);
  y += 3.8;

  const descriptionText = record.description?.trim() || 'Sem descrição informada.';
  doc.setFontSize(8);
  const splitDesc = doc.splitTextToSize(descriptionText, contentWidth);
  drawWrappedLines(splitDesc, margin, 3.8, 'normal', 8);
  y += 3.5;

  // Prazo para Regularização (exibido somente quando uma data for informada pelo fiscal)
  const formattedDeadlineDate = formatRegularizationDateBR(record.regularizationDeadlineDate);

  if (formattedDeadlineDate) {
    const regText = `Prazo para regularização concedido para a Notificação Nº ${record.id}: até ${formattedDeadlineDate}, devendo o responsável remover os resíduos, realizar a limpeza do local e providenciar a destinação adequada.`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const splitReg = doc.splitTextToSize(regText, contentWidth);
    drawSectionHeader(
      nextSectionNumber(),
      'PRAZO PARA REGULARIZAÇÃO',
      splitReg.length * 3.6 + 2
    );
    drawWrappedLines(splitReg, margin, 3.6, 'normal', 7.8);
    y += 3;
  }

  // Orientações ao Notificado (numeração sequencial contínua e subitens vinculados ao tópico)
  const orientacoesSectionNum = nextSectionNumber();
  drawSectionHeader(orientacoesSectionNum, 'ORIENTAÇÕES AO NOTIFICADO', 14);

  const penaltySummary = computePenaltySummary(record.selectedLegalItems || []);
  const formattedUrmValue = formatURMUnit(penaltySummary.urmUnitValue);
  const formattedTotalBRL = formatBRL(penaltySummary.totalBRL);

  const orientacoesItems: Array<{
    subtitle: string;
    paragraphs: Array<{ text: string; indent?: number }>;
  }> = [
    {
      subtitle: 'DEFESA PRÉVIA',
      paragraphs: [
        {
          text: 'O prazo para apresentação da Defesa Prévia é de 10 (dez) dias, contados a partir da data do recebimento desta Notificação pelo notificado.',
        },
      ],
    },
    {
      subtitle: 'PROTOCOLO DA DEFESA',
      paragraphs: [
        {
          text: 'A Defesa Prévia deverá ser protocolada junto à Central de Atendimento ao Cidadão — CAC, situada na Rua Ipiranga, nº 120, Centro, Canoas/RS.',
        },
        {
          text: 'Endereço eletrônico: atendimento.cidadao@canoas.rs.gov.br.',
        },
      ],
    },
    {
      subtitle: 'CONSEQUÊNCIA DA AUSÊNCIA OU INDEFERIMENTO DA DEFESA PRÉVIA',
      paragraphs: [
        {
          text: 'Poderá ser lavrado Auto de Infração, com imposição da respectiva multa.',
        },
        {
          text: 'O não atendimento à presente Notificação, inclusive a não regularização da situação apontada no prazo eventualmente concedido, poderá resultar na adoção das medidas administrativas cabíveis, conforme previsto na legislação municipal.',
        },
      ],
    },
    {
      subtitle: 'PENALIDADE INDICADA EM TESE',
      paragraphs: [
        {
          text: `Considerando o valor da URM vigente em R$ ${formattedUrmValue}, fica indicada, em tese, a seguinte penalidade:`,
        },
        {
          text: `- Total de URMs: ${penaltySummary.totalURM}`,
          indent: 3,
        },
        {
          text: `- Valor estimado da multa: R$ ${formattedTotalBRL}`,
          indent: 3,
        },
      ],
    },
    {
      subtitle: 'DESCONTO PARA PAGAMENTO',
      paragraphs: [
        {
          text: 'Nos termos do art. 43-B da Lei Municipal nº 4.980/2005, o pagamento da multa no prazo de 30 dias, contados da lavratura do Auto de Infração ou do recebimento do AR, garante desconto de 20% sobre o valor originário.',
        },
      ],
    },
    {
      subtitle: 'RESPONSABILIDADE PELA INFRAÇÃO',
      paragraphs: [
        {
          text: 'Responde pela infração quem, por ação ou omissão, deu causa, concorreu para sua prática ou dela se beneficiou, nos termos do art. 41, § 1º, da Lei Municipal nº 4.980/2005.',
        },
      ],
    },
    {
      subtitle: 'REGULARIZAÇÃO E CUSTOS',
      paragraphs: [
        {
          text: 'Permanecendo a lesão após o prazo concedido, o Poder Público poderá adotar as providências necessárias à regularização, passando o infrator a responder também pelos custos correspondentes, inclusive pela Taxa de Regularização do Asseamento Urbano, sem prejuízo das multas aplicáveis e eventual inscrição do débito em dívida ativa.',
        },
      ],
    },
  ];

  orientacoesItems.forEach((item, idx) => {
    const numberedTitle = `${orientacoesSectionNum}.${idx + 1}. ${item.subtitle}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    const titleLines = doc.splitTextToSize(numberedTitle, contentWidth);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.7);
    const firstParaLines =
      item.paragraphs.length > 0
        ? doc.splitTextToSize(
            item.paragraphs[0].text,
            contentWidth - (item.paragraphs[0].indent || 0)
          )
        : [];
    const minBlockHeight =
      titleLines.length * 3.6 + Math.min(firstParaLines.length, 2) * 3.5 + 2;

    ensureSpace(minBlockHeight);
    drawWrappedLines(titleLines, margin, 3.6, 'bold', 7.9);

    item.paragraphs.forEach((para) => {
      const indent = para.indent || 0;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      const splitPara = doc.splitTextToSize(para.text, contentWidth - indent);
      drawWrappedLines(splitPara, margin + indent, 3.5, 'normal', 7.7);
      y += 0.5;
    });

    y += 1.5;
  });
  y += 2;

  // Ciência do Notificado + Responsável pela Lavratura (em sequência contínua, sem página isolada)
  const cienciaLabelMap: Record<string, string> = {
    RUBRICOU: 'Rubricou',
    RECUSOU: 'Recusou-se a rubricar',
    AUSENTE: 'Notificado ausente',
    IMPOSSIBILIDADE: 'Impossibilidade de coleta',
  };
  const cienciaStatusText = record.notificadoCienciaStatus
    ? cienciaLabelMap[record.notificadoCienciaStatus] || 'Não informado'
    : record.notificadoRubrica
    ? 'Rubricou'
    : 'Não coletada';

  const cienciaDateObj = record.notificadoCienciaTimestamp
    ? new Date(record.notificadoCienciaTimestamp)
    : validDate;
  const cienciaDateText = Number.isNaN(cienciaDateObj.getTime())
    ? validDate.toLocaleString('pt-BR')
    : cienciaDateObj.toLocaleString('pt-BR');
  const notificadoNomeText =
    record.infratorName?.trim() ||
    (record.infratorUnidentified ? 'Não identificado no ato' : 'Não informado');

  const leftBoxWidth = 96;
  const rightColX = margin + leftBoxWidth + 8;
  const rightColWidth = contentWidth - leftBoxWidth - 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const wrappedNotificadoNome = doc.splitTextToSize(
    `Notificado: ${notificadoNomeText}`,
    leftBoxWidth - 6
  );
  const disclaimerText =
    'A rubrica registra a ciência do documento, não significando necessariamente concordância com seu conteúdo ou reconhecimento da infração. Nomenclatura e procedimento sujeitos à validação jurídica do Município.';
  doc.setFontSize(6.4);
  const wrappedDisclaimer = doc.splitTextToSize(disclaimerText, leftBoxWidth - 2);

  const leftBoxHeight =
    7.5 +
    wrappedNotificadoNome.length * 3.4 +
    7.8 +
    17.5 +
    2.5;
  const totalCienciaHeight = Math.max(leftBoxHeight + wrappedDisclaimer.length * 2.8 + 2.5, 44);

  drawSectionHeader(
    nextSectionNumber(),
    'CIÊNCIA DO NOTIFICADO E RESPONSÁVEL PELA LAVRATURA',
    totalCienciaHeight + 1
  );

  // Caixa esquerda: REGISTRO DE CIÊNCIA DO NOTIFICADO
  const boxStartY = y;
  doc.setDrawColor(130, 140, 155);
  doc.rect(margin, boxStartY, leftBoxWidth, leftBoxHeight);

  doc.setFillColor(240, 244, 248);
  doc.rect(margin, boxStartY, leftBoxWidth, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(0, 0, 0);
  doc.text('REGISTRO DE CIÊNCIA DO NOTIFICADO', margin + 2.5, boxStartY + 3.9);

  let cy = boxStartY + 8.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  wrappedNotificadoNome.forEach((line: string) => {
    doc.text(line, margin + 2.5, cy);
    cy += 3.4;
  });

  doc.text(`Data e horário: ${cienciaDateText}`, margin + 2.5, cy);
  cy += 3.6;
  doc.setFont('helvetica', 'bold');
  doc.text(`Situação: ${cienciaStatusText}`, margin + 2.5, cy);
  cy += 2.6;

  // Subcaixa da rubrica
  const rubricaBoxW = leftBoxWidth - 6;
  const rubricaBoxH = 15;
  doc.setDrawColor(180, 188, 198);
  doc.rect(margin + 3, cy, rubricaBoxW, rubricaBoxH);

  if (record.notificadoRubrica) {
    try {
      const rubFormat = detectImageFormat(record.notificadoRubrica);
      doc.addImage(
        record.notificadoRubrica,
        rubFormat,
        margin + 6,
        cy + 1,
        rubricaBoxW - 6,
        rubricaBoxH - 3
      );
    } catch (e) {
      console.error('Erro ao inserir rubrica no PDF:', e);
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(120, 125, 135);
    doc.text('Rubrica do Notificado', margin + 5, cy + rubricaBoxH - 2.2);
    doc.setTextColor(0, 0, 0);
  }

  // Nota discreta logo abaixo da caixa de ciência
  let discY = boxStartY + leftBoxHeight + 3;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(90, 95, 105);
  wrappedDisclaimer.forEach((line: string) => {
    doc.text(line, margin + 0.5, discY);
    discY += 2.8;
  });
  doc.setTextColor(0, 0, 0);

  // Coluna direita: RESPONSÁVEL PELA LAVRATURA (assinatura do fiscal preservada)
  const fiscalSigLineY = boxStartY + 24;
  doc.setDrawColor(0, 0, 0);
  doc.line(rightColX, fiscalSigLineY, rightColX + rightColWidth, fiscalSigLineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('RESPONSÁVEL PELA LAVRATURA', rightColX, fiscalSigLineY + 4.2);
  doc.setFont('helvetica', 'normal');
  doc.text(`Fiscal: ${record.fiscalName || 'Não informado'}`, rightColX, fiscalSigLineY + 8.4);
  doc.text(`Matrícula: ${record.fiscalMatricula || 'Não informada'}`, rightColX, fiscalSigLineY + 12.6);

  if (record.signature) {
    try {
      const sigFormat = detectImageFormat(record.signature);
      doc.addImage(
        record.signature,
        sigFormat,
        rightColX + 6,
        fiscalSigLineY - 20,
        Math.min(64, rightColWidth - 12),
        18
      );
    } catch (e) {
      console.error('Erro ao inserir assinatura no PDF:', e);
    }
  }

  y = Math.max(discY, fiscalSigLineY + 16) + 3;

  // Evidências Fotográficas (aproveita espaço restante se couber ao menos 1 linha de fotos)
  const imageAttachments = (record.attachments || []).filter(
    (att: Attachment) =>
      att &&
      typeof att.data === 'string' &&
      (att.type?.startsWith('image/') || att.data.startsWith('data:image/'))
  );

  if (imageAttachments.length > 0) {
    const colGap = 6;
    const cellWidth = (contentWidth - colGap) / 2;
    const maxImgHeight = 56;
    const captionHeight = 9.5;
    const rowBlockHeight = maxImgHeight + captionHeight + 4;

    drawSectionHeader(
      nextSectionNumber(),
      'EVIDÊNCIAS FOTOGRÁFICAS',
      rowBlockHeight + 7
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(0, 0, 0);
    doc.text(
      `Total de fotografias anexadas: ${imageAttachments.length} | Local: ${record.location || 'Não informado'}`,
      margin,
      y
    );
    y += 5;

    for (let i = 0; i < imageAttachments.length; i += 2) {
      ensureSpace(rowBlockHeight);
      const pair = imageAttachments.slice(i, i + 2);

      pair.forEach((att, colIdx) => {
        const xPos = margin + colIdx * (cellWidth + colGap);
        doc.setDrawColor(210, 215, 220);
        doc.rect(xPos, y, cellWidth, maxImgHeight);

        try {
          const format = detectImageFormat(att.data, att.type);
          const props = doc.getImageProperties(att.data);
          const ratio = Math.min(
            (cellWidth - 2) / props.width,
            (maxImgHeight - 2) / props.height
          );
          const renderW = props.width * ratio;
          const renderH = props.height * ratio;
          const imgX = xPos + (cellWidth - renderW) / 2;
          const imgY = y + (maxImgHeight - renderH) / 2;
          doc.addImage(att.data, format, imgX, imgY, renderW, renderH);
        } catch (err) {
          console.error('Erro ao adicionar foto no PDF:', err);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.text('Imagem não renderizável no PDF', xPos + 4, y + maxImgHeight / 2);
        }

        const photoIndex = i + colIdx + 1;
        const capTime = att.capturedAt
          ? new Date(att.capturedAt).toLocaleString('pt-BR')
          : 'Data não informada';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.3);
        doc.setTextColor(0, 0, 0);
        doc.text(`Foto ${photoIndex}: ${(att.name || 'evidencia').slice(0, 34)}`, xPos, y + maxImgHeight + 4);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.text(`Registro: ${capTime}`, xPos, y + maxImgHeight + 7.6);
      });

      y += rowBlockHeight;
    }
  }

  // Numeração automática de páginas em todas as folhas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 115, 125);
    doc.text(
      `Prefeitura Municipal de Canoas • SMSZU / DLU • Fiscalização de Limpeza Urbana • Notificação Nº ${record.id} • Página ${p} de ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  return doc;
}

export const pdfService = {
  generateOfficialPDF: (record: InfractionRecord): string => {
    const doc = buildOfficialPDFDocument(record);
    const fileName = getSafeFileName(record);
    doc.save(fileName);
    return fileName;
  },

  createPDFBlob: (record: InfractionRecord): { blob: Blob; fileName: string } => {
    const doc = buildOfficialPDFDocument(record);
    const fileName = getSafeFileName(record);
    const blob = doc.output('blob');
    return { blob, fileName };
  },

  shareOfficialPDF: async (
    record: InfractionRecord
  ): Promise<{ outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string }> => {
    const { blob, fileName } = pdfService.createPDFBlob(record);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
        const shareData: ShareData = {
          title: `Notificação de Autuação Nº ${record.id}`,
          text: `Fiscalização de Limpeza Urbana – Canoas (SMSZU/DLU) - Ocorrência Nº ${record.id} (${record.location || 'Sem endereço'})`,
          files: [pdfFile],
        };

        if (!navigator.canShare || navigator.canShare({ files: [pdfFile] })) {
          await navigator.share(shareData);
          return { outcome: 'shared', fileName };
        }
      } catch (err) {
        const errObj = err as { name?: string };
        if (errObj?.name === 'AbortError') {
          return { outcome: 'cancelled', fileName };
        }
        // Continua para fallback de download se compartilhamento falhar
      }
    }

    const doc = buildOfficialPDFDocument(record);
    doc.save(fileName);
    return { outcome: 'downloaded', fileName };
  },

  openNotificationEmailClient: (
    record: InfractionRecord
  ): { ok: boolean; fileName?: string; dispatchedAt?: string; recipient?: string } => {
    const recipient = record.infratorEmail?.trim();
    if (!recipient) return { ok: false };

    const fileName = pdfService.generateOfficialPDF(record);
    const subject = `Notificação de Autuação Nº ${record.id} – Fiscalização de Limpeza Urbana (Canoas/RS)`;
    const bodyLines = [
      `Prezado(a) ${record.infratorName?.trim() || 'Notificado(a)'},`,
      '',
      `Segue disponibilizada a via eletrônica referente à Notificação de Autuação Nº ${record.id}, emitida pela Fiscalização de Limpeza Urbana – Prefeitura Municipal de Canoas/RS (SMSZU/DLU).`,
      `Local da constatação: ${record.location || 'Não informado'}`,
      `Data/Hora: ${new Date(record.timestamp).toLocaleString('pt-BR')}`,
      '',
      `Arquivo PDF gerado para anexo: ${fileName}`,
      '',
      'Observação: Este envio eletrônico visa dar ciência do documento e não substitui os prazos ou procedimentos administrativos previstos na legislação municipal.',
    ].join('\n');

    const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(bodyLines)}`;

    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = mailtoUrl;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    return {
      ok: true,
      fileName,
      recipient,
      dispatchedAt: new Date().toISOString(),
    };
  },
};
