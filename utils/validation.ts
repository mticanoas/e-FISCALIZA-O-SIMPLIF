const currencyBRLFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const urmUnitBRLFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/**
 * Formata valores monetários no padrão brasileiro pt-BR utilizando Intl.NumberFormat.
 * Exemplo: R$ 1.849,24
 */
export function formatCurrencyBRL(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return currencyBRLFormatter.format(safeValue).replace(/\u00A0/g, ' ');
}

/**
 * Formata o valor unitário da URM no padrão monetário brasileiro pt-BR (até 4 casas decimais).
 */
export function formatURMUnitBRL(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return urmUnitBRLFormatter.format(safeValue).replace(/\u00A0/g, ' ');
}

export interface FieldValidationResult {
  valid: boolean;
  error?: string;
}

function isValidCPFDigits(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  return remainder === Number(digits[10]);
}

function isValidCNPJDigits(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const calcDigit = (base: string, weights: number[]): number => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(base[i]) * weights[i];
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };

  const firstDigit = calcDigit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (firstDigit !== Number(digits[12])) return false;

  const secondDigit = calcDigit(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return secondDigit === Number(digits[13]);
}

/**
 * Valida formato e dígitos verificadores de CPF (11 dígitos) ou CNPJ (14 dígitos).
 * Campo vazio é considerado válido (não obrigatório quando indisponível).
 */
export function validateCpfCnpj(raw?: string): FieldValidationResult & { type?: 'CPF' | 'CNPJ' } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { valid: true };

  if (!/^[\d.\-/\s]+$/.test(trimmed)) {
    return {
      valid: false,
      error: 'CPF/CNPJ contém caracteres inválidos. Informe apenas números ou a formatação oficial.',
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  const hasPunctuation = /[.\-/]/.test(trimmed);

  if (digits.length === 11) {
    if (hasPunctuation && !/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed)) {
      return {
        valid: false,
        error: 'Formato de CPF inválido. Utilize 000.000.000-00 ou apenas 11 números.',
      };
    }
    if (!isValidCPFDigits(digits)) {
      return {
        valid: false,
        error: 'CPF inválido (dígitos verificadores incorretos).',
      };
    }
    return { valid: true, type: 'CPF' };
  }

  if (digits.length === 14) {
    if (hasPunctuation && !/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(trimmed)) {
      return {
        valid: false,
        error: 'Formato de CNPJ inválido. Utilize 00.000.000/0000-00 ou apenas 14 números.',
      };
    }
    if (!isValidCNPJDigits(digits)) {
      return {
        valid: false,
        error: 'CNPJ inválido (dígitos verificadores incorretos).',
      };
    }
    return { valid: true, type: 'CNPJ' };
  }

  return {
    valid: false,
    error: 'CPF deve conter 11 dígitos e CNPJ deve conter 14 dígitos.',
  };
}

/**
 * Valida placa de veículo nos padrões brasileiro antigo (AAA-1234 / AAA1234) e Mercosul (AAA1A23).
 * Campo vazio é considerado válido (não obrigatório quando indisponível).
 */
export function validateVehiclePlate(
  raw?: string
): FieldValidationResult & { format?: 'ANTIGO' | 'MERCOSUL' } {
  const trimmed = (raw || '').trim().toUpperCase();
  if (!trimmed) return { valid: true };

  if (/^[A-Z]{3}-?[0-9]{4}$/.test(trimmed)) {
    return { valid: true, format: 'ANTIGO' };
  }

  if (/^[A-Z]{3}-?[0-9][A-Z][0-9]{2}$/.test(trimmed)) {
    return { valid: true, format: 'MERCOSUL' };
  }

  return {
    valid: false,
    error: 'Placa inválida. Utilize o padrão antigo (ABC-1234) ou Mercosul (ABC1D23).',
  };
}

/**
 * Valida formato de e-mail quando informado.
 */
export function validateEmail(raw?: string): FieldValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { valid: true };

  if (trimmed.includes('..') || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Formato de e-mail inválido (ex.: nome@dominio.com.br).',
    };
  }

  return { valid: true };
}

/**
 * Retorna a data local no formato YYYY-MM-DD a partir de uma string ISO.
 */
export function getLocalDateYMD(iso?: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Verifica se a data/hora da ocorrência está no futuro (com tolerância até o fim do minuto atual).
 */
export function isFutureOccurrenceDate(iso?: string, nowMs: number = Date.now()): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  const endOfCurrentMinute = Math.floor(nowMs / 60000) * 60000 + 59999;
  return parsed.getTime() > endOfCurrentMinute;
}

/**
 * Verifica se a data-limite de regularização (YYYY-MM-DD) é anterior à data da constatação.
 */
export function isRegularizationBeforeOccurrence(
  deadlineDate?: string,
  occurrenceIso?: string
): boolean {
  const trimmedDeadline = (deadlineDate || '').trim();
  if (!trimmedDeadline) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDeadline)) return false;

  const occurrenceYmd = getLocalDateYMD(occurrenceIso);
  if (!occurrenceYmd) return false;

  return trimmedDeadline < occurrenceYmd;
}

function normalizeIdentityText(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detecta coincidência entre a identificação do fiscal responsável e a do notificado para alerta de conferência.
 */
export function hasFiscalInfratorCoincidence(params: {
  fiscalName?: string;
  fiscalMatricula?: string;
  infratorName?: string;
  infratorDoc?: string;
}): boolean {
  const normFiscalName = normalizeIdentityText(params.fiscalName);
  const normInfratorName = normalizeIdentityText(params.infratorName);
  if (normFiscalName.length >= 3 && normFiscalName === normInfratorName) {
    return true;
  }

  const fiscalDigits = (params.fiscalMatricula || '').replace(/\D/g, '');
  const infratorDigits = (params.infratorDoc || '').replace(/\D/g, '');
  if (fiscalDigits.length >= 4 && fiscalDigits === infratorDigits) {
    return true;
  }

  return false;
}

export type GeoAccuracyLevel = 'good' | 'moderate' | 'low';

export interface GeoAccuracyClassification {
  level: GeoAccuracyLevel;
  label: 'boa precisão' | 'precisão moderada' | 'baixa precisão';
}

/**
 * Classifica a precisão do GPS conforme faixas estabelecidas:
 * - Até 20 m: boa precisão
 * - Acima de 20 até 50 m: precisão moderada
 * - Acima de 50 m: baixa precisão
 */
export function classifyGeoAccuracy(accuracy?: number): GeoAccuracyClassification | null {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0) {
    return null;
  }
  if (accuracy <= 20) {
    return { level: 'good', label: 'boa precisão' };
  }
  if (accuracy <= 50) {
    return { level: 'moderate', label: 'precisão moderada' };
  }
  return { level: 'low', label: 'baixa precisão' };
}

/**
 * Verifica se o texto do endereço/local identifica apenas o município (sem logradouro, bairro ou referência).
 */
export function isMunicipalityOnlyLocation(location?: string): boolean {
  const normalized = normalizeIdentityText(location);
  if (!normalized) return false;

  // Remove pontuação e separadores comuns para análise dos termos informados
  const cleaned = normalized
    .replace(/[.,;:/\-()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return false;

  // Remove CEP isolado (ex.: 92010-300 / 92010300) se houver
  const withoutCep = cleaned.replace(/\b\d{5}\s?\d{3}\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!withoutCep) return true;

  // Termos genéricos que representam apenas município/estado/país/região
  const genericPhrases = [
    'regiao metropolitana de porto alegre',
    'rio grande do sul',
    'municipio de canoas',
    'cidade de canoas',
    'canoas',
    'brasil',
    'brazil',
    'rs',
    'cep',
    'de',
    'do',
    'da',
  ];

  let remainder = ` ${withoutCep} `;
  for (const phrase of genericPhrases) {
    const pattern = new RegExp(`\\b${phrase}\\b`, 'g');
    remainder = remainder.replace(pattern, ' ');
  }
  remainder = remainder.replace(/\s+/g, ' ').trim();

  return remainder.length === 0;
}

export interface ReverseGeocodeResult {
  formattedAddress: string;
  isMunicipalityOnly: boolean;
}

/**
 * Tenta obter endereço aproximado a partir de coordenadas GPS via Nominatim (OpenStreetMap),
 * com timeout curto e falha silenciosa quando offline ou indisponível.
 */
export async function reverseGeocodeCoordinates(
  latitude: number,
  longitude: number
): Promise<ReverseGeocodeResult | null> {
  if (typeof fetch !== 'function') return null;

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&accept-language=pt-BR&addressdetails=1`;

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;

    const data = (await response.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const addr = data?.address;
    if (!addr) {
      const fallback = (data?.display_name || '').trim();
      if (!fallback) return null;
      return {
        formattedAddress: fallback,
        isMunicipalityOnly: isMunicipalityOnlyLocation(fallback),
      };
    }

    const street =
      addr.road ||
      addr.pedestrian ||
      addr.footway ||
      addr.residential ||
      addr.highway ||
      addr.path ||
      '';
    const houseNumber = addr.house_number || '';
    const neighborhood = addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || '';
    const city = addr.city || addr.town || addr.municipality || addr.village || '';
    const state = addr.state || '';

    const streetPart = [street, houseNumber].filter(Boolean).join(', ');
    const cityStatePart = [city, state === 'Rio Grande do Sul' ? 'RS' : state]
      .filter(Boolean)
      .join('/');

    const formattedAddress = [streetPart, neighborhood, cityStatePart].filter(Boolean).join(' - ');
    if (!formattedAddress) return null;

    const municipalityOnly = !streetPart && !neighborhood && isMunicipalityOnlyLocation(formattedAddress);

    return {
      formattedAddress,
      isMunicipalityOnly: municipalityOnly || isMunicipalityOnlyLocation(formattedAddress),
    };
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
